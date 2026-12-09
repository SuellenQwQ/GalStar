import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import {
  type BrowserWindow,
  type DownloadItem,
  type Event as ElectronEvent,
  session,
  shell,
  type WebContents,
  WebContentsView
} from 'electron'
import type { GalStarDatabase } from '../db/database'
import type { DownloadService } from '../services/downloadService'
import type {
  AppSettings,
  BrowserBounds,
  BrowserDownloadInterceptedEvent,
  BrowserState
} from '../../shared/types'

const RELAY_PARTITION = 'persist:relay-browser'
const DEFAULT_HOME_URL = 'https://itch.io/games/free/tag-visual-novel'

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || `download_${Date.now()}.bin`
}

function makeUniqueFilePath(dir: string, rawFilename: string): string {
  fs.mkdirSync(dir, { recursive: true })
  const safeName = sanitizeFilename(rawFilename)
  const parsed = path.parse(safeName)
  let candidate = path.join(dir, safeName)
  let counter = 1
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name}_${counter}${parsed.ext}`)
    counter += 1
  }
  return candidate
}

function deriveTitleFromDownload(filename: string, pageTitle: string): string {
  const stem = path
    .basename(filename)
    .replace(/\.(?:7z|zip|rar|tar|gz|xz|bz2|exe|msi)(?:\.\d{3,})?$/i, '')
    .replace(/\.part\d+$/i, '')
    .trim()

  const genericNames = new Set(['download', 'file', 'archive', 'game', 'setup', 'data', 'attachment'])
  if (stem && !genericNames.has(stem.toLowerCase()) && stem.length >= 2) {
    return stem
  }
  const cleanPage = pageTitle.replace(/\s*[-|–—]\s*.*$/, '').trim()
  return cleanPage || stem || '网页下载资源'
}

export class RelayBrowserManager extends EventEmitter {
  private view: WebContentsView | null = null
  private hostWindow: BrowserWindow | null = null
  private visible = false
  private bounds: BrowserBounds = { x: 224, y: 100, width: 800, height: 600 }
  private presetPassword = ''
  private hasLoadedOnce = false
  private disposed = false

  private readonly willDownloadHandler: (
    event: ElectronEvent,
    item: DownloadItem,
    webContents: WebContents
  ) => void

  constructor(
    private readonly db: GalStarDatabase,
    private readonly downloadService: DownloadService,
    private readonly getDefaultSettings: () => AppSettings
  ) {
    super()

    const ses = session.fromPartition(RELAY_PARTITION)
    const rawUa = ses.getUserAgent()
    const cleanUa = rawUa
      .replace(/\s*Electron\/[^\s]+/gi, '')
      .replace(/\s*galstar\/[^\s]+/gi, '')
      .trim()
    if (cleanUa) {
      ses.setUserAgent(cleanUa)
    }

    this.willDownloadHandler = (_event, item, wc) => {
      // Only intercept downloads triggered by our relay browser view
      if (!this.view || wc.id !== this.view.webContents.id) return
      this.handleWillDownload(item)
    }
    ses.on('will-download', this.willDownloadHandler)
  }

  attachToWindow(win: BrowserWindow): void {
    this.hostWindow = win
  }

  dispose(): void {
    this.disposed = true
    const ses = session.fromPartition(RELAY_PARTITION)
    ses.off('will-download', this.willDownloadHandler)
    if (this.view) {
      try {
        if (this.hostWindow && !this.hostWindow.isDestroyed()) {
          this.hostWindow.contentView.removeChildView(this.view)
        }
        if (!this.view.webContents.isDestroyed()) {
          this.view.webContents.close()
        }
      } catch {
        // ignore cleanup error
      }
      this.view = null
    }
  }

  private ensureView(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view
    }

    const view = new WebContentsView({
      webPreferences: {
        partition: RELAY_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })

    view.setVisible(this.visible)
    view.setBounds(this.bounds)

    if (this.hostWindow && !this.hostWindow.isDestroyed()) {
      this.hostWindow.contentView.addChildView(view)
    }

    const wc = view.webContents
    const emitState = () => {
      if (!this.disposed) {
        this.emit('state', this.getState())
      }
    }

    wc.on('did-start-loading', emitState)
    wc.on('did-stop-loading', emitState)
    wc.on('did-navigate', emitState)
    wc.on('did-navigate-in-page', emitState)
    wc.on('page-title-updated', emitState)
    wc.on('did-fail-load', (_e, errorCode, _desc, validatedURL) => {
      // Ignore aborted navigation (-3)
      if (errorCode !== -3 && validatedURL) {
        emitState()
      }
    })

    wc.on('will-navigate', (event, url) => {
      if (url.startsWith('magnet:')) {
        event.preventDefault()
        void this.handleMagnetLink(url)
      }
    })

    wc.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('magnet:')) {
        void this.handleMagnetLink(url)
        return { action: 'deny' }
      }
      if (/^https?:\/\//i.test(url)) {
        void wc.loadURL(url).catch(() => {})
      }
      return { action: 'deny' }
    })

    this.view = view
    return view
  }

  private async handleMagnetLink(url: string): Promise<void> {
    const settings = this.db.getSettings(this.getDefaultSettings())
    const pageTitle = this.view?.webContents.getTitle() || '磁力资源'
    const dnMatch = url.match(/[?&]dn=([^&]+)/i)
    const title = dnMatch?.[1] ? decodeURIComponent(dnMatch[1]) : pageTitle

    if (settings.aria2Enabled) {
      const task = await this.downloadService.createTask({
        title,
        url,
        engine: 'aria2',
        extractPassword: this.presetPassword.trim() || null,
        autoExtract: true
      })
      const ev: BrowserDownloadInterceptedEvent = {
        taskId: task.id,
        title: task.title,
        filename: title,
        url
      }
      this.emit('downloadIntercepted', ev)
    } else {
      await shell.openExternal(url)
      const ev: BrowserDownloadInterceptedEvent = {
        taskId: `magnet-${Date.now()}`,
        title,
        filename: '已调用系统默认磁力客户端打开（如需内置接管可在设置中开启 Aria2）',
        url
      }
      this.emit('downloadIntercepted', ev)
    }
  }

  private handleWillDownload(item: DownloadItem): void {
    const settings = this.db.getSettings(this.getDefaultSettings())
    const rawFilename = item.getFilename() || 'download.bin'
    const savePath = makeUniqueFilePath(settings.downloadDir, rawFilename)
    item.setSavePath(savePath)

    const pageTitle = this.view?.webContents.getTitle() || ''
    const title = deriveTitleFromDownload(rawFilename, pageTitle)
    const url = item.getURL()

    const reg = this.downloadService.registerExternalDownload({
      title,
      url,
      destDir: settings.downloadDir,
      filePath: savePath,
      totalBytes: item.getTotalBytes(),
      extractPassword: this.presetPassword.trim() || null,
      autoExtract: true,
      handle: {
        pause: () => item.pause(),
        resume: () => item.resume(),
        cancel: () => item.cancel()
      }
    })

    const intercepted: BrowserDownloadInterceptedEvent = {
      taskId: reg.task.id,
      title,
      filename: path.basename(savePath),
      url
    }
    this.emit('downloadIntercepted', intercepted)

    let lastTickTime = Date.now()
    let lastTickBytes = item.getReceivedBytes()

    item.on('updated', (_event, state) => {
      if (state === 'progressing' && !item.isPaused()) {
        const now = Date.now()
        const elapsedMs = now - lastTickTime
        if (elapsedMs >= 450) {
          const received = item.getReceivedBytes()
          const total = item.getTotalBytes()
          const dtSec = Math.max(0.05, elapsedMs / 1000)
          const speed = Math.max(0, Math.round((received - lastTickBytes) / dtSec))
          const eta = speed > 0 && total > received ? Math.ceil((total - received) / speed) : null
          lastTickTime = now
          lastTickBytes = received
          reg.updateProgress(received, total, speed, eta)
        }
      }
    })

    item.once('done', (_event, state) => {
      if (state === 'completed') {
        void reg.complete(item.getSavePath()).catch((err) => {
          reg.fail((err as Error).message, false)
        })
      } else if (state === 'cancelled') {
        reg.fail('', true)
      } else {
        reg.fail(`浏览器下载中断 (${state})`, false)
      }
    })
  }

  getState(): BrowserState {
    if (!this.view || this.view.webContents.isDestroyed()) {
      return {
        url: DEFAULT_HOME_URL,
        title: '资源中转浏览器',
        canGoBack: false,
        canGoForward: false,
        isLoading: false,
        visible: this.visible
      }
    }
    const wc = this.view.webContents
    const history = wc.navigationHistory
    return {
      url: wc.getURL() || DEFAULT_HOME_URL,
      title: wc.getTitle() || '资源中转浏览器',
      canGoBack: history ? history.canGoBack() : false,
      canGoForward: history ? history.canGoForward() : false,
      isLoading: wc.isLoading(),
      visible: this.visible
    }
  }

  async navigate(rawUrl: string): Promise<void> {
    let target = rawUrl.trim()
    if (!target) return
    if (target.startsWith('magnet:')) {
      await this.handleMagnetLink(target)
      return
    }
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(target)) {
      target = `https://${target}`
    }
    const view = this.ensureView()
    this.hasLoadedOnce = true
    try {
      await view.webContents.loadURL(target)
    } catch (err) {
      // Ignore ERR_ABORTED (-3) when user quickly switches pages
      if ((err as { code?: string }).code !== 'ERR_ABORTED') {
        throw err
      }
    }
  }

  back(): void {
    const wc = this.view?.webContents
    if (wc && wc.navigationHistory.canGoBack()) {
      wc.navigationHistory.goBack()
    }
  }

  forward(): void {
    const wc = this.view?.webContents
    if (wc && wc.navigationHistory.canGoForward()) {
      wc.navigationHistory.goForward()
    }
  }

  reload(): void {
    this.view?.webContents.reload()
  }

  stop(): void {
    this.view?.webContents.stop()
  }

  setBounds(bounds: BrowserBounds): void {
    this.bounds = {
      x: Math.max(0, Math.round(bounds.x)),
      y: Math.max(0, Math.round(bounds.y)),
      width: Math.max(0, Math.round(bounds.width)),
      height: Math.max(0, Math.round(bounds.height))
    }
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.setBounds(this.bounds)
    }
  }

  setVisible(visible: boolean): void {
    this.visible = visible
    if (visible) {
      const view = this.ensureView()
      view.setBounds(this.bounds)
      view.setVisible(true)
      if (!this.hasLoadedOnce) {
        this.hasLoadedOnce = true
        void view.webContents.loadURL(DEFAULT_HOME_URL).catch(() => {})
      }
    } else if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.setVisible(false)
    }
    this.emit('state', this.getState())
  }

  setPresetPassword(password: string): void {
    this.presetPassword = password
  }
}

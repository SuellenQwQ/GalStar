import path from 'node:path'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, nativeTheme, net, protocol } from 'electron'
import { GalStarDatabase } from './db/database'
import { SourceService } from './services/sourceService'
import { MetadataService } from './services/metadataService'
import { ExtractService } from './services/extractService'
import { DownloadService } from './services/downloadService'
import { SaveService } from './services/saveService'
import { LauncherService } from './services/launcherService'
import { RelayBrowserManager } from './browser/relayBrowser'
import { registerIpcHandlers } from './ipc/registerHandlers'
import type { AppSettings, ThemeMode } from '../shared/types'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'galstar-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  }
])

let db: GalStarDatabase | null = null
let downloadService: DownloadService | null = null
let launcherService: LauncherService | null = null
let relayBrowser: RelayBrowserManager | null = null

function logToFile(msg: string): void {
  try {
    const logDir = path.join(app.getPath('userData'), 'logs')
    fs.mkdirSync(logDir, { recursive: true })
    const line = `[${new Date().toISOString()}] ${msg}\n`
    fs.appendFileSync(path.join(logDir, 'main.log'), line, 'utf8')
  } catch {
    // silent fallback
  }
}

process.on('uncaughtException', (err) => {
  const detail = err instanceof Error ? err.stack || err.message : String(err)
  console.error('[galstar] uncaughtException:', detail)
  logToFile(`uncaughtException: ${detail}`)
})

function resolveAppIconPath(): string | undefined {
  const candidate = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(app.getAppPath(), 'resources', 'icon.png')
  return fs.existsSync(candidate) ? candidate : undefined
}

let currentThemeMode: ThemeMode = 'dark'

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'system') return nativeTheme.shouldUseDarkColors
  return mode === 'dark'
}

export function applyWindowTheme(mode: ThemeMode): void {
  currentThemeMode = mode
  nativeTheme.themeSource = mode
  const isDark = resolveIsDark(mode)
  const bgColor = isDark ? '#0b0e17' : '#f4f6fb'
  const symbolColor = isDark ? '#94a3b8' : '#334155'

  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    try {
      win.setBackgroundColor(bgColor)
      win.setTitleBarOverlay({
        color: '#00000000',
        symbolColor,
        height: 40
      })
    } catch {
      // ignore if platform does not support titleBarOverlay
    }
  }
}

function getDefaultSettings(): AppSettings {
  return {
    theme: 'dark',
    downloadDir: path.join(app.getPath('downloads'), 'GalStar'),
    libraryDir: path.join(app.getPath('documents'), 'GalStarGames'),
    sevenZipPath: '',
    leProcPath: '',
    aria2Enabled: false,
    aria2RpcUrl: 'http://127.0.0.1:6800/jsonrpc',
    aria2Secret: '',
    maxConcurrentDownloads: 3,
    deleteArchiveAfterExtract: false,
    commonPasswords: [],
    nsfwBlur: true,
    maxAutoBackups: 10,
    browserBookmarks: [
      { id: 'bm-itch', title: 'itch.io 免费视觉小说', url: 'https://itch.io/games/free/tag-visual-novel' },
      { id: 'bm-github', title: 'GitHub 开源视觉小说', url: 'https://github.com/topics/renpy-visual-novels' },
      { id: 'bm-vndb', title: 'VNDB 资料库', url: 'https://vndb.org' },
      { id: 'bm-bgm', title: 'Bangumi 番组计划', url: 'https://bgm.tv' }
    ]
  }
}

function createWindow(initialTheme: ThemeMode = 'dark'): BrowserWindow {
  currentThemeMode = initialTheme
  nativeTheme.themeSource = initialTheme
  const isDark = resolveIsDark(initialTheme)
  const iconPath = resolveAppIconPath()
  const win = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: isDark ? '#0b0e17' : '#f4f6fb',
    title: 'GalStar - Galgame 资源中转下载与启动器',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: isDark ? '#94a3b8' : '#334155',
      height: 40
    },
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  return win
}

async function bootstrap(): Promise<void> {
  logToFile(`starting v${app.getVersion()} packaged=${app.isPackaged}`)
  const userData = app.getPath('userData')
  const dbPath = path.join(userData, 'galstar.db')
  const mediaDir = path.join(userData, 'media')
  const backupsDir = path.join(userData, 'backups')

  fs.mkdirSync(mediaDir, { recursive: true })
  fs.mkdirSync(backupsDir, { recursive: true })

  const resolvedMediaRoot = path.resolve(mediaDir)
  protocol.handle('galstar-media', (request) => {
    try {
      const url = new URL(request.url)
      const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      const targetPath = path.resolve(resolvedMediaRoot, relPath)
      if (!targetPath.startsWith(resolvedMediaRoot + path.sep)) {
        return new Response('Forbidden', { status: 403 })
      }
      if (!fs.existsSync(targetPath)) {
        return new Response('Not Found', { status: 404 })
      }
      return net.fetch(pathToFileURL(targetPath).href)
    } catch {
      return new Response('Bad Request', { status: 400 })
    }
  })

  db = await GalStarDatabase.open({ dbPath })
  db.normalizeInterruptedDownloads()

  const sourceService = new SourceService(db)
  const metadataService = new MetadataService(db, mediaDir)
  const extractService = new ExtractService(db, getDefaultSettings, metadataService)
  downloadService = new DownloadService(db, extractService, getDefaultSettings)
  const saveService = new SaveService(db, backupsDir, getDefaultSettings)
  launcherService = new LauncherService(db, getDefaultSettings, saveService)
  relayBrowser = new RelayBrowserManager(db, downloadService, getDefaultSettings)

  const sampleSourcePath = app.isPackaged
    ? path.join(process.resourcesPath, 'sources', 'sample-source.json')
    : path.join(app.getAppPath(), 'resources', 'sources', 'sample-source.json')

  try {
    sourceService.ensureBuiltinSource(sampleSourcePath)
  } catch (err) {
    console.error('[galstar] failed to import builtin sample source:', err)
    logToFile(`failed to import builtin sample source: ${err instanceof Error ? err.stack || err.message : String(err)}`)
  }

  const savedTheme = db.getSettings(getDefaultSettings()).theme ?? 'dark'

  registerIpcHandlers({
    db,
    sourceService,
    downloadService,
    metadataService,
    launcherService,
    saveService,
    relayBrowser,
    getDefaultSettings,
    applyWindowTheme
  })

  const win = createWindow(savedTheme)
  relayBrowser.attachToWindow(win)

  nativeTheme.on('updated', () => {
    if (currentThemeMode === 'system') {
      applyWindowTheme('system')
    }
  })

  // Automatically recognize and sync covers for any existing unmatched games in library
  win.webContents.once('did-finish-load', () => {
    void metadataService
      .autoMatchMissing((r) => {
        if (!win.isDestroyed()) {
          if (r.matched) {
            win.webContents.send('games:updated')
          }
          win.webContents.send('metadata:autoMatchDone', {
            gameId: r.gameId,
            matched: r.matched,
            title: r.game?.title ?? '',
            message: r.message
          })
        }
      }, true)
      .then((batch) => {
        if (batch.total > 0) {
          logToFile(`startup autoMatchMissing: matched=${batch.matched}/${batch.total}`)
        }
      })
      .catch((err) => {
        logToFile(`startup autoMatchMissing error: ${(err as Error).message}`)
      })
  })

  const sourceCount = sourceService.listSources().length
  const readyMsg = `[galstar] ready, sources=${sourceCount}`
  console.log(readyMsg)
  logToFile(readyMsg)
}

app.whenReady().then(() => {
  void bootstrap().catch((err) => {
    const detail = err instanceof Error ? err.stack || err.message : String(err)
    console.error('[galstar] bootstrap error:', detail)
    logToFile(`bootstrap error: ${detail}`)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const mode = db?.getSettings(getDefaultSettings()).theme ?? 'dark'
      createWindow(mode)
    }
  })
})

app.on('before-quit', () => {
  relayBrowser?.dispose()
  launcherService?.dispose()
  downloadService?.dispose()
  db?.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

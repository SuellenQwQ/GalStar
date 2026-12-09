import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import https from 'node:https'
import { EventEmitter } from 'node:events'
import type { GalStarDatabase } from '../db/database'
import type {
  AppSettings,
  CreateDownloadTaskInput,
  DownloadProgressEvent,
  DownloadTask,
  Game
} from '../../shared/types'
import { ExtractService, isNonFirstVolume, NeedPasswordError } from './extractService'

const ARCHIVE_EXT_RE = /\.(?:zip|7z|rar|tar|gz|xz|bz2|\d{3,})$/i

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'download.bin'
}

function extractFilenameFromHeaders(
  disposition: string | string[] | undefined,
  finalUrl: string,
  fallbackTitle: string
): string {
  const header = Array.isArray(disposition) ? disposition[0] : disposition
  if (header) {
    const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)
    if (utf8Match?.[1]) {
      try {
        return sanitizeFilename(decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, '')))
      } catch {
        // ignore
      }
    }
    const plainMatch = header.match(/filename\s*=\s*"?([^";]+)"?/i)
    if (plainMatch?.[1]) {
      return sanitizeFilename(plainMatch[1].trim())
    }
  }

  try {
    const u = new URL(finalUrl)
    const base = path.basename(u.pathname)
    if (base && base !== '/' && base.includes('.')) {
      return sanitizeFilename(decodeURIComponent(base))
    }
  } catch {
    // ignore
  }

  return `${sanitizeFilename(fallbackTitle)}.bin`
}

interface ActiveHttpDownload {
  abort: () => void
  reason: 'pause' | 'cancel' | null
}

export interface ExternalDownloadHandle {
  pause: () => void
  resume: () => void
  cancel: () => void
}

export interface ExternalDownloadRegistration {
  task: DownloadTask
  updateProgress: (
    downloadedBytes: number,
    totalBytes: number,
    speedBytesPerSec: number,
    etaSeconds: number | null
  ) => void
  complete: (finalPath?: string) => Promise<void>
  fail: (errorMessage: string, cancelled?: boolean) => void
}

export class DownloadService extends EventEmitter {
  private readonly activeHttp = new Map<string, ActiveHttpDownload>()
  private readonly activeExternal = new Map<string, ExternalDownloadHandle>()
  private readonly aria2Gids = new Map<string, string>()
  private aria2PollTimer: NodeJS.Timeout | null = null
  private disposed = false

  constructor(
    private readonly db: GalStarDatabase,
    private readonly extractService: ExtractService,
    private readonly getDefaultSettings: () => AppSettings
  ) {
    super()
  }

  dispose(): void {
    this.disposed = true
    if (this.aria2PollTimer) {
      clearInterval(this.aria2PollTimer)
      this.aria2PollTimer = null
    }
    for (const active of this.activeHttp.values()) {
      active.reason = 'pause'
      active.abort()
    }
    this.activeHttp.clear()
    for (const ext of this.activeExternal.values()) {
      try {
        ext.pause()
      } catch {
        // ignore
      }
    }
    this.activeExternal.clear()
  }

  listTasks(): DownloadTask[] {
    return this.db.listDownloadTasks()
  }

  private emitProgress(task: DownloadTask, speedBytesPerSec = 0, etaSeconds: number | null = null): void {
    const payload: DownloadProgressEvent = {
      taskId: task.id,
      status: task.status,
      downloadedBytes: task.downloadedBytes,
      totalBytes: task.totalBytes,
      speedBytesPerSec,
      etaSeconds,
      errorMessage: task.errorMessage,
      gameId: task.gameId,
      filePath: task.filePath,
      extractDir: task.extractDir
    }
    this.emit('progress', payload)
  }

  async createTask(input: CreateDownloadTaskInput): Promise<DownloadTask> {
    const settings = this.getSettings()
    const destDir = input.destDir || settings.downloadDir
    fs.mkdirSync(destDir, { recursive: true })

    const isMagnet = input.url.trim().startsWith('magnet:')
    const engine =
      input.engine ?? (isMagnet || settings.aria2Enabled ? 'aria2' : 'http')

    const task = this.db.createDownloadTask({
      ...input,
      destDir,
      engine,
      status: 'queued'
    })

    this.emitProgress(task)
    void this.processQueue()
    return task
  }

  async importLocalArchive(
    filePath: string,
    title?: string,
    password?: string
  ): Promise<DownloadTask> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`文件不存在: ${filePath}`)
    }
    const derivedTitle =
      title?.trim() ||
      path.basename(filePath).replace(/\.(?:7z|zip|rar)(?:\.\d{3,})?$/i, '')

    const task = this.db.createDownloadTask({
      title: derivedTitle,
      url: filePath,
      engine: 'local',
      destDir: path.dirname(filePath),
      filePath,
      extractPassword: password ?? null,
      autoExtract: true,
      status: 'extracting'
    })

    const stat = fs.statSync(filePath)
    this.db.updateDownloadTask(task.id, {
      totalBytes: stat.size,
      downloadedBytes: stat.size
    })

    this.emitProgress(this.db.getDownloadTask(task.id)!)
    void this.runExtraction(task.id, password)
    return this.db.getDownloadTask(task.id)!
  }

  registerExternalDownload(input: {
    title: string
    url: string
    destDir: string
    filePath: string
    totalBytes?: number
    extractPassword?: string | null
    autoExtract?: boolean
    handle: ExternalDownloadHandle
  }): ExternalDownloadRegistration {
    fs.mkdirSync(input.destDir, { recursive: true })
    const created = this.db.createDownloadTask({
      title: input.title,
      url: input.url,
      engine: 'browser',
      destDir: input.destDir,
      filePath: input.filePath,
      extractPassword: input.extractPassword ?? null,
      autoExtract: input.autoExtract ?? true,
      status: 'downloading'
    })

    const initial = this.db.updateDownloadTask(created.id, {
      filePath: input.filePath,
      totalBytes: input.totalBytes ?? 0,
      status: 'downloading'
    })

    this.activeExternal.set(initial.id, input.handle)
    this.emitProgress(initial, 0, null)

    return {
      task: initial,
      updateProgress: (downloadedBytes, totalBytes, speedBytesPerSec, etaSeconds) => {
        const cur = this.db.getDownloadTask(initial.id)
        if (!cur || cur.status === 'cancelled' || cur.status === 'completed' || cur.status === 'extracted') {
          return
        }
        const updated = this.db.updateDownloadTask(initial.id, {
          downloadedBytes,
          totalBytes: totalBytes || cur.totalBytes
        })
        this.emitProgress(updated, speedBytesPerSec, etaSeconds)
      },
      complete: async (finalPath?: string) => {
        this.activeExternal.delete(initial.id)
        const cur = this.db.getDownloadTask(initial.id)
        if (!cur || cur.status === 'cancelled') return
        const resolvedPath = finalPath || cur.filePath
        let size = cur.totalBytes
        if (resolvedPath && fs.existsSync(resolvedPath)) {
          try {
            size = fs.statSync(resolvedPath).size
          } catch {
            // ignore
          }
        }
        const completed = this.db.updateDownloadTask(initial.id, {
          filePath: resolvedPath,
          downloadedBytes: size || cur.downloadedBytes,
          totalBytes: size || cur.totalBytes,
          status: 'completed',
          errorMessage: null
        })
        this.emitProgress(completed, 0, 0)
        await this.onDownloadFinished(completed)
      },
      fail: (errorMessage: string, cancelled = false) => {
        this.activeExternal.delete(initial.id)
        const cur = this.db.getDownloadTask(initial.id)
        if (!cur) return
        const next = this.db.updateDownloadTask(initial.id, {
          status: cancelled ? 'cancelled' : 'failed',
          errorMessage: cancelled ? null : errorMessage
        })
        this.emitProgress(next)
      }
    }
  }

  private getSettings(): AppSettings {
    return this.db.getSettings(this.getDefaultSettings())
  }

  async processQueue(): Promise<void> {
    if (this.disposed) return
    const settings = this.getSettings()
    const limit = Math.max(1, settings.maxConcurrentDownloads || 3)
    const tasks = this.db.listDownloadTasks()
    const activeCount = tasks.filter((t) => t.status === 'downloading').length
    const available = limit - activeCount
    if (available <= 0) return

    const queued = tasks
      .filter((t) => t.status === 'queued')
      .slice()
      .reverse() // FIFO

    for (const task of queued.slice(0, available)) {
      if (task.engine === 'aria2') {
        void this.startAria2Task(task)
      } else {
        void this.startHttpTask(task)
      }
    }
  }

  private async startHttpTask(task: DownloadTask): Promise<void> {
    const running = this.db.updateDownloadTask(task.id, {
      status: 'downloading',
      errorMessage: null
    })
    this.emitProgress(running)

    try {
      await this.executeHttpDownload(running)
    } catch (err) {
      const current = this.db.getDownloadTask(task.id)
      if (!current || current.status === 'paused' || current.status === 'cancelled') {
        return
      }
      const failed = this.db.updateDownloadTask(task.id, {
        status: 'failed',
        errorMessage: (err as Error).message
      })
      this.emitProgress(failed)
      void this.processQueue()
    }
  }

  private executeHttpDownload(task: DownloadTask): Promise<void> {
    return new Promise((resolve, reject) => {
      let currentUrl = task.url
      let redirects = 0
      const maxRedirects = 10
      let activeReq: http.ClientRequest | null = null
      let fileStream: fs.WriteStream | null = null
      let progressTimer: NodeJS.Timeout | null = null

      const controller: ActiveHttpDownload = {
        reason: null,
        abort: () => {
          if (progressTimer) {
            clearInterval(progressTimer)
            progressTimer = null
          }
          if (activeReq) {
            activeReq.destroy()
            activeReq = null
          }
          if (fileStream) {
            fileStream.close()
            fileStream = null
          }
        }
      }
      this.activeHttp.set(task.id, controller)

      const cleanup = () => {
        if (progressTimer) {
          clearInterval(progressTimer)
          progressTimer = null
        }
        this.activeHttp.delete(task.id)
      }

      const requestUrl = (urlStr: string) => {
        let parsed: URL
        try {
          parsed = new URL(urlStr)
        } catch (err) {
          cleanup()
          reject(new Error(`无效的下载 URL: ${urlStr}`))
          return
        }

        const lib = parsed.protocol === 'https:' ? https : http

        // Determine existing partial size if we already have a target filePath
        let existingBytes = 0
        if (task.filePath && fs.existsSync(`${task.filePath}.part`)) {
          existingBytes = fs.statSync(`${task.filePath}.part`).size
        }

        const headers: Record<string, string> = {
          'User-Agent': 'galstar/0.1 (https://github.com/galstar)',
          ...task.headers
        }
        if (existingBytes > 0) {
          headers['Range'] = `bytes=${existingBytes}-`
        }

        const req = lib.request(
          parsed,
          {
            method: 'GET',
            headers
          },
          (res) => {
            const status = res.statusCode ?? 0

            // Handle redirects manually up to 10 times
            if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
              res.resume()
              if (redirects >= maxRedirects) {
                cleanup()
                reject(new Error('HTTP 重定向次数过多（超过 10 次）'))
                return
              }
              redirects += 1
              currentUrl = new URL(res.headers.location, urlStr).toString()
              requestUrl(currentUrl)
              return
            }

            if (status !== 200 && status !== 206) {
              res.resume()
              cleanup()
              reject(new Error(`HTTP 下载失败: 状态码 ${status}`))
              return
            }

            const filename = task.filePath
              ? path.basename(task.filePath)
              : extractFilenameFromHeaders(res.headers['content-disposition'], currentUrl, task.title)

            const finalPath = task.filePath || path.join(task.destDir, filename)
            const partPath = `${finalPath}.part`
            fs.mkdirSync(path.dirname(finalPath), { recursive: true })

            const isAppend = status === 206 && existingBytes > 0
            let downloaded = isAppend ? existingBytes : 0
            const contentLength = Number(res.headers['content-length'] || 0)
            let totalBytes = 0
            if (isAppend) {
              const contentRange = res.headers['content-range']
              const totalMatch = contentRange?.match(/\/(\d+)$/)
              totalBytes = totalMatch ? Number(totalMatch[1]) : existingBytes + contentLength
            } else {
              totalBytes = contentLength
            }

            this.db.updateDownloadTask(task.id, {
              filePath: finalPath,
              totalBytes,
              downloadedBytes: downloaded
            })

            fileStream = fs.createWriteStream(partPath, {
              flags: isAppend ? 'a' : 'w'
            })

            let lastTickBytes = downloaded
            let lastTickTime = Date.now()

            progressTimer = setInterval(() => {
              const now = Date.now()
              const dtSec = Math.max(0.05, (now - lastTickTime) / 1000)
              const delta = downloaded - lastTickBytes
              const speed = Math.max(0, Math.round(delta / dtSec))
              const eta =
                speed > 0 && totalBytes > downloaded
                  ? Math.ceil((totalBytes - downloaded) / speed)
                  : null
              lastTickBytes = downloaded
              lastTickTime = now

              const updated = this.db.updateDownloadTask(task.id, {
                downloadedBytes: downloaded,
                totalBytes
              })
              this.emitProgress(updated, speed, eta)
            }, 500)

            res.on('data', (chunk: Buffer) => {
              downloaded += chunk.length
              if (fileStream && !fileStream.write(chunk)) {
                res.pause()
                fileStream.once('drain', () => res.resume())
              }
            })

            res.on('error', (err) => {
              if (controller.reason) {
                cleanup()
                resolve()
                return
              }
              controller.abort()
              cleanup()
              reject(err)
            })

            res.on('end', () => {
              if (controller.reason) {
                cleanup()
                resolve()
                return
              }
              if (!fileStream) {
                cleanup()
                resolve()
                return
              }
              fileStream.end(() => {
                cleanup()
                if (controller.reason) {
                  resolve()
                  return
                }
                try {
                  if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath)
                  fs.renameSync(partPath, finalPath)
                } catch (renameErr) {
                  reject(renameErr)
                  return
                }

                const completed = this.db.updateDownloadTask(task.id, {
                  filePath: finalPath,
                  downloadedBytes: downloaded,
                  totalBytes: totalBytes || downloaded,
                  status: 'completed'
                })
                this.emitProgress(completed, 0, 0)
                void this.onDownloadFinished(completed).then(resolve, reject)
              })
            })
          }
        )

        activeReq = req
        req.on('error', (err) => {
          if (controller.reason) {
            cleanup()
            resolve()
            return
          }
          cleanup()
          reject(err)
        })
        req.end()
      }

      requestUrl(currentUrl)
    })
  }

  private async onDownloadFinished(task: DownloadTask): Promise<void> {
    if (
      task.autoExtract &&
      task.filePath &&
      ARCHIVE_EXT_RE.test(task.filePath) &&
      !isNonFirstVolume(task.filePath)
    ) {
      await this.runExtraction(task.id)
    }
    void this.processQueue()
  }

  private async runExtraction(taskId: string, overridePassword?: string): Promise<Game | null> {
    const extracting = this.db.updateDownloadTask(taskId, {
      status: 'extracting',
      errorMessage: null
    })
    this.emitProgress(extracting)

    try {
      const game = await this.extractService.extractAndImportTask(taskId, overridePassword)
      const done = this.db.getDownloadTask(taskId)!
      this.emitProgress(done)
      this.emit('gameImported', game)
      return game
    } catch (err) {
      if (err instanceof NeedPasswordError) {
        const needPw = this.db.updateDownloadTask(taskId, {
          status: 'need_password',
          errorMessage: err.message
        })
        this.emitProgress(needPw)
        return null
      }
      const failed = this.db.updateDownloadTask(taskId, {
        status: 'failed',
        errorMessage: (err as Error).message
      })
      this.emitProgress(failed)
      return null
    }
  }

  async submitExtractPassword(taskId: string, password: string): Promise<void> {
    const task = this.db.getDownloadTask(taskId)
    if (!task) throw new Error(`任务不存在: ${taskId}`)
    this.db.updateDownloadTask(taskId, { extractPassword: password })
    await this.runExtraction(taskId, password)
  }

  async pauseTask(taskId: string): Promise<void> {
    const task = this.db.getDownloadTask(taskId)
    if (!task) return

    if (task.engine === 'aria2') {
      const gid = this.aria2Gids.get(taskId)
      if (gid) {
        await this.aria2Rpc('aria2.pause', [gid]).catch(() => {})
      }
    } else if (task.engine === 'browser') {
      this.activeExternal.get(taskId)?.pause()
    } else {
      const active = this.activeHttp.get(taskId)
      if (active) {
        active.reason = 'pause'
        active.abort()
      }
    }

    const paused = this.db.updateDownloadTask(taskId, { status: 'paused' })
    this.emitProgress(paused)
    void this.processQueue()
  }

  async resumeTask(taskId: string): Promise<void> {
    const task = this.db.getDownloadTask(taskId)
    if (!task) return

    if (task.engine === 'aria2') {
      const gid = this.aria2Gids.get(taskId)
      if (gid) {
        await this.aria2Rpc('aria2.unpause', [gid]).catch(() => {})
        const downloading = this.db.updateDownloadTask(taskId, { status: 'downloading' })
        this.emitProgress(downloading)
        this.ensureAria2Poller()
        return
      }
    } else if (task.engine === 'browser') {
      const ext = this.activeExternal.get(taskId)
      if (ext) {
        ext.resume()
        const downloading = this.db.updateDownloadTask(taskId, { status: 'downloading' })
        this.emitProgress(downloading)
        return
      }
      if (/^https?:\/\//i.test(task.url)) {
        const queued = this.db.updateDownloadTask(taskId, {
          engine: 'http',
          status: 'queued',
          errorMessage: null
        })
        this.emitProgress(queued)
        void this.processQueue()
        return
      }
      const failed = this.db.updateDownloadTask(taskId, {
        status: 'failed',
        errorMessage: '浏览器会话下载流已失效，请在中转浏览器中重新点击下载'
      })
      this.emitProgress(failed)
      return
    }

    const queued = this.db.updateDownloadTask(taskId, {
      status: 'queued',
      errorMessage: null
    })
    this.emitProgress(queued)
    void this.processQueue()
  }

  async retryTask(taskId: string): Promise<void> {
    const task = this.db.getDownloadTask(taskId)
    if (!task) return

    if (task.filePath && fs.existsSync(task.filePath) && task.autoExtract) {
      await this.runExtraction(taskId)
      return
    }

    const queued = this.db.updateDownloadTask(taskId, {
      status: 'queued',
      errorMessage: null
    })
    this.emitProgress(queued)
    void this.processQueue()
  }

  async cancelTask(taskId: string): Promise<void> {
    const task = this.db.getDownloadTask(taskId)
    if (!task) return

    if (task.engine === 'aria2') {
      const gid = this.aria2Gids.get(taskId)
      if (gid) {
        await this.aria2Rpc('aria2.remove', [gid]).catch(() => {})
        this.aria2Gids.delete(taskId)
      }
    } else if (task.engine === 'browser') {
      const ext = this.activeExternal.get(taskId)
      if (ext) {
        ext.cancel()
        this.activeExternal.delete(taskId)
      }
    } else {
      const active = this.activeHttp.get(taskId)
      if (active) {
        active.reason = 'cancel'
        active.abort()
      }
    }

    if (task.filePath) {
      const partPath = `${task.filePath}.part`
      if (fs.existsSync(partPath)) {
        try {
          fs.unlinkSync(partPath)
        } catch {
          // ignore
        }
      }
    }

    const cancelled = this.db.updateDownloadTask(taskId, { status: 'cancelled' })
    this.emitProgress(cancelled)
    void this.processQueue()
  }

  async deleteTask(taskId: string): Promise<void> {
    await this.cancelTask(taskId)
    this.db.deleteDownloadTask(taskId)
  }

  // ==================== Aria2 JSON-RPC ====================

  private async aria2Rpc(method: string, params: unknown[]): Promise<unknown> {
    const settings = this.getSettings()
    const rpcParams = settings.aria2Secret
      ? [`token:${settings.aria2Secret}`, ...params]
      : params

    const res = await fetch(settings.aria2RpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 'galstar',
        method,
        params: rpcParams
      })
    })
    if (!res.ok) {
      throw new Error(`Aria2 RPC 请求失败: HTTP ${res.status}`)
    }
    const json = (await res.json()) as { result?: unknown; error?: { message?: string } }
    if (json.error) {
      throw new Error(`Aria2 RPC 错误: ${json.error.message || '未知错误'}`)
    }
    return json.result
  }

  private async startAria2Task(task: DownloadTask): Promise<void> {
    try {
      const options: Record<string, unknown> = { dir: task.destDir }
      if (Object.keys(task.headers).length > 0) {
        options.header = Object.entries(task.headers).map(([k, v]) => `${k}: ${v}`)
      }
      const gid = (await this.aria2Rpc('aria2.addUri', [[task.url], options])) as string
      this.aria2Gids.set(task.id, gid)
      const downloading = this.db.updateDownloadTask(task.id, {
        status: 'downloading',
        errorMessage: null
      })
      this.emitProgress(downloading)
      this.ensureAria2Poller()
    } catch (err) {
      const failed = this.db.updateDownloadTask(task.id, {
        status: 'failed',
        errorMessage: `Aria2 启动失败: ${(err as Error).message}`
      })
      this.emitProgress(failed)
      void this.processQueue()
    }
  }

  private ensureAria2Poller(): void {
    if (this.aria2PollTimer || this.disposed) return
    this.aria2PollTimer = setInterval(() => {
      void this.pollAria2()
    }, 1000)
  }

  private async pollAria2(): Promise<void> {
    if (this.aria2Gids.size === 0) {
      if (this.aria2PollTimer) {
        clearInterval(this.aria2PollTimer)
        this.aria2PollTimer = null
      }
      return
    }

    for (const [taskId, gid] of Array.from(this.aria2Gids.entries())) {
      try {
        const info = (await this.aria2Rpc('aria2.tellStatus', [
          gid,
          ['status', 'totalLength', 'completedLength', 'downloadSpeed', 'errorMessage', 'files']
        ])) as {
          status: string
          totalLength: string
          completedLength: string
          downloadSpeed: string
          errorMessage?: string
          files?: Array<{ path?: string }>
        }

        const totalBytes = Number(info.totalLength || 0)
        const downloadedBytes = Number(info.completedLength || 0)
        const speed = Number(info.downloadSpeed || 0)
        const eta =
          speed > 0 && totalBytes > downloadedBytes
            ? Math.ceil((totalBytes - downloadedBytes) / speed)
            : null
        const filePath = info.files?.[0]?.path || null

        if (info.status === 'complete') {
          this.aria2Gids.delete(taskId)
          const completed = this.db.updateDownloadTask(taskId, {
            status: 'completed',
            totalBytes,
            downloadedBytes,
            filePath
          })
          this.emitProgress(completed, 0, 0)
          await this.onDownloadFinished(completed)
        } else if (info.status === 'error') {
          this.aria2Gids.delete(taskId)
          const failed = this.db.updateDownloadTask(taskId, {
            status: 'failed',
            errorMessage: info.errorMessage || 'Aria2 下载失败'
          })
          this.emitProgress(failed)
          void this.processQueue()
        } else if (info.status === 'paused') {
          const paused = this.db.updateDownloadTask(taskId, {
            status: 'paused',
            totalBytes,
            downloadedBytes,
            filePath
          })
          this.emitProgress(paused)
        } else {
          const active = this.db.updateDownloadTask(taskId, {
            status: 'downloading',
            totalBytes,
            downloadedBytes,
            filePath
          })
          this.emitProgress(active, speed, eta)
        }
      } catch {
        // transient RPC failure
      }
    }
  }
}

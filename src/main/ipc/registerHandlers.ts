import path from 'node:path'
import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { GalStarDatabase } from '../db/database'
import type { SourceService } from '../services/sourceService'
import type { DownloadService } from '../services/downloadService'
import type { MetadataService } from '../services/metadataService'
import type { LauncherService } from '../services/launcherService'
import type { SaveService } from '../services/saveService'
import type { RelayBrowserManager } from '../browser/relayBrowser'
import { detectExecutables } from '../utils/exeDetect'
import { scanLocalRootDirectory } from '../utils/galScanner'
import { detectLeProcPath, resolveSevenZipBinary } from '../utils/toolPaths'
import type {
  AppSettings,
  BatchImportItem,
  BrowserBounds,
  CreateDownloadTaskInput,
  CreateGameInput,
  Game,
  MetadataCandidate,
  ThemeMode,
  UpdateGameInput
} from '../../shared/types'

export interface ServicesContext {
  db: GalStarDatabase
  sourceService: SourceService
  downloadService: DownloadService
  metadataService: MetadataService
  launcherService: LauncherService
  saveService: SaveService
  relayBrowser?: RelayBrowserManager
  getDefaultSettings: () => AppSettings
  applyWindowTheme?: (mode: ThemeMode) => void
}

function broadcast(channel: string, ...args: unknown[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, ...args)
    }
  }
}

export function registerIpcHandlers(ctx: ServicesContext): void {
  const {
    db,
    sourceService,
    downloadService,
    metadataService,
    launcherService,
    saveService,
    relayBrowser,
    getDefaultSettings,
    applyWindowTheme
  } = ctx

  if (relayBrowser) {
    relayBrowser.on('state', (state) => {
      broadcast('browser:state', state)
    })
    relayBrowser.on('downloadIntercepted', (ev) => {
      broadcast('browser:downloadIntercepted', ev)
    })
  }

  // Service event forwarding
  downloadService.on('progress', (ev) => {
    broadcast('download:progress', ev)
  })
  downloadService.on('gameImported', () => {
    broadcast('games:updated')
  })
  launcherService.on('gameStarted', (state) => {
    broadcast('game:started', state)
    broadcast('games:updated')
  })
  launcherService.on('gameStopped', (ev) => {
    broadcast('game:stopped', ev)
    broadcast('games:updated')
  })

  // ==================== Games ====================
  ipcMain.handle('games:list', () => db.listGames())
  ipcMain.handle('games:get', (_e, id: string) => db.getGame(id))
  ipcMain.handle('games:create', (_e, input: CreateGameInput) => {
    const game = db.createGame(input)
    broadcast('games:updated')
    return game
  })
  ipcMain.handle('games:update', (_e, id: string, input: UpdateGameInput) => {
    const game = db.updateGame(id, input)
    broadcast('games:updated')
    return game
  })
  ipcMain.handle('games:delete', (_e, id: string) => {
    db.deleteGame(id)
    broadcast('games:updated')
  })

  ipcMain.handle('games:importDir', async (_e, dirPath?: string) => {
    let targetDir = dirPath
    if (!targetDir) {
      const res = await dialog.showOpenDialog({
        title: '选择本地游戏目录',
        properties: ['openDirectory']
      })
      if (res.canceled || res.filePaths.length === 0) return null
      targetDir = res.filePaths[0]
    }
    const genericSubdirs = new Set([
      'game',
      'games',
      'bin',
      'release',
      'win32',
      'win64',
      'x64',
      'x86',
      'chs',
      'cn',
      'jp',
      'data'
    ])
    let title = path.basename(targetDir)
    if (genericSubdirs.has(title.toLowerCase())) {
      const parentBase = path.basename(path.dirname(targetDir))
      if (parentBase && !/^[a-z]:\\?$/i.test(parentBase)) {
        title = parentBase
      }
    }
    const exes = detectExecutables(targetDir, title)
    const game = db.createGame({
      title,
      status: 'want',
      installDir: targetDir,
      exePath: exes[0]?.path ?? null
    })
    broadcast('games:updated')

    // Automatically identify the Galgame online and sync cover/backdrop in background
    void metadataService
      .autoMatchGame(game.id)
      .then((res) => {
        if (res.matched) {
          broadcast('games:updated')
        }
        broadcast('metadata:autoMatchDone', {
          gameId: game.id,
          matched: res.matched,
          title: res.game?.title ?? game.title,
          message: res.message
        })
      })
      .catch((err) => {
        broadcast('metadata:autoMatchDone', {
          gameId: game.id,
          matched: false,
          title: game.title,
          message: `自动识别失败: ${(err as Error).message}`
        })
      })

    return game
  })

  ipcMain.handle('games:detectExes', (_e, dirPath: string, titleHint?: string) =>
    detectExecutables(dirPath, titleHint)
  )

  ipcMain.handle('games:scanRootDir', async (_e, rootDir?: string) => {
    let targetDir = rootDir
    if (!targetDir) {
      const res = await dialog.showOpenDialog({
        title: '选择要批量扫描的游戏总目录',
        properties: ['openDirectory']
      })
      if (res.canceled || res.filePaths.length === 0) return null
      targetDir = res.filePaths[0]
    }
    const existing = db.listGames()
    const candidates = scanLocalRootDirectory(targetDir, existing)
    return { rootDir: targetDir, candidates }
  })

  ipcMain.handle(
    'games:batchImport',
    async (_e, items: BatchImportItem[], autoMatchMetadata = true) => {
      const existing = db.listGames()
      const existingDirs = new Set(
        existing
          .map((g) => (g.installDir ? path.resolve(g.installDir).toLowerCase() : null))
          .filter((p): p is string => Boolean(p))
      )
      const existingExes = new Set(
        existing
          .map((g) => (g.exePath ? path.resolve(g.exePath).toLowerCase() : null))
          .filter((p): p is string => Boolean(p))
      )

      const imported: Game[] = []
      let skipped = 0

      for (const item of items) {
        const dirKey = path.resolve(item.installDir).toLowerCase()
        const exeKey = item.exePath ? path.resolve(item.exePath).toLowerCase() : null
        if (existingDirs.has(dirKey) || (exeKey && existingExes.has(exeKey))) {
          skipped += 1
          continue
        }
        const created = db.createGame({
          title: item.title.trim() || path.basename(item.installDir),
          status: 'want',
          installDir: item.installDir,
          exePath: item.exePath
        })
        existingDirs.add(dirKey)
        if (exeKey) existingExes.add(exeKey)
        imported.push(created)
      }

      if (imported.length > 0) {
        broadcast('games:updated')
      }

      if (autoMatchMetadata && imported.length > 0) {
        void (async () => {
          let matchedCount = 0
          for (const g of imported) {
            try {
              const res = await metadataService.autoMatchGame(g.id)
              if (res.matched) {
                matchedCount += 1
                broadcast('games:updated')
              }
            } catch {
              // continue batch on single-game failure
            }
            await new Promise((r) => setTimeout(r, 350))
          }
          broadcast('metadata:autoMatchDone', {
            gameId: imported[0].id,
            matched: matchedCount > 0,
            title: `${imported.length} 部游戏`,
            message: `批量识别完成：已为 ${matchedCount} / ${imported.length} 部新导入游戏同步封面与资料`
          })
        })()
      }

      return { imported, skipped }
    }
  )

  // ==================== Launcher ====================
  ipcMain.handle('launcher:launch', (_e, gameId: string) => launcherService.launchGame(gameId))
  ipcMain.handle('launcher:running', () => launcherService.getRunningGames())
  ipcMain.handle('launcher:sessions', (_e, gameId: string) => db.listPlaySessions(gameId))
  ipcMain.handle('launcher:openFolder', async (_e, gameId: string) => {
    const game = db.getGame(gameId)
    if (game?.installDir) {
      await shell.openPath(game.installDir)
    }
  })

  // ==================== Metadata ====================
  ipcMain.handle(
    'metadata:search',
    (_e, query: string, provider: 'all' | 'bangumi' | 'vndb' = 'all') =>
      metadataService.searchAll(query, provider)
  )
  ipcMain.handle('metadata:apply', async (_e, gameId: string, candidate: MetadataCandidate) => {
    const updated = await metadataService.applyCandidateToGame(gameId, candidate)
    broadcast('games:updated')
    return updated
  })
  ipcMain.handle('metadata:fetchByIds', (_e, vndbId?: string | null, bangumiId?: string | null) =>
    metadataService.fetchByIds(vndbId, bangumiId)
  )
  ipcMain.handle('metadata:autoMatch', async (_e, gameId: string) => {
    const res = await metadataService.autoMatchGame(gameId)
    if (res.matched) {
      broadcast('games:updated')
    }
    return res
  })
  ipcMain.handle('metadata:autoMatchMissing', async () => {
    const res = await metadataService.autoMatchMissing((r) => {
      if (r.matched) {
        broadcast('games:updated')
      }
    })
    broadcast('games:updated')
    return res
  })

  // ==================== Sources ====================
  ipcMain.handle('sources:list', () => sourceService.listSources())
  ipcMain.handle('sources:importUrl', (_e, url: string) => sourceService.importFromUrl(url))
  ipcMain.handle('sources:importFile', async (_e, filePath?: string) => {
    let target = filePath
    if (!target) {
      const res = await dialog.showOpenDialog({
        title: '选择订阅源 JSON 文件',
        filters: [{ name: 'JSON 订阅源', extensions: ['json'] }],
        properties: ['openFile']
      })
      if (res.canceled || res.filePaths.length === 0) return null
      target = res.filePaths[0]
    }
    return sourceService.importFromFile(target, 'file')
  })
  ipcMain.handle('sources:refresh', (_e, sourceId: string) => sourceService.refreshSource(sourceId))
  ipcMain.handle('sources:toggle', (_e, sourceId: string, enabled: boolean) =>
    sourceService.toggleSource(sourceId, enabled)
  )
  ipcMain.handle('sources:delete', (_e, sourceId: string) => sourceService.deleteSource(sourceId))
  ipcMain.handle('sources:searchItems', (_e, query: string, sourceId?: string) =>
    sourceService.searchItems(query, sourceId)
  )

  // ==================== Downloads ====================
  ipcMain.handle('downloads:list', () => downloadService.listTasks())
  ipcMain.handle('downloads:create', async (_e, input: CreateDownloadTaskInput) => {
    const settings = db.getSettings(getDefaultSettings())
    if (input.url.trim().startsWith('magnet:') && !settings.aria2Enabled) {
      await shell.openExternal(input.url.trim())
      return {
        id: `ext-${Date.now()}`,
        title: input.title,
        sourceId: input.sourceId ?? null,
        sourceItemId: input.sourceItemId ?? null,
        vndbId: input.vndbId ?? null,
        bangumiId: input.bangumiId ?? null,
        url: input.url,
        engine: 'local',
        headers: input.headers ?? {},
        destDir: settings.downloadDir,
        filePath: '已调用系统默认磁力客户端打开（如需内置下载请在设置中启用 Aria2）',
        totalBytes: 0,
        downloadedBytes: 0,
        speedBytesPerSec: 0,
        etaSeconds: null,
        status: 'completed',
        extractPassword: null,
        autoExtract: false,
        extractDir: null,
        gameId: null,
        errorMessage: null,
        createdAt: new Date().toISOString()
      }
    }
    return downloadService.createTask(input)
  })
  ipcMain.handle(
    'downloads:importArchive',
    async (_e, filePath?: string, title?: string, password?: string) => {
      let target = filePath
      if (!target) {
        const res = await dialog.showOpenDialog({
          title: '选择游戏压缩包',
          filters: [
            { name: '压缩包文件', extensions: ['zip', '7z', 'rar', '001'] },
            { name: '所有文件', extensions: ['*'] }
          ],
          properties: ['openFile']
        })
        if (res.canceled || res.filePaths.length === 0) return null
        target = res.filePaths[0]
      }
      return downloadService.importLocalArchive(target, title, password)
    }
  )
  ipcMain.handle('downloads:pause', (_e, taskId: string) => downloadService.pauseTask(taskId))
  ipcMain.handle('downloads:resume', (_e, taskId: string) => downloadService.resumeTask(taskId))
  ipcMain.handle('downloads:retry', (_e, taskId: string) => downloadService.retryTask(taskId))
  ipcMain.handle('downloads:cancel', (_e, taskId: string) => downloadService.cancelTask(taskId))
  ipcMain.handle('downloads:delete', (_e, taskId: string) => downloadService.deleteTask(taskId))
  ipcMain.handle('downloads:submitPassword', (_e, taskId: string, password: string) =>
    downloadService.submitExtractPassword(taskId, password)
  )

  // ==================== Saves ====================
  ipcMain.handle('saves:scan', (_e, gameId: string) => saveService.scanSaveCandidates(gameId))
  ipcMain.handle('saves:list', (_e, gameId: string) => saveService.listBackups(gameId))
  ipcMain.handle('saves:backup', (_e, gameId: string, label?: string) =>
    saveService.createBackup(gameId, label, false)
  )
  ipcMain.handle('saves:restore', (_e, backupId: string) => saveService.restoreBackup(backupId))
  ipcMain.handle('saves:delete', (_e, backupId: string) => saveService.deleteBackup(backupId))

  // ==================== Settings & System ====================
  ipcMain.handle('settings:get', () => {
    const s = db.getSettings(getDefaultSettings())
    return {
      ...s,
      sevenZipPath: s.sevenZipPath || resolveSevenZipBinary().binPath,
      leProcPath: s.leProcPath || detectLeProcPath()
    }
  })
  ipcMain.handle('settings:update', (_e, patch: Partial<AppSettings>) => {
    const updated = db.updateSettings(patch, getDefaultSettings())
    if (patch.theme && applyWindowTheme) {
      applyWindowTheme(patch.theme)
    }
    return updated
  })
  ipcMain.handle('system:setWindowTheme', (_e, mode: ThemeMode) => {
    applyWindowTheme?.(mode)
  })

  ipcMain.handle('system:pickDirectory', async (_e, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || '选择文件夹',
      properties: ['openDirectory', 'createDirectory']
    })
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
  })

  ipcMain.handle(
    'system:pickFile',
    async (_e, title?: string, filters?: Array<{ name: string; extensions: string[] }>) => {
      const res = await dialog.showOpenDialog({
        title: title || '选择文件',
        filters,
        properties: ['openFile']
      })
      return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
    }
  )

  ipcMain.handle('system:openExternal', (_e, url: string) => shell.openExternal(url))
  ipcMain.handle('system:openPath', (_e, targetPath: string) => shell.openPath(targetPath))

  // ==================== Relay Browser ====================
  ipcMain.handle('browser:navigate', (_e, url: string) => relayBrowser?.navigate(url))
  ipcMain.handle('browser:back', () => relayBrowser?.back())
  ipcMain.handle('browser:forward', () => relayBrowser?.forward())
  ipcMain.handle('browser:reload', () => relayBrowser?.reload())
  ipcMain.handle('browser:stop', () => relayBrowser?.stop())
  ipcMain.handle('browser:setBounds', (_e, bounds: BrowserBounds) => relayBrowser?.setBounds(bounds))
  ipcMain.handle('browser:setVisible', (_e, visible: boolean) => relayBrowser?.setVisible(visible))
  ipcMain.handle('browser:setPresetPassword', (_e, password: string) =>
    relayBrowser?.setPresetPassword(password)
  )
  ipcMain.handle('browser:getState', () => relayBrowser?.getState())
}

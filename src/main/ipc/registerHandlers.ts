import path from 'node:path'
import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import type { GalStarDatabase } from '../db/database'
import {
  deriveTitleFromArchivePath,
  type ExtractService,
  NeedPasswordError
} from '../services/extractService'
import type { MetadataService } from '../services/metadataService'
import type { LauncherService } from '../services/launcherService'
import type { SaveService } from '../services/saveService'
import { detectExecutables } from '../utils/exeDetect'
import { scanLocalRootDirectory } from '../utils/galScanner'
import { detectLeProcPath, resolveSevenZipBinary } from '../utils/toolPaths'
import type {
  AppSettings,
  BatchImportItem,
  CreateGameInput,
  Game,
  ImportArchiveResult,
  MetadataCandidate,
  ThemeMode,
  UpdateGameInput
} from '../../shared/types'

export interface ServicesContext {
  db: GalStarDatabase
  extractService: ExtractService
  metadataService: MetadataService
  launcherService: LauncherService
  saveService: SaveService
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
    extractService,
    metadataService,
    launcherService,
    saveService,
    getDefaultSettings,
    applyWindowTheme
  } = ctx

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
    const settings = db.getSettings(getDefaultSettings())
    const exes = detectExecutables(targetDir, title)
    let game = db.createGame({
      title,
      status: 'want',
      installDir: targetDir,
      exePath: exes[0]?.path ?? null,
      autoBackupSave: settings.defaultAutoBackupSave !== false
    })
    if (settings.autoScanSaveOnImport !== false) {
      try {
        const det = saveService.autoDetectSaveDir(game.id)
        if (det.detected) game = db.getGame(game.id) ?? game
      } catch {
        // non-fatal
      }
    }
    broadcast('games:updated')

    void metadataService
      .autoMatchGame(game.id)
      .then((res) => {
        if (res.matched) broadcast('games:updated')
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

      const settings = db.getSettings(getDefaultSettings())
      const defaultAuto = settings.defaultAutoBackupSave !== false
      const autoScanSave = settings.autoScanSaveOnImport !== false
      const imported: Game[] = []
      let skipped = 0

      for (const item of items) {
        const dirKey = path.resolve(item.installDir).toLowerCase()
        const exeKey = item.exePath ? path.resolve(item.exePath).toLowerCase() : null
        if (existingDirs.has(dirKey) || (exeKey && existingExes.has(exeKey))) {
          skipped += 1
          continue
        }
        let created = db.createGame({
          title: item.title.trim() || path.basename(item.installDir),
          status: 'want',
          installDir: item.installDir,
          exePath: item.exePath,
          autoBackupSave: defaultAuto
        })
        if (autoScanSave) {
          try {
            const det = saveService.autoDetectSaveDir(created.id)
            if (det.detected) created = db.getGame(created.id) ?? created
          } catch {
            // non-fatal
          }
        }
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
              // continue batch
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

  ipcMain.handle(
    'games:importArchive',
    async (_e, filePath?: string, title?: string, password?: string): Promise<ImportArchiveResult> => {
      let target = filePath
      if (!target) {
        const res = await dialog.showOpenDialog({
          title: '选择本地游戏压缩包',
          filters: [
            { name: '压缩包文件', extensions: ['zip', '7z', 'rar', '001'] },
            { name: '所有文件', extensions: ['*'] }
          ],
          properties: ['openFile']
        })
        if (res.canceled || res.filePaths.length === 0) {
          return { status: 'cancelled' }
        }
        target = res.filePaths[0]
      }

      const resolvedTitle = title?.trim() || deriveTitleFromArchivePath(target)
      try {
        let game = await extractService.extractAndImportArchive({
          archivePath: target,
          title: resolvedTitle,
          password
        })
        const settings = db.getSettings(getDefaultSettings())
        if (settings.autoScanSaveOnImport !== false) {
          try {
            const det = saveService.autoDetectSaveDir(game.id)
            if (det.detected) game = db.getGame(game.id) ?? game
          } catch {
            // non-fatal
          }
        }
        broadcast('games:updated')

        void metadataService
          .autoMatchGame(game.id)
          .then((res) => {
            if (res.matched) broadcast('games:updated')
            broadcast('metadata:autoMatchDone', {
              gameId: game.id,
              matched: res.matched,
              title: res.game?.title ?? game.title,
              message: res.message
            })
          })
          .catch(() => {})

        return { status: 'imported', game }
      } catch (err) {
        if (err instanceof NeedPasswordError) {
          return {
            status: 'need_password',
            filePath: target,
            title: resolvedTitle,
            message: err.message
          }
        }
        throw err
      }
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
    if (res.matched) broadcast('games:updated')
    return res
  })
  ipcMain.handle('metadata:autoMatchMissing', async () => {
    const res = await metadataService.autoMatchMissing((r) => {
      if (r.matched) broadcast('games:updated')
    })
    broadcast('games:updated')
    return res
  })

  // ==================== Saves ====================
  ipcMain.handle('saves:scan', (_e, gameId: string) => saveService.scanSaveCandidates(gameId))
  ipcMain.handle('saves:autoDetect', (_e, gameId: string) => {
    const res = saveService.autoDetectSaveDir(gameId)
    if (res.detected) broadcast('games:updated')
    return res
  })
  ipcMain.handle('saves:autoScanAll', () => {
    const res = saveService.autoScanAllSaveDirs()
    if (res.matched > 0 || res.enabledAutoBackup > 0) broadcast('games:updated')
    return res
  })
  ipcMain.handle('saves:list', (_e, gameId: string) => saveService.listBackups(gameId))
  ipcMain.handle('saves:listAll', () => saveService.listAllBackups())
  ipcMain.handle('saves:backup', (_e, gameId: string, label?: string) => {
    const backup = saveService.createBackup(gameId, label, false)
    broadcast('games:updated')
    return backup
  })
  ipcMain.handle('saves:backupAll', () => {
    const res = saveService.backupAllProtectedGames()
    if (res.backedUp > 0) broadcast('games:updated')
    return res
  })
  ipcMain.handle('saves:restore', (_e, backupId: string) => {
    saveService.restoreBackup(backupId)
    broadcast('games:updated')
  })
  ipcMain.handle('saves:delete', (_e, backupId: string) => {
    saveService.deleteBackup(backupId)
    broadcast('games:updated')
  })
  ipcMain.handle('saves:export', async (_e, backupId: string) => {
    const backup = db.getSaveBackup(backupId)
    if (!backup) throw new Error('备份记录不存在')
    const game = db.getGame(backup.gameId)
    const safeTitle = (game?.title || 'galstar-save').replace(/[\\/:*?"<>|]/g, '_')
    const res = await dialog.showSaveDialog({
      title: '导出存档快照压缩包',
      defaultPath: `${safeTitle}_${path.basename(backup.archivePath)}`,
      filters: [{ name: 'ZIP 压缩包', extensions: ['zip'] }]
    })
    if (res.canceled || !res.filePath) return null
    return saveService.exportBackupFile(backupId, res.filePath)
  })
  ipcMain.handle('saves:openBackupsFolder', async (_e, gameId?: string) => {
    const root = saveService.resolveBackupsRoot()
    const target = gameId ? path.join(root, gameId) : root
    await shell.openPath(target)
  })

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
}

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import AdmZip from 'adm-zip'
import type { GalStarDatabase } from '../db/database'
import type { AppSettings, SaveBackup, SaveDirCandidate } from '../../shared/types'
import { cleanTitleForSearch } from '../utils/titleClean'

const INSTALL_SAVE_NAMES = new Set([
  'save',
  'savedata',
  'saves',
  'save_data',
  'user',
  'userdata'
])

function normalizeMatchToken(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\s\-_.\[\]()【】（）!！?？:：'"]/g, '')
}

function countFilesQuick(dirPath: string, maxCheck = 200): number {
  let count = 0
  const walk = (d: string, depth: number) => {
    if (depth > 3 || count >= maxCheck) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (count >= maxCheck) break
      if (e.isFile()) count += 1
      else if (e.isDirectory()) walk(path.join(d, e.name), depth + 1)
    }
  }
  walk(dirPath, 0)
  return count
}

function clearDirectoryContents(dirPath: string): void {
  if (!fs.existsSync(dirPath)) return
  for (const entry of fs.readdirSync(dirPath)) {
    fs.rmSync(path.join(dirPath, entry), { recursive: true, force: true })
  }
}

export class SaveService {
  constructor(
    private readonly db: GalStarDatabase,
    private readonly backupsDir: string,
    private readonly getDefaultSettings: () => AppSettings
  ) {
    fs.mkdirSync(this.backupsDir, { recursive: true })
  }

  scanSaveCandidates(gameId: string): SaveDirCandidate[] {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)

    const seen = new Set<string>()
    const candidates: SaveDirCandidate[] = []

    const addCandidate = (dirPath: string, reason: string) => {
      const normalized = path.resolve(dirPath)
      const key = normalized.toLowerCase()
      if (seen.has(key) || !fs.existsSync(normalized)) return
      try {
        if (!fs.statSync(normalized).isDirectory()) return
      } catch {
        return
      }
      seen.add(key)
      candidates.push({
        path: normalized,
        reason,
        fileCount: countFilesQuick(normalized)
      })
    }

    if (game.saveDir) {
      addCandidate(game.saveDir, '当前已配置存档目录')
    }

    // 1. Subdirectories inside installDir
    if (game.installDir && fs.existsSync(game.installDir)) {
      try {
        for (const entry of fs.readdirSync(game.installDir, { withFileTypes: true })) {
          if (entry.isDirectory() && INSTALL_SAVE_NAMES.has(entry.name.toLowerCase())) {
            addCandidate(path.join(game.installDir, entry.name), '游戏安装目录内常见存档文件夹')
          }
        }
      } catch {
        // ignore
      }
    }

    // 2. Windows user profile directories (1-2 levels deep)
    const tokens = [
      game.title,
      cleanTitleForSearch(game.title),
      game.originalTitle ?? '',
      game.developer ?? ''
    ]
      .map(normalizeMatchToken)
      .filter((t) => t.length >= 2)

    if (tokens.length > 0) {
      const home = os.homedir()
      const userRoots: Array<{ dir: string; label: string }> = [
        {
          dir: process.env.APPDATA || path.join(home, 'AppData', 'Roaming'),
          label: 'AppData\\Roaming'
        },
        {
          dir: process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'),
          label: 'AppData\\Local'
        },
        { dir: path.join(home, 'Documents'), label: '我的文档' },
        { dir: path.join(home, 'Saved Games'), label: '保存的游戏' }
      ]

      for (const root of userRoots) {
        if (!fs.existsSync(root.dir)) continue
        let level1: fs.Dirent[]
        try {
          level1 = fs.readdirSync(root.dir, { withFileTypes: true })
        } catch {
          continue
        }
        for (const d1 of level1) {
          if (!d1.isDirectory()) continue
          const p1 = path.join(root.dir, d1.name)
          const t1 = normalizeMatchToken(d1.name)
          const matchedL1 = tokens.some((tok) => t1.includes(tok) || tok.includes(t1))
          if (matchedL1) {
            addCandidate(p1, `匹配 ${root.label} 目录`)
          }

          // Check 2nd level (e.g., AppData/Roaming/<Developer>/<Game>)
          let level2: fs.Dirent[]
          try {
            level2 = fs.readdirSync(p1, { withFileTypes: true })
          } catch {
            continue
          }
          for (const d2 of level2) {
            if (!d2.isDirectory()) continue
            const t2 = normalizeMatchToken(d2.name)
            if (tokens.some((tok) => t2.includes(tok) || tok.includes(t2))) {
              addCandidate(path.join(p1, d2.name), `匹配 ${root.label} 二级目录`)
            }
          }
        }
      }
    }

    return candidates
  }

  listBackups(gameId: string): SaveBackup[] {
    return this.db.listSaveBackups(gameId)
  }

  createBackup(gameId: string, label?: string, isAuto = false): SaveBackup {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)
    if (!game.saveDir || !fs.existsSync(game.saveDir)) {
      throw new Error('请先为该游戏配置有效的存档目录')
    }

    const gameBackupDir = path.join(this.backupsDir, gameId)
    fs.mkdirSync(gameBackupDir, { recursive: true })

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const archivePath = path.join(gameBackupDir, `${stamp}.zip`)

    const zip = new AdmZip()
    zip.addLocalFolder(game.saveDir)
    zip.writeZip(archivePath)

    const sizeBytes = fs.statSync(archivePath).size
    const backup = this.db.createSaveBackupRecord({
      gameId,
      label: label?.trim() || (isAuto ? '退出游戏自动备份' : '手动存档备份'),
      isAuto,
      archivePath,
      sourceSaveDir: game.saveDir,
      sizeBytes
    })

    if (isAuto) {
      this.pruneAutoBackups(gameId)
    }

    return backup
  }

  private pruneAutoBackups(gameId: string): void {
    const settings = this.db.getSettings(this.getDefaultSettings())
    const maxKeep = Math.max(1, settings.maxAutoBackups || 10)
    const autoBackups = this.db.listSaveBackups(gameId).filter((b) => b.isAuto)
    if (autoBackups.length <= maxKeep) return

    for (const stale of autoBackups.slice(maxKeep)) {
      this.deleteBackup(stale.id)
    }
  }

  restoreBackup(backupId: string): void {
    const backup = this.db.getSaveBackup(backupId)
    if (!backup) throw new Error(`备份不存在: ${backupId}`)
    if (!fs.existsSync(backup.archivePath)) {
      throw new Error(`备份文件已丢失: ${backup.archivePath}`)
    }

    const game = this.db.getGame(backup.gameId)
    const targetDir = game?.saveDir || backup.sourceSaveDir
    if (!targetDir) {
      throw new Error('未找到目标存档目录')
    }

    // Create a safety snapshot before overwriting existing save files
    if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
      if (game && game.saveDir !== targetDir) {
        this.db.updateGame(game.id, { saveDir: targetDir })
      }
      this.createBackup(backup.gameId, '还原前自动备份', false)
    }

    fs.mkdirSync(targetDir, { recursive: true })
    clearDirectoryContents(targetDir)

    const zip = new AdmZip(backup.archivePath)
    zip.extractAllTo(targetDir, true)
  }

  deleteBackup(backupId: string): void {
    const backup = this.db.getSaveBackup(backupId)
    if (!backup) return
    if (backup.archivePath && fs.existsSync(backup.archivePath)) {
      try {
        fs.unlinkSync(backup.archivePath)
      } catch {
        // ignore
      }
    }
    this.db.deleteSaveBackupRecord(backupId)
  }
}

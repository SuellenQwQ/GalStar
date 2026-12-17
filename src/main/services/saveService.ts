import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import AdmZip from 'adm-zip'
import type { GalStarDatabase } from '../db/database'
import type {
  AppSettings,
  AutoDetectSaveResult,
  BatchBackupResult,
  BatchSaveScanResult,
  SaveBackup,
  SaveBackupWithGame,
  SaveDirCandidate
} from '../../shared/types'
import { cleanTitleForSearch } from '../utils/titleClean'

const INSTALL_SAVE_NAMES = new Set([
  'save',
  'savedata',
  'saves',
  'save_data',
  'savedate',
  'user',
  'userdata',
  'user_data',
  'sysdata'
])

const SAVE_FILE_EXTENSIONS = new Set([
  '.sav',
  '.dat',
  '.save',
  '.sfs',
  '.rpgsave',
  '.rvdata',
  '.rvdata2',
  '.rxdata',
  '.bin',
  '.json',
  '.ini',
  '.cfg'
])

const SAVE_FILE_KEYWORDS = ['save', 'sav', 'slot', 'system', 'sys', 'global', 'config', 'quick', 'auto']

const SKIP_USER_ROOT_DIRS = new Set([
  'microsoft',
  'windows',
  'temp',
  'tmp',
  'cache',
  'caches',
  'crashdumps',
  'packages',
  'google',
  'mozilla',
  'edge',
  'adobe',
  'nvidia',
  'amd',
  'intel',
  'vscode',
  'code',
  'discord',
  'steam',
  'tencent files',
  'wechat',
  'wechat files',
  'xwechat_files',
  'qq',
  'galstar',
  'squirrel',
  'electron',
  'pip',
  'npm',
  'yarn',
  'scoop',
  'chocolatey',
  'programdata'
])

const DEVELOPER_ALIASES: Record<string, string[]> = {
  yuzusoft: ['yuzusoft', '柚子社', 'ゆずソフト', 'yuzu'],
  key: ['key', 'visualarts', 'visual arts', 'visual_arts'],
  asaproject: ['asaproject', 'asa project', 'asa_project', 'asaproj'],
  typemoon: ['typemoon', 'type-moon', 'type_moon'],
  madosoft: ['madosoft', 'まどそふと', '窗社'],
  palette: ['palette', 'ぱれっと', '调色板'],
  smee: ['smee', 'hooks'],
  hooksoft: ['hooksoft'],
  lumpofsugar: ['lump of sugar', 'lumpofsugar', '方糖社'],
  frontwing: ['frontwing'],
  nitroplus: ['nitroplus', 'nitro+'],
  alicesoft: ['alicesoft', 'alice soft', 'アリスソフト'],
  whirlpool: ['whirlpool'],
  sprite: ['sprite', 'fairys'],
  purplesoftware: ['purple software', 'purplesoftware'],
  toneworks: ['toneworks', "tone work's"],
  akabeisoft2: ['akabeisoft2', 'akabeisoft3', 'あかべぇそふとつぅ'],
  qureate: ['qureate'],
  minori: ['minori'],
  ninetail: ['ninetail', '9-nine']
}

const LOC_SUFFIX_RE = /(?:[_\-\s]+(?:chs|cht|cn|zh|sc|tc|jp|en|steam|汉化|简中|繁中))+$/gi

function normalizeMatchToken(s: string): string {
  return s
    .toLowerCase()
    .replace(LOC_SUFFIX_RE, '')
    .replace(/[\s\-_.\[\]()【】（）!！?？:：'"]/g, '')
}

function expandDeveloperTokens(developer: string | null): string[] {
  if (!developer) return []
  const norm = normalizeMatchToken(developer)
  const out = new Set<string>()
  if (norm.length >= 2) out.add(norm)
  for (const aliases of Object.values(DEVELOPER_ALIASES)) {
    const normalizedAliases = aliases.map(normalizeMatchToken)
    if (normalizedAliases.some((a) => a && (norm.includes(a) || a.includes(norm)))) {
      for (const a of normalizedAliases) {
        if (a.length >= 2) out.add(a)
      }
    }
  }
  return Array.from(out)
}

function inspectDirFiles(
  dirPath: string,
  sinceMs?: number,
  maxCheck = 200,
  maxDepth = 3
): { fileCount: number; saveLikeCount: number; modifiedRecently: boolean } {
  let fileCount = 0
  let saveLikeCount = 0
  let modifiedRecently = false

  const walk = (d: string, depth: number) => {
    if (depth > maxDepth || fileCount >= maxCheck) return
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      if (fileCount >= maxCheck) break
      const full = path.join(d, e.name)
      if (e.isFile()) {
        fileCount += 1
        const lower = e.name.toLowerCase()
        const ext = path.extname(lower)
        const isSaveLike =
          SAVE_FILE_EXTENSIONS.has(ext) ||
          SAVE_FILE_KEYWORDS.some((kw) => lower.includes(kw))
        if (isSaveLike) saveLikeCount += 1

        if (sinceMs !== undefined && ext !== '.exe' && ext !== '.dll' && ext !== '.log') {
          try {
            const st = fs.statSync(full)
            if (st.mtimeMs >= sinceMs && st.size < 25 * 1024 * 1024) {
              modifiedRecently = true
            }
          } catch {
            // ignore
          }
        }
      } else if (e.isDirectory() && !e.name.startsWith('.')) {
        walk(full, depth + 1)
      }
    }
  }

  walk(dirPath, 0)
  return { fileCount, saveLikeCount, modifiedRecently }
}

function clearDirectoryContents(dirPath: string): void {
  if (!fs.existsSync(dirPath)) return
  for (const entry of fs.readdirSync(dirPath)) {
    fs.rmSync(path.join(dirPath, entry), { recursive: true, force: true })
  }
}

export interface SaveRootEntry {
  dir: string
  label: string
}

export interface AutoBackupOutcome {
  created: boolean
  reason: 'created' | 'unchanged' | 'no_save_dir'
  backup: SaveBackup | null
}

export class SaveService {
  constructor(
    private readonly db: GalStarDatabase,
    private readonly defaultBackupsDir: string,
    private readonly getDefaultSettings: () => AppSettings,
    private readonly userRootsOverride?: SaveRootEntry[]
  ) {
    fs.mkdirSync(this.defaultBackupsDir, { recursive: true })
  }

  resolveBackupsRoot(): string {
    const settings = this.db.getSettings(this.getDefaultSettings())
    const custom = settings.saveBackupsDir?.trim()
    const target = custom ? path.resolve(custom) : this.defaultBackupsDir
    fs.mkdirSync(target, { recursive: true })
    return target
  }

  private getUserSaveRoots(): SaveRootEntry[] {
    if (this.userRootsOverride) return this.userRootsOverride
    const home = os.homedir()
    const roaming = process.env.APPDATA || path.join(home, 'AppData', 'Roaming')
    const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    const localLow = path.join(home, 'AppData', 'LocalLow')
    const docs = path.join(home, 'Documents')

    return [
      { dir: roaming, label: 'AppData\\Roaming' },
      { dir: local, label: 'AppData\\Local' },
      { dir: localLow, label: 'AppData\\LocalLow' },
      { dir: docs, label: '我的文档' },
      { dir: path.join(docs, 'My Games'), label: 'My Games' },
      { dir: path.join(home, 'Saved Games'), label: '保存的游戏' },
      { dir: path.join(roaming, 'RenPy'), label: 'RenPy 存档' },
      { dir: path.join(docs, 'RenPy'), label: 'RenPy 文档' }
    ]
  }

  computeDirDigest(dirPath: string): string {
    if (!fs.existsSync(dirPath)) return ''
    const files: Array<{ rel: string; full: string; size: number; mtimeMs: number }> = []
    let totalBytes = 0

    const walk = (d: string) => {
      let entries: fs.Dirent[]
      try {
        entries = fs.readdirSync(d, { withFileTypes: true })
      } catch {
        return
      }
      for (const e of entries) {
        const full = path.join(d, e.name)
        if (e.isDirectory()) {
          walk(full)
        } else if (e.isFile()) {
          try {
            const st = fs.statSync(full)
            totalBytes += st.size
            files.push({
              rel: path.relative(dirPath, full).replace(/\\/g, '/'),
              full,
              size: st.size,
              mtimeMs: Math.round(st.mtimeMs)
            })
          } catch {
            // ignore
          }
        }
      }
    }

    walk(dirPath)
    files.sort((a, b) => a.rel.localeCompare(b.rel))

    const hash = crypto.createHash('sha256')
    const useFastStatOnly = totalBytes > 120 * 1024 * 1024
    for (const f of files) {
      hash.update(`${f.rel}:${f.size}:`)
      if (useFastStatOnly) {
        hash.update(`${f.mtimeMs}\n`)
      } else {
        try {
          hash.update(fs.readFileSync(f.full))
        } catch {
          hash.update(`${f.mtimeMs}`)
        }
        hash.update('\n')
      }
    }
    return hash.digest('hex')
  }

  scanSaveCandidates(gameId: string, opts?: { sinceMs?: number }): SaveDirCandidate[] {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)

    const sinceMs = opts?.sinceMs !== undefined ? opts.sinceMs - 4000 : undefined
    const seen = new Set<string>()
    const candidates: SaveDirCandidate[] = []

    const addCandidate = (dirPath: string, reason: string, baseScore: number) => {
      const normalized = path.resolve(dirPath)
      const key = normalized.toLowerCase()
      if (seen.has(key) || !fs.existsSync(normalized)) return
      try {
        if (!fs.statSync(normalized).isDirectory()) return
      } catch {
        return
      }
      seen.add(key)

      const stats = inspectDirFiles(normalized, sinceMs)
      let score = baseScore
      if (stats.saveLikeCount > 0) score += 25
      else if (stats.fileCount > 0) score += 10
      if (stats.modifiedRecently) score += 70

      candidates.push({
        path: normalized,
        reason,
        fileCount: stats.fileCount,
        score,
        modifiedRecently: stats.modifiedRecently
      })
    }

    if (game.saveDir) {
      addCandidate(game.saveDir, '当前已配置存档目录', 1000)
    }

    // 1. Install directory standard save folders (depth 1 and game/save(s) depth 2)
    if (game.installDir && fs.existsSync(game.installDir)) {
      const checkInstallSubdir = (subDir: string, reason: string, base: number) => {
        if (fs.existsSync(subDir)) {
          addCandidate(subDir, reason, base)
        }
      }
      try {
        for (const entry of fs.readdirSync(game.installDir, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          const lower = entry.name.toLowerCase()
          const subPath = path.join(game.installDir, entry.name)
          if (INSTALL_SAVE_NAMES.has(lower)) {
            checkInstallSubdir(subPath, '游戏安装目录内常见存档文件夹', 60)
          } else if (lower === 'game') {
            for (const nested of ['save', 'saves', 'savedata']) {
              checkInstallSubdir(
                path.join(subPath, nested),
                '游戏子目录内常见存档文件夹',
                60
              )
            }
          }
        }
      } catch {
        // ignore
      }
    }

    // 2. Windows user profile directories (1-2 levels deep)
    const dirBaseTitle = game.installDir ? path.basename(game.installDir) : ''
    const titleTokens = Array.from(
      new Set(
        [game.title, cleanTitleForSearch(game.title), game.originalTitle ?? '', dirBaseTitle]
          .map(normalizeMatchToken)
          .filter((t) => t.length >= 2)
      )
    )
    const devTokens = expandDeveloperTokens(game.developer)

    const userRoots = this.getUserSaveRoots()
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
        const l1Lower = d1.name.toLowerCase()
        if (l1Lower.startsWith('.') || SKIP_USER_ROOT_DIRS.has(l1Lower)) continue

        const p1 = path.join(root.dir, d1.name)
        const t1 = normalizeMatchToken(d1.name)

        const titleMatchL1 =
          t1.length >= 2 && titleTokens.some((tok) => t1.includes(tok) || tok.includes(t1))
        const devMatchL1 =
          t1.length >= 2 && devTokens.some((tok) => t1.includes(tok) || tok.includes(t1))

        if (titleMatchL1) {
          addCandidate(p1, `匹配 ${root.label} 作品目录`, 55)
        } else if (sinceMs !== undefined) {
          // Only inspect direct files at level 1 so a parent vendor folder doesn't mask a game subfolder below it
          const stats = inspectDirFiles(p1, sinceMs, 60, 0)
          if (stats.modifiedRecently && stats.saveLikeCount > 0) {
            addCandidate(p1, `游玩期间新增或修改了存档 (${root.label})`, 40)
          }
        }

        // Level 2 inside developer or vendor folder
        let level2: fs.Dirent[]
        try {
          level2 = fs.readdirSync(p1, { withFileTypes: true })
        } catch {
          continue
        }
        for (const d2 of level2) {
          if (!d2.isDirectory()) continue
          const p2 = path.join(p1, d2.name)
          const t2 = normalizeMatchToken(d2.name)
          const titleMatchL2 =
            t2.length >= 2 && titleTokens.some((tok) => t2.includes(tok) || tok.includes(t2))

          if (titleMatchL2 && devMatchL1) {
            addCandidate(p2, `精准匹配 ${root.label} 开发商与作品目录`, 80)
          } else if (titleMatchL2) {
            addCandidate(p2, `匹配 ${root.label} 二级目录`, 60)
          } else if (sinceMs !== undefined) {
            const stats2 = inspectDirFiles(p2, sinceMs, 60, 2)
            if (stats2.modifiedRecently && stats2.saveLikeCount > 0) {
              addCandidate(p2, `游玩期间活跃写入的存档目录 (${root.label})`, devMatchL1 ? 65 : 40)
            }
          }
        }
      }
    }

    candidates.sort(
      (a, b) =>
        (b.score ?? 0) - (a.score ?? 0) ||
        b.fileCount - a.fileCount ||
        b.path.length - a.path.length
    )
    return candidates
  }

  autoDetectSaveDir(gameId: string, opts?: { sinceMs?: number }): AutoDetectSaveResult {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)

    if (game.saveDir && fs.existsSync(game.saveDir)) {
      return {
        gameId,
        detected: true,
        saveDir: game.saveDir,
        reason: '已配置存档目录',
        candidates: this.scanSaveCandidates(gameId, opts)
      }
    }

    const candidates = this.scanSaveCandidates(gameId, opts)
    const best = candidates[0]
    // Auto-bind confident match: score >= 60 (e.g. installDir save folder with files, or AppData title match)
    if (best && (best.score ?? 0) >= 60) {
      this.db.updateGame(gameId, { saveDir: best.path })
      return {
        gameId,
        detected: true,
        saveDir: best.path,
        reason: best.reason,
        candidates
      }
    }

    return {
      gameId,
      detected: false,
      saveDir: null,
      reason: null,
      candidates
    }
  }

  autoScanAllSaveDirs(): BatchSaveScanResult {
    const settings = this.db.getSettings(this.getDefaultSettings())
    const enableAuto = settings.defaultAutoBackupSave !== false
    const games = this.db.listGames()
    let scanned = 0
    let matched = 0
    let enabledAutoBackup = 0

    for (const game of games) {
      if (game.saveDir && fs.existsSync(game.saveDir)) {
        if (enableAuto && !game.autoBackupSave) {
          this.db.updateGame(game.id, { autoBackupSave: true })
          enabledAutoBackup += 1
        }
        continue
      }
      scanned += 1
      const res = this.autoDetectSaveDir(game.id)
      if (res.detected && res.saveDir) {
        matched += 1
        if (enableAuto && !game.autoBackupSave) {
          this.db.updateGame(game.id, { autoBackupSave: true })
          enabledAutoBackup += 1
        }
      }
    }

    return { scanned, matched, enabledAutoBackup }
  }

  listBackups(gameId: string): SaveBackup[] {
    return this.db.listSaveBackups(gameId)
  }

  listAllBackups(): SaveBackupWithGame[] {
    return this.db.listAllSaveBackups()
  }

  createBackup(gameId: string, label?: string, isAuto = false): SaveBackup {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)
    if (!game.saveDir || !fs.existsSync(game.saveDir)) {
      throw new Error('请先为该游戏配置有效的存档目录')
    }

    const backupsRoot = this.resolveBackupsRoot()
    const gameBackupDir = path.join(backupsRoot, gameId)
    fs.mkdirSync(gameBackupDir, { recursive: true })

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const suffix = crypto.randomBytes(3).toString('hex')
    const archivePath = path.join(gameBackupDir, `${stamp}-${suffix}.zip`)

    const contentHash = this.computeDirDigest(game.saveDir)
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
      sizeBytes,
      contentHash
    })

    if (isAuto) {
      this.pruneAutoBackups(gameId)
    }

    return backup
  }

  createAutoBackupIfChanged(
    gameId: string,
    label?: string,
    opts?: { force?: boolean }
  ): AutoBackupOutcome {
    const game = this.db.getGame(gameId)
    if (!game || !game.saveDir || !fs.existsSync(game.saveDir)) {
      return { created: false, reason: 'no_save_dir', backup: null }
    }

    const settings = this.db.getSettings(this.getDefaultSettings())
    const skipUnchanged = !opts?.force && settings.skipUnchangedSaveBackup !== false

    if (skipUnchanged) {
      const latest = this.db.getLatestSaveBackup(gameId)
      if (latest?.contentHash && fs.existsSync(latest.archivePath)) {
        const currentHash = this.computeDirDigest(game.saveDir)
        if (currentHash === latest.contentHash) {
          return { created: false, reason: 'unchanged', backup: null }
        }
      }
    }

    const backup = this.createBackup(gameId, label || '退出游戏自动备份', true)
    return { created: true, reason: 'created', backup }
  }

  backupAllProtectedGames(): BatchBackupResult {
    const games = this.db.listGames()
    const targets = games.filter((g) => g.saveDir && fs.existsSync(g.saveDir))
    let backedUp = 0
    let skippedUnchanged = 0
    let failed = 0

    for (const game of targets) {
      try {
        const outcome = this.createAutoBackupIfChanged(game.id, '全库一键备份')
        if (outcome.created) backedUp += 1
        else if (outcome.reason === 'unchanged') skippedUnchanged += 1
        else failed += 1
      } catch {
        failed += 1
      }
    }

    return {
      total: targets.length,
      backedUp,
      skippedUnchanged,
      failed
    }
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

    // Validate archive readability and guard against Zip Slip before modifying any live save files
    const zip = new AdmZip(backup.archivePath)
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'galstar-restore-'))
    const resolvedStaging = path.resolve(stagingDir)

    try {
      for (const entry of zip.getEntries()) {
        const normalizedEntry = entry.entryName.replace(/\\/g, '/')
        if (path.isAbsolute(normalizedEntry) || normalizedEntry.startsWith('/')) {
          throw new Error(`备份压缩包包含非法路径: ${entry.entryName}`)
        }
        const resolvedEntry = path.resolve(resolvedStaging, normalizedEntry)
        if (
          resolvedEntry !== resolvedStaging &&
          !resolvedEntry.startsWith(resolvedStaging + path.sep)
        ) {
          throw new Error(`备份压缩包包含非法路径: ${entry.entryName}`)
        }
      }

      zip.extractAllTo(stagingDir, true)

      // Create a safety snapshot before overwriting existing save files
      if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
        if (game && game.saveDir !== targetDir) {
          this.db.updateGame(game.id, { saveDir: targetDir })
        }
        this.createBackup(backup.gameId, '还原前自动备份', false)
      }

      fs.mkdirSync(targetDir, { recursive: true })
      clearDirectoryContents(targetDir)
      fs.cpSync(stagingDir, targetDir, { recursive: true })
    } finally {
      fs.rmSync(stagingDir, { recursive: true, force: true })
    }
  }

  exportBackupFile(backupId: string, destFilePath: string): string {
    const backup = this.db.getSaveBackup(backupId)
    if (!backup) throw new Error(`备份不存在: ${backupId}`)
    if (!fs.existsSync(backup.archivePath)) {
      throw new Error(`备份文件已丢失: ${backup.archivePath}`)
    }
    fs.mkdirSync(path.dirname(destFilePath), { recursive: true })
    fs.copyFileSync(backup.archivePath, destFilePath)
    return destFilePath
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

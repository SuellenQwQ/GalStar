import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import type { GalStarDatabase } from '../db/database'
import type { AppSettings, Game } from '../../shared/types'
import { detectExecutables } from '../utils/exeDetect'
import { resolveSevenZipBinary } from '../utils/toolPaths'
import type { MetadataService } from './metadataService'

export class NeedPasswordError extends Error {
  constructor(message = '压缩包需要解压密码或密码不正确') {
    super(message)
    this.name = 'NeedPasswordError'
  }
}

export function isNonFirstVolume(filePath: string): boolean {
  const lower = path.basename(filePath).toLowerCase()
  const multiNum = lower.match(/\.(?:7z|zip)\.(\d{3,})$/)
  if (multiNum) {
    return Number(multiNum[1]) !== 1
  }
  const partRar = lower.match(/\.part(\d+)\.rar$/)
  if (partRar) {
    return Number(partRar[1]) !== 1
  }
  if (/\.r\d{2,}$/.test(lower)) {
    return true
  }
  return false
}

export function isRarArchive(filePath: string): boolean {
  const lower = filePath.toLowerCase()
  return lower.endsWith('.rar') || /\.r\d{2,}$/.test(lower)
}

export function findVolumeFiles(firstArchivePath: string): string[] {
  const dir = path.dirname(firstArchivePath)
  const base = path.basename(firstArchivePath)
  const lower = base.toLowerCase()
  if (!fs.existsSync(dir)) return [firstArchivePath]

  const entries = fs.readdirSync(dir)

  // .7z.001 / .zip.001
  const multiMatch = lower.match(/^(.+\.(?:7z|zip))\.\d{3,}$/)
  if (multiMatch) {
    const prefix = multiMatch[1]
    return entries
      .filter((name) => {
        const nl = name.toLowerCase()
        return nl.startsWith(prefix + '.') && /\.\d{3,}$/.test(nl)
      })
      .map((name) => path.join(dir, name))
  }

  // .part1.rar
  const partRarMatch = lower.match(/^(.+)\.part\d+\.rar$/)
  if (partRarMatch) {
    const prefix = partRarMatch[1]
    return entries
      .filter((name) => {
        const nl = name.toLowerCase()
        return nl.startsWith(prefix + '.part') && nl.endsWith('.rar')
      })
      .map((name) => path.join(dir, name))
  }

  // .rar + .r00
  if (lower.endsWith('.rar')) {
    const stem = lower.slice(0, -4)
    return entries
      .filter((name) => {
        const nl = name.toLowerCase()
        return nl === lower || (nl.startsWith(stem + '.r') && /\.r\d{2,}$/.test(nl))
      })
      .map((name) => path.join(dir, name))
  }

  return [firstArchivePath]
}

function sanitizeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim() || 'game'
}

export interface ExtractOptions {
  archivePath: string
  destDir: string
  password?: string | null
  commonPasswords?: string[]
  sevenZipPath?: string
}

export interface ExtractResult {
  extractDir: string
  usedPassword: string | null
}

export class ExtractService {
  constructor(
    private readonly db: GalStarDatabase,
    private readonly getDefaultSettings: () => AppSettings,
    private readonly metadataService?: MetadataService
  ) {}

  private run7zExtract(
    binPath: string,
    archivePath: string,
    outDir: string,
    password: string
  ): Promise<{ code: number | null; output: string }> {
    return new Promise((resolve, reject) => {
      fs.mkdirSync(outDir, { recursive: true })
      const args = ['x', archivePath, `-o${outDir}`, '-y', '-bsp1', `-p${password}`]
      const child = spawn(binPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true
      })

      let output = ''
      child.stdout?.on('data', (chunk: Buffer) => {
        output += chunk.toString('utf8')
      })
      child.stderr?.on('data', (chunk: Buffer) => {
        output += chunk.toString('utf8')
      })
      child.on('error', (err) => reject(err))
      child.on('close', (code) => resolve({ code, output }))
    })
  }

  private isWrongPasswordOutput(code: number | null, output: string): boolean {
    if (code !== 2) return false
    return (
      output.includes('Wrong password') ||
      output.includes('Can not open encrypted archive') ||
      output.includes('Data Error in encrypted file')
    )
  }

  async extractArchive(options: ExtractOptions): Promise<ExtractResult> {
    const { archivePath, destDir } = options
    if (!fs.existsSync(archivePath)) {
      throw new Error(`压缩包不存在: ${archivePath}`)
    }
    if (isNonFirstVolume(archivePath)) {
      throw new Error(`该文件属于分卷压缩包的后续分卷，请选择第一卷（如 .001 或 .part1.rar）进行解压`)
    }

    const { binPath, supportsRar } = resolveSevenZipBinary(options.sevenZipPath)
    if (isRarArchive(archivePath) && !supportsRar) {
      throw new Error('需要安装 7-Zip 并在设置中配置 7z.exe 路径以支持 RAR 格式解压')
    }

    const candidates: Array<string | null> = []
    if (options.password && options.password.length > 0) {
      candidates.push(options.password)
    } else {
      // Placeholder password when none is supplied so 7z never blocks on stdin prompt
      candidates.push(null)
    }

    for (const pw of options.commonPasswords ?? []) {
      if (pw && !candidates.includes(pw)) {
        candidates.push(pw)
      }
    }

    // If user explicitly provided a wrong password, also allow trying common passwords & empty placeholder fallback?
    // Keep provided password first, then commonPasswords; if no explicit password was provided, null was first.
    let lastErrorOutput = ''
    for (const candidate of candidates) {
      const passArg = candidate ?? 'galstar_nopass'
      const { code, output } = await this.run7zExtract(binPath, archivePath, destDir, passArg)

      if (code === 0) {
        return { extractDir: destDir, usedPassword: candidate }
      }

      lastErrorOutput = output
      if (this.isWrongPasswordOutput(code, output)) {
        continue
      }

      throw new Error(`解压失败 (退出码 ${code}): ${output.trim().slice(-400)}`)
    }

    throw new NeedPasswordError(
      lastErrorOutput.includes('Wrong password')
        ? '解压密码错误，请输入正确的解压密码'
        : '压缩包已加密，请输入解压密码'
    )
  }

  resolveEffectiveGameDir(extractDir: string): string {
    try {
      const entries = fs.readdirSync(extractDir, { withFileTypes: true })
      const visible = entries.filter((e) => !e.name.startsWith('.') && e.name.toLowerCase() !== '__macosx')
      if (visible.length === 1 && visible[0].isDirectory()) {
        return path.join(extractDir, visible[0].name)
      }
    } catch {
      // ignore
    }
    return extractDir
  }

  async extractAndImportTask(taskId: string, overridePassword?: string): Promise<Game> {
    const task = this.db.getDownloadTask(taskId)
    if (!task) throw new Error(`任务不存在: ${taskId}`)
    if (!task.filePath || !fs.existsSync(task.filePath)) {
      throw new Error('找不到已下载的压缩包文件')
    }

    const settings = this.db.getSettings(this.getDefaultSettings())
    const folderName = sanitizeFolderName(task.title)
    let targetDir = path.join(settings.libraryDir, folderName)
    if (fs.existsSync(targetDir) && fs.readdirSync(targetDir).length > 0) {
      targetDir = path.join(settings.libraryDir, `${folderName}_${task.id.slice(0, 6)}`)
    }

    const passwordToTry = overridePassword !== undefined ? overridePassword : task.extractPassword

    const result = await this.extractArchive({
      archivePath: task.filePath,
      destDir: targetDir,
      password: passwordToTry,
      commonPasswords: settings.commonPasswords,
      sevenZipPath: settings.sevenZipPath
    })

    const effectiveDir = this.resolveEffectiveGameDir(result.extractDir)
    const exes = detectExecutables(effectiveDir, task.title)
    const bestExe = exes[0]?.path ?? null

    let game: Game
    if (task.gameId && this.db.getGame(task.gameId)) {
      game = this.db.updateGame(task.gameId, {
        installDir: effectiveDir,
        exePath: bestExe
      })
    } else {
      game = this.db.createGame({
        title: task.title,
        vndbId: task.vndbId,
        bangumiId: task.bangumiId,
        status: 'want',
        installDir: effectiveDir,
        exePath: bestExe
      })
    }

    if (this.metadataService) {
      try {
        if (task.vndbId || task.bangumiId) {
          const candidate = await this.metadataService.fetchByIds(task.vndbId, task.bangumiId)
          if (candidate) {
            game = await this.metadataService.applyCandidateToGame(game.id, candidate)
          }
        }
        if (!game.coverPath) {
          const matched = await this.metadataService.autoMatchGame(game.id)
          if (matched.game) {
            game = matched.game
          }
        }
      } catch {
        // Non-fatal if metadata API unreachable
      }
    }

    this.db.updateDownloadTask(taskId, {
      status: 'extracted',
      extractDir: effectiveDir,
      extractPassword: result.usedPassword ?? passwordToTry ?? null,
      gameId: game.id,
      errorMessage: null
    })

    if (settings.deleteArchiveAfterExtract) {
      const volumes = findVolumeFiles(task.filePath)
      for (const vol of volumes) {
        try {
          if (fs.existsSync(vol)) fs.unlinkSync(vol)
        } catch {
          // ignore cleanup failure
        }
      }
    }

    return game
  }
}

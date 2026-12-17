import fs from 'node:fs'
import path from 'node:path'
import { EventEmitter } from 'node:events'
import { execFile, spawn } from 'node:child_process'
import type { GalStarDatabase } from '../db/database'
import type { AppSettings, GameStoppedEvent, RunningGameState } from '../../shared/types'
import { detectLeProcPath } from '../utils/toolPaths'
import type { SaveService } from './saveService'

function splitLaunchArgs(raw: string | null): string[] {
  if (!raw || !raw.trim()) return []
  const matches = raw.match(/"[^"]*"|'[^']*'|\S+/g) ?? []
  return matches.map((token) => token.replace(/^["']|["']$/g, ''))
}

interface ActiveSession {
  gameId: string
  startedAt: string
  startedMs: number
  targetPrefix: string
  exactExeLower: string
  seenRunning: boolean
  missCount: number
  timer: NodeJS.Timeout
  polling: boolean
}

export class LauncherService extends EventEmitter {
  private readonly activeSessions = new Map<string, ActiveSession>()

  constructor(
    private readonly db: GalStarDatabase,
    private readonly getDefaultSettings: () => AppSettings,
    private readonly saveService?: SaveService
  ) {
    super()
  }

  dispose(): void {
    for (const gameId of Array.from(this.activeSessions.keys())) {
      this.finishSession(gameId)
    }
  }

  getRunningGames(): RunningGameState[] {
    const now = Date.now()
    return Array.from(this.activeSessions.values()).map((s) => ({
      gameId: s.gameId,
      startedAt: s.startedAt,
      elapsedSec: Math.max(0, Math.floor((now - s.startedMs) / 1000))
    }))
  }

  async launchGame(gameId: string): Promise<RunningGameState> {
    const game = this.db.getGame(gameId)
    if (!game) throw new Error(`游戏不存在: ${gameId}`)
    if (!game.exePath || !fs.existsSync(game.exePath)) {
      throw new Error('游戏启动程序 (.exe) 不存在或未配置，请先在详情页设置启动路径')
    }

    const existing = this.activeSessions.get(gameId)
    if (existing) {
      return {
        gameId: existing.gameId,
        startedAt: existing.startedAt,
        elapsedSec: Math.max(0, Math.floor((Date.now() - existing.startedMs) / 1000))
      }
    }

    const settings = this.db.getSettings(this.getDefaultSettings())

    if (this.saveService) {
      if (!game.saveDir && settings.autoScanSaveOnImport !== false) {
        try {
          this.saveService.autoDetectSaveDir(gameId)
        } catch {
          // non-fatal
        }
      }
    }

    const refreshedGame = this.db.getGame(gameId) ?? game
    let preLaunchBackedUp = false
    if (
      this.saveService &&
      settings.backupBeforeLaunch &&
      refreshedGame.autoBackupSave &&
      refreshedGame.saveDir &&
      fs.existsSync(refreshedGame.saveDir)
    ) {
      try {
        const outcome = this.saveService.createAutoBackupIfChanged(gameId, '启动前自动安全备份')
        preLaunchBackedUp = outcome.created
      } catch {
        // non-fatal
      }
    }

    const extraArgs = splitLaunchArgs(refreshedGame.launchArgs)
    const cwd = refreshedGame.installDir && fs.existsSync(refreshedGame.installDir)
      ? refreshedGame.installDir
      : path.dirname(refreshedGame.exePath!)

    if (game.useLocaleEmulator) {
      const leProc = detectLeProcPath(settings.leProcPath)
      if (!leProc) {
        throw new Error('未找到 Locale Emulator (LEProc.exe)，请先在设置中配置其路径')
      }
      const leArgs = game.leProfile?.trim()
        ? ['-runas', game.leProfile.trim(), game.exePath, ...extraArgs]
        : ['-run', game.exePath, ...extraArgs]

      const child = spawn(leProc, leArgs, {
        cwd,
        detached: true,
        stdio: 'ignore'
      })
      child.on('error', (err) => {
        console.error('[galstar] LE launch error:', err)
      })
      child.unref()
    } else {
      const child = spawn(game.exePath, extraArgs, {
        cwd,
        detached: true,
        stdio: 'ignore'
      })
      child.on('error', (err: NodeJS.ErrnoException) => {
        const msg = err.message || ''
        if (
          err.code === 'EACCES' ||
          err.code === 'EPERM' ||
          msg.includes('740') ||
          /elevation/i.test(msg)
        ) {
          const fallback = spawn('cmd.exe', ['/c', 'start', '""', game.exePath!, ...extraArgs], {
            cwd,
            detached: true,
            stdio: 'ignore',
            windowsHide: true
          })
          fallback.on('error', (fallbackErr) => {
            console.error('[galstar] fallback launch error:', fallbackErr)
          })
          fallback.unref()
        } else {
          console.error('[galstar] launch error:', err)
        }
      })
      child.unref()
    }

    const startedMs = Date.now()
    const startedAt = new Date(startedMs).toISOString()
    const installDir = game.installDir || path.dirname(game.exePath)
    const targetPrefix = path.resolve(installDir).toLowerCase()
    const exactExeLower = path.resolve(game.exePath).toLowerCase()

    const session: ActiveSession = {
      gameId,
      startedAt,
      startedMs,
      targetPrefix,
      exactExeLower,
      seenRunning: false,
      missCount: 0,
      polling: false,
      timer: setInterval(() => {
        void this.pollSession(gameId)
      }, 5000)
    }

    this.activeSessions.set(gameId, session)

    // Update status to playing if it was 'want'
    if (game.status === 'want') {
      this.db.updateGame(gameId, { status: 'playing' })
    }

    const state: RunningGameState = {
      gameId,
      startedAt,
      elapsedSec: 0,
      preLaunchBackedUp
    }
    this.emit('gameStarted', state)
    return state
  }

  private queryWin32Processes(): Promise<Array<{ ProcessId?: number; ExecutablePath?: string | null }>> {
    return new Promise((resolve) => {
      execFile(
        'powershell',
        [
          '-NoProfile',
          '-Command',
          'Get-CimInstance Win32_Process | Select-Object ProcessId,ExecutablePath | ConvertTo-Json -Compress'
        ],
        { windowsHide: true, timeout: 4500, maxBuffer: 4 * 1024 * 1024 },
        (err, stdout) => {
          if (err || !stdout.trim()) {
            resolve([])
            return
          }
          try {
            const parsed = JSON.parse(stdout)
            resolve(Array.isArray(parsed) ? parsed : [parsed])
          } catch {
            resolve([])
          }
        }
      )
    })
  }

  private async pollSession(gameId: string): Promise<void> {
    const session = this.activeSessions.get(gameId)
    if (!session || session.polling) return
    session.polling = true

    try {
      const procs = await this.queryWin32Processes()
      if (!this.activeSessions.has(gameId)) return

      const prefixWithSep = session.targetPrefix.endsWith(path.sep)
        ? session.targetPrefix
        : session.targetPrefix + path.sep

      const isRunning = procs.some((p) => {
        if (!p.ExecutablePath) return false
        const exeLower = path.resolve(p.ExecutablePath).toLowerCase()
        return (
          exeLower === session.exactExeLower ||
          exeLower.startsWith(prefixWithSep)
        )
      })

      if (isRunning) {
        session.seenRunning = true
        session.missCount = 0
      } else if (!session.seenRunning) {
        if (Date.now() - session.startedMs >= 30_000) {
          this.finishSession(gameId)
        }
      } else {
        session.missCount += 1
        if (session.missCount >= 2) {
          this.finishSession(gameId)
        }
      }
    } finally {
      session.polling = false
    }
  }

  private finishSession(gameId: string): void {
    const session = this.activeSessions.get(gameId)
    if (!session) return

    clearInterval(session.timer)
    this.activeSessions.delete(gameId)

    const endedMs = Date.now()
    const endedAt = new Date(endedMs).toISOString()
    const durationSec = Math.max(1, Math.round((endedMs - session.startedMs) / 1000))

    let game = this.db.getGame(gameId)
    let totalPlaytimeSec = durationSec
    let autoBackedUp = false
    let backupSkippedUnchanged = false
    let saveAutoDetected: string | null = null

    if (game) {
      this.db.createPlaySession(gameId, session.startedAt, endedAt, durationSec)
      totalPlaytimeSec = game.playtimeSec + durationSec
      this.db.updateGame(gameId, {
        playtimeSec: totalPlaytimeSec,
        lastPlayedAt: endedAt
      })

      if (game.autoBackupSave && this.saveService) {
        if (!game.saveDir || !fs.existsSync(game.saveDir)) {
          try {
            const det = this.saveService.autoDetectSaveDir(gameId, { sinceMs: session.startedMs })
            if (det.detected && det.saveDir) {
              saveAutoDetected = det.saveDir
              game = this.db.getGame(gameId) ?? game
            }
          } catch {
            // non-fatal
          }
        }

        if (game.saveDir && fs.existsSync(game.saveDir)) {
          try {
            const outcome = this.saveService.createAutoBackupIfChanged(gameId, '退出游戏自动备份')
            autoBackedUp = outcome.created
            backupSkippedUnchanged = outcome.reason === 'unchanged'
          } catch {
            // non-fatal
          }
        }
      }
    }

    const event: GameStoppedEvent = {
      gameId,
      durationSec,
      totalPlaytimeSec,
      autoBackedUp,
      backupSkippedUnchanged,
      saveAutoDetected
    }
    this.emit('gameStopped', event)
  }
}

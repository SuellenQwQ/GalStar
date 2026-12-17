import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  Clock,
  Download,
  FolderOpen,
  Gamepad2,
  Loader2,
  Play,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wand2
} from 'lucide-react'
import type {
  ExeCandidate,
  Game,
  GameStatus,
  PlaySession,
  SaveBackup,
  SaveDirCandidate
} from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { GameCover } from '../components/GameCover'
import { LiquidGlass } from '../components/LiquidGlass'
import { LiquidSwitch } from '../components/LiquidSwitch'
import { MetadataModal } from '../components/MetadataModal'
import {
  GAME_STATUS_LABELS,
  formatBytes,
  formatDateTime,
  formatDuration,
  getMediaUrl
} from '../utils/format'
import { errMsg } from '../utils/errors'

export function GameDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const runningGames = useAppStore((s) => s.runningGames)
  const settings = useAppStore((s) => s.settings)
  const resolvedTheme = useAppStore((s) => s.resolvedTheme)
  const refreshGames = useAppStore((s) => s.refreshGames)
  const showToast = useAppStore((s) => s.showToast)

  const [game, setGame] = useState<Game | null>(null)
  const [sessions, setSessions] = useState<PlaySession[]>([])
  const [backups, setBackups] = useState<SaveBackup[]>([])
  const [saveCandidates, setSaveCandidates] = useState<SaveDirCandidate[]>([])
  const [exeCandidates, setExeCandidates] = useState<ExeCandidate[]>([])
  const [showMetaModal, setShowMetaModal] = useState(false)
  const [autoMatching, setAutoMatching] = useState(false)
  const [scanningSaves, setScanningSaves] = useState(false)
  const [backupLabel, setBackupLabel] = useState('')
  const [elapsedTick, setElapsedTick] = useState(0)

  const [exePath, setExePath] = useState('')
  const [installDir, setInstallDir] = useState('')
  const [launchArgs, setLaunchArgs] = useState('')
  const [useLE, setUseLE] = useState(false)
  const [leProfile, setLeProfile] = useState('')
  const [saveDir, setSaveDir] = useState('')
  const [autoBackup, setAutoBackup] = useState(true)
  const prevGameRef = useRef<Game | null>(null)

  const runningState = runningGames.find((r) => r.gameId === id)

  const syncGameIntoState = useCallback((g: Game, forceForm = false) => {
    const prev = prevGameRef.current
    const shouldResetAll = forceForm || !prev || prev.id !== g.id

    setGame(g)
    if (shouldResetAll) {
      setExePath(g.exePath ?? '')
      setInstallDir(g.installDir ?? '')
      setLaunchArgs(g.launchArgs ?? '')
      setUseLE(g.useLocaleEmulator)
      setLeProfile(g.leProfile ?? '')
      setSaveDir(g.saveDir ?? '')
      setAutoBackup(g.autoBackupSave)
    } else {
      setExePath((cur) => (cur === (prev.exePath ?? '') ? (g.exePath ?? '') : cur))
      setInstallDir((cur) => (cur === (prev.installDir ?? '') ? (g.installDir ?? '') : cur))
      setLaunchArgs((cur) => (cur === (prev.launchArgs ?? '') ? (g.launchArgs ?? '') : cur))
      setUseLE((cur) => (cur === prev.useLocaleEmulator ? g.useLocaleEmulator : cur))
      setLeProfile((cur) => (cur === (prev.leProfile ?? '') ? (g.leProfile ?? '') : cur))
      setSaveDir((cur) => (cur === (prev.saveDir ?? '') ? (g.saveDir ?? '') : cur))
      setAutoBackup((cur) => (cur === prev.autoBackupSave ? g.autoBackupSave : cur))
    }

    prevGameRef.current = g
  }, [])

  const loadAll = useCallback(
    async (forceForm = false) => {
      if (!id) return
      try {
        const g = await window.galstar.getGame(id)
        if (!g) {
          navigate('/')
          return
        }
        syncGameIntoState(g, forceForm)

        const [sess, bks] = await Promise.all([
          window.galstar.listPlaySessions(id),
          window.galstar.listSaveBackups(id)
        ])
        setSessions(sess)
        setBackups(bks)
      } catch (err) {
        showToast(errMsg(err), 'error')
      }
    },
    [id, navigate, showToast, syncGameIntoState]
  )

  useEffect(() => {
    void loadAll(true)
  }, [loadAll])

  const games = useAppStore((s) => s.games)
  useEffect(() => {
    if (!id) return
    const latest = games.find((g) => g.id === id)
    if (latest) {
      void loadAll(false)
    }
  }, [games, id, loadAll])

  useEffect(() => {
    if (!runningState) return
    const updateElapsed = () => {
      const sec = Math.max(
        0,
        Math.floor((Date.now() - new Date(runningState.startedAt).getTime()) / 1000)
      )
      setElapsedTick(sec)
    }
    updateElapsed()
    const timer = setInterval(updateElapsed, 1000)
    return () => clearInterval(timer)
  }, [runningState])

  if (!game) {
    return (
      <div className="flex h-full items-center justify-center pl-[252px] text-[13px] text-[var(--ink-secondary)]">
        加载中...
      </div>
    )
  }

  const coverUrl = getMediaUrl(game.coverPath)
  const backdropUrl = getMediaUrl(game.backdropPath) || coverUrl
  const saveProtected = autoBackup && Boolean(game.saveDir)
  const isDark = resolvedTheme === 'dark'

  const handleAutoMatch = async () => {
    if (autoMatching) return
    setAutoMatching(true)
    try {
      const res = await window.galstar.autoMatchGame(game.id)
      await loadAll()
      await refreshGames()
      showToast(res.message, res.matched ? 'success' : 'info')
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setAutoMatching(false)
    }
  }

  const handleSaveLaunchConfig = async () => {
    try {
      const updated = await window.galstar.updateGame(game.id, {
        exePath: exePath.trim() || null,
        installDir: installDir.trim() || null,
        launchArgs: launchArgs.trim() || null,
        useLocaleEmulator: useLE,
        leProfile: leProfile.trim() || null,
        saveDir: saveDir.trim() || null,
        autoBackupSave: autoBackup
      })
      syncGameIntoState(updated, true)
      await refreshGames()
      showToast('配置已保存', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleStatusChange = async (status: GameStatus) => {
    try {
      const updated = await window.galstar.updateGame(game.id, { status })
      syncGameIntoState(updated)
      await refreshGames()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleRatingChange = async (val: string) => {
    const rating = val === '' ? null : Math.min(10, Math.max(0, Number(val)))
    try {
      const updated = await window.galstar.updateGame(game.id, { rating })
      syncGameIntoState(updated)
      await refreshGames()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleLaunch = async () => {
    try {
      await window.galstar.launchGame(game.id)
      showToast(`已启动 ${game.title}`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleDetectExes = async () => {
    const dir = installDir.trim()
    if (!dir) {
      showToast('请先设置游戏安装目录', 'error')
      return
    }
    try {
      const list = await window.galstar.detectExes(dir, game.title)
      setExeCandidates(list)
      if (list.length === 0) {
        showToast('未在该目录下检测到可执行文件', 'info')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleScanSaves = async () => {
    if (scanningSaves) return
    setScanningSaves(true)
    try {
      const det = await window.galstar.autoDetectSaveDir(game.id)
      setSaveCandidates(det.candidates)
      if (det.detected && det.saveDir) {
        setSaveDir(det.saveDir)
        await loadAll()
        await refreshGames()
        showToast(`已自动识别并关联存档目录：${det.saveDir}`, 'success')
      } else if (det.candidates.length === 0) {
        showToast('暂未发现已有存档目录，开启自动备份后游玩退出会自动追踪', 'info')
      } else {
        showToast(`发现 ${det.candidates.length} 个候选目录，请在下方点击应用`, 'info')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setScanningSaves(false)
    }
  }

  const handleApplySaveCandidate = async (candidatePath: string) => {
    setSaveDir(candidatePath)
    setAutoBackup(true)
    try {
      const updated = await window.galstar.updateGame(game.id, {
        saveDir: candidatePath,
        autoBackupSave: true
      })
      syncGameIntoState(updated)
      await refreshGames()
      showToast('已关联存档目录并启用退出自动备份', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleCreateBackup = async () => {
    try {
      if (saveDir.trim() !== (game.saveDir ?? '')) {
        await window.galstar.updateGame(game.id, { saveDir: saveDir.trim() || null })
      }
      await window.galstar.createSaveBackup(game.id, backupLabel.trim() || undefined)
      setBackupLabel('')
      await loadAll()
      showToast('存档快照备份成功', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleRestoreBackup = async (backup: SaveBackup) => {
    const ok = window.confirm(
      `确定还原备份“${backup.label}”吗？\n系统会在覆盖前自动保留当前存档快照以防误操作。`
    )
    if (!ok) return
    try {
      await window.galstar.restoreSaveBackup(backup.id)
      await loadAll()
      showToast('存档已还原（已自动保留还原前快照）', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleExportBackup = async (backup: SaveBackup) => {
    try {
      const dest = await window.galstar.exportSaveBackup(backup.id)
      if (dest) {
        showToast(`已导出快照至: ${dest}`, 'success')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleDeleteBackup = async (backupId: string) => {
    try {
      await window.galstar.deleteSaveBackup(backupId)
      await loadAll()
      showToast('已删除该备份', 'info')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleDeleteGame = async () => {
    const ok = window.confirm(`确定将“${game.title}”从游戏库中移除吗？（不会删除本地游戏文件）`)
    if (!ok) return
    try {
      await window.galstar.deleteGame(game.id)
      await refreshGames()
      navigate('/')
      showToast('已从游戏库移除', 'info')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Floating Apple Liquid Glass Back & Actions Bar */}
      <div className="pointer-events-none fixed left-[252px] right-[148px] top-3 z-30 flex items-center justify-between gap-3">
        <div className="pointer-events-auto">
          <LiquidGlass variant="pill" radius={999} interactive>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-[var(--ink)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>游戏库</span>
            </button>
          </LiquidGlass>
        </div>

        <div className="pointer-events-auto">
          <LiquidGlass variant="bar" radius={999}>
            <div className="flex items-center gap-1 px-2 py-1.5">
              <button
                type="button"
                onClick={() => void handleAutoMatch()}
                disabled={autoMatching}
                className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-[var(--ink)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50"
              >
                {autoMatching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                )}
                <span>{autoMatching ? '识别中' : '同步封面'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowMetaModal(true)}
                className="flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>手动刮削</span>
              </button>

              <div className="h-4 w-px bg-[var(--separator)]" />

              <button
                type="button"
                onClick={() => void handleDeleteGame()}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                title="移出游戏库"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </LiquidGlass>
        </div>
      </div>

      {/* Full-Bleed Scrollable Page: Hero Artwork flows underneath the Floating Sidebar & Top Bar! */}
      <div className="h-full overflow-y-auto pb-14">
        {/* Full-Bleed Apple TV+ Hero */}
        <div className="relative w-full overflow-hidden">
          {backdropUrl && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
            >
              <div
                className="h-full w-full scale-105 bg-cover bg-center opacity-50 blur-xl saturate-150 dark:opacity-45"
                style={{ backgroundImage: `url("${backdropUrl}")` }}
              />
              <div
                className="absolute inset-0"
                style={{
                  background: isDark
                    ? 'linear-gradient(to bottom, rgba(11,11,14,0.32) 0%, rgba(11,11,14,0.72) 65%, var(--canvas) 100%)'
                    : 'linear-gradient(to bottom, rgba(242,243,247,0.42) 0%, rgba(242,243,247,0.82) 68%, var(--canvas) 100%)'
                }}
              />
            </div>
          )}

          <div className="relative pl-[252px] pr-7 pt-[82px] pb-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-end">
              <div className="poster-frame h-64 w-48 shrink-0">
                <GameCover
                  game={game}
                  nsfwBlur={settings?.nsfwBlur ?? true}
                  className="h-full w-full"
                />
              </div>

              <div className="min-w-0 flex-1">
                <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-[var(--ink)]">
                  {game.title}
                </h1>
                {game.originalTitle && game.originalTitle !== game.title && (
                  <p className="mt-1 text-[14px] text-[var(--ink-secondary)]">
                    {game.originalTitle}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[var(--ink-secondary)]">
                  {game.developer && <span>{game.developer}</span>}
                  {game.releaseDate && <span className="tabular-nums">{game.releaseDate}</span>}
                  <span className="flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5 opacity-75" />
                    总时长 {formatDuration(game.playtimeSec)}
                  </span>
                  {game.vndbId && <span>VNDB {game.vndbId}</span>}
                  {game.bangumiId && <span>Bangumi #{game.bangumiId}</span>}
                </div>

                {game.tags.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {game.tags.slice(0, 10).map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-[var(--surface-strong)] px-2.5 py-0.5 text-[11px] text-[var(--ink-secondary)] ring-1 ring-inset ring-[var(--separator)]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Primary Hero Controls */}
                <div className="mt-6 flex flex-wrap items-center gap-2.5">
                  {runningState ? (
                    <div className="flex items-center gap-2 rounded-full bg-[var(--guard-soft)] px-5 py-2.5 text-[13px] font-semibold text-[var(--guard)] ring-1 ring-[var(--guard)]/30">
                      <Gamepad2 className="h-4 w-4 animate-pulse" />
                      <span className="tabular-nums">
                        运行中 · 已玩 {formatDuration(elapsedTick)}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleLaunch()}
                      className="apple-btn-primary flex items-center gap-2 rounded-full px-6 py-2.5 text-[13px]"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>开始游戏</span>
                    </button>
                  )}

                  {game.installDir && (
                    <button
                      type="button"
                      onClick={() => void window.galstar.openGameFolder(game.id)}
                      className="apple-btn-subtle flex items-center gap-1.5 rounded-full px-4 py-2.5 text-[12px] font-medium"
                    >
                      <FolderOpen className="h-4 w-4 text-[var(--ink-secondary)]" />
                      <span>打开目录</span>
                    </button>
                  )}

                  <select
                    value={game.status}
                    onChange={(e) => void handleStatusChange(e.target.value as GameStatus)}
                    className="apple-input rounded-full px-3.5 py-2 text-[12px]"
                  >
                    {(['want', 'playing', 'completed', 'on_hold'] as const).map((s) => (
                      <option key={s} value={s}>
                        {GAME_STATUS_LABELS[s]}
                      </option>
                    ))}
                  </select>

                  <div className="apple-input flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px]">
                    <span className="text-[var(--warning)]">★</span>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.5"
                      value={game.rating ?? ''}
                      onChange={(e) => void handleRatingChange(e.target.value)}
                      placeholder="评分"
                      className="w-10 bg-transparent text-[var(--ink)] outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Clean Apple Inset Grouped Sections Below Hero */}
        <div className="grid gap-6 pl-[252px] pr-7 pt-2 lg:grid-cols-2">
          {/* Auto Save Backup Guard */}
          <section className="apple-card space-y-4 rounded-[20px] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Archive className="h-4 w-4 text-[var(--guard)]" />
                <h2 className="text-[15px] font-semibold text-[var(--ink)]">自动存档守护</h2>
                {saveProtected ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--guard-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--guard)]">
                    <ShieldCheck className="h-3 w-3" />
                    守护中
                  </span>
                ) : autoBackup ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2.5 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                    <ShieldAlert className="h-3 w-3" />
                    待定位目录
                  </span>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleScanSaves()}
                  disabled={scanningSaves}
                  className="apple-btn-subtle flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-medium text-[var(--accent)] disabled:opacity-50"
                >
                  {scanningSaves ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Wand2 className="h-3 w-3" />
                  )}
                  <span>{scanningSaves ? '识别中' : '智能识别'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void window.galstar.openBackupsFolder(game.id)}
                  className="apple-btn-subtle rounded-full p-1.5 text-[var(--ink-secondary)]"
                  title="打开该游戏快照文件夹"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-medium text-[var(--ink-secondary)]">
                当前存档目录
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={saveDir}
                  onChange={(e) => setSaveDir(e.target.value)}
                  placeholder="尚未配置（开启守护后游玩退出也会自动追踪）"
                  className="apple-input min-w-0 flex-1 rounded-[12px] px-3 py-1.5 text-[12px]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await window.galstar.pickDirectory('选择存档目录')
                    if (p) await handleApplySaveCandidate(p)
                  }}
                  className="apple-btn-subtle rounded-[12px] px-3.5 py-1.5 text-[12px]"
                >
                  选择
                </button>
              </div>
            </div>

            {saveCandidates.length > 0 && (
              <div className="space-y-1.5 rounded-[14px] bg-[var(--canvas)]/60 p-2.5 ring-1 ring-[var(--separator)]">
                <div className="px-1 text-[11px] text-[var(--ink-secondary)]">
                  候选存档目录（点击应用）：
                </div>
                {saveCandidates.map((cand) => (
                  <button
                    type="button"
                    key={cand.path}
                    onClick={() => void handleApplySaveCandidate(cand.path)}
                    className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-left text-[12px] transition hover:bg-[var(--accent-soft)]"
                  >
                    <span className="truncate text-[var(--ink)]">{cand.path}</span>
                    <span className="ml-2 shrink-0 text-[10px] text-[var(--ink-secondary)]">
                      {cand.reason} · {cand.fileCount} 文件
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between rounded-[14px] bg-[var(--canvas)]/55 px-3.5 py-2.5 ring-1 ring-[var(--separator)]">
              <div>
                <div className="text-[13px] font-medium text-[var(--ink)]">
                  退出游戏后自动增量备份
                </div>
                <div className="text-[11px] text-[var(--ink-secondary)]">
                  存档文件变化时自动打包保存历史快照
                </div>
              </div>
              <LiquidSwitch
                checked={autoBackup}
                onChange={async (next) => {
                  setAutoBackup(next)
                  const updated = await window.galstar.updateGame(game.id, { autoBackupSave: next })
                  syncGameIntoState(updated)
                  await refreshGames()
                }}
              />
            </div>

            <div className="flex gap-2">
              <input
                value={backupLabel}
                onChange={(e) => setBackupLabel(e.target.value)}
                placeholder="快照备注（可选，例如：共通线结局前）"
                className="apple-input min-w-0 flex-1 rounded-[12px] px-3 py-1.5 text-[12px]"
              />
              <button
                type="button"
                onClick={() => void handleCreateBackup()}
                className="apple-btn-guard rounded-[12px] px-4 py-1.5 text-[12px]"
              >
                立即备份
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto">
              {backups.length === 0 ? (
                <div className="py-5 text-center text-[12px] text-[var(--ink-tertiary)]">
                  暂无存档快照，点击「立即备份」或游玩退出后自动生成
                </div>
              ) : (
                <div className="apple-row-divider rounded-[14px] ring-1 ring-[var(--separator)]">
                  {backups.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between px-3 py-2.5 text-[12px]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                          <span className="truncate">{b.label}</span>
                          {b.isAuto && (
                            <span className="rounded-full bg-[var(--guard-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--guard)]">
                              自动
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--ink-tertiary)] tabular-nums">
                          {formatDateTime(b.createdAt)} · {formatBytes(b.sizeBytes)}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleRestoreBackup(b)}
                          className="apple-btn-subtle flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-[var(--warning)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>还原</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportBackup(b)}
                          className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                          title="导出 ZIP"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteBackup(b.id)}
                          className="rounded-full p-1.5 text-[var(--ink-tertiary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Launch Config */}
          <section className="apple-card space-y-4 rounded-[20px] p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[var(--ink)]">启动与转区配置</h2>
              <button
                type="button"
                onClick={() => void handleSaveLaunchConfig()}
                className="apple-btn-primary flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>保存配置</span>
              </button>
            </div>

            <div>
              <label className="text-[11px] font-medium text-[var(--ink-secondary)]">
                游戏安装目录
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={installDir}
                  onChange={(e) => setInstallDir(e.target.value)}
                  placeholder="C:\Games\..."
                  className="apple-input min-w-0 flex-1 rounded-[12px] px-3 py-1.5 text-[12px]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await window.galstar.pickDirectory('选择游戏目录')
                    if (p) setInstallDir(p)
                  }}
                  className="apple-btn-subtle rounded-[12px] px-3.5 py-1.5 text-[12px]"
                >
                  浏览
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-medium text-[var(--ink-secondary)]">
                  主程序路径 (.exe)
                </label>
                <button
                  type="button"
                  onClick={() => void handleDetectExes()}
                  className="flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
                >
                  <Wand2 className="h-3 w-3" />
                  <span>自动探测</span>
                </button>
              </div>
              <div className="mt-1.5 flex gap-2">
                <input
                  value={exePath}
                  onChange={(e) => setExePath(e.target.value)}
                  placeholder="C:\Games\...\game.exe"
                  className="apple-input min-w-0 flex-1 rounded-[12px] px-3 py-1.5 text-[12px]"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await window.galstar.pickFile('选择游戏主程序', [
                      { name: '可执行文件', extensions: ['exe'] }
                    ])
                    if (p) setExePath(p)
                  }}
                  className="apple-btn-subtle rounded-[12px] px-3.5 py-1.5 text-[12px]"
                >
                  浏览
                </button>
              </div>

              {exeCandidates.length > 0 && (
                <select
                  value={exePath}
                  onChange={(e) => setExePath(e.target.value)}
                  className="apple-input mt-2 w-full rounded-[12px] px-3 py-1.5 text-[12px]"
                >
                  <option value="">-- 选择探测到的可执行文件 --</option>
                  {exeCandidates.map((c) => (
                    <option key={c.path} value={c.path}>
                      {c.relativePath} ({formatBytes(c.sizeBytes)})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div>
              <label className="text-[11px] font-medium text-[var(--ink-secondary)]">启动参数</label>
              <input
                value={launchArgs}
                onChange={(e) => setLaunchArgs(e.target.value)}
                placeholder="例如: -windowed"
                className="apple-input mt-1.5 w-full rounded-[12px] px-3 py-1.5 text-[12px]"
              />
            </div>

            <div className="space-y-2.5 rounded-[14px] bg-[var(--canvas)]/55 p-3.5 ring-1 ring-[var(--separator)]">
              <div className="flex items-center justify-between text-[13px] font-medium text-[var(--ink)]">
                <span>Locale Emulator 日区转区启动</span>
                <LiquidSwitch accent="blue" checked={useLE} onChange={setUseLE} />
              </div>
              {useLE && (
                <input
                  value={leProfile}
                  onChange={(e) => setLeProfile(e.target.value)}
                  placeholder="可选 LE Profile GUID（留空则使用默认 -run）"
                  className="apple-input w-full rounded-[10px] px-3 py-1.5 text-[12px]"
                />
              )}
            </div>
          </section>

          {/* Description */}
          <section className="apple-card rounded-[20px] p-5">
            <h2 className="mb-2.5 text-[15px] font-semibold text-[var(--ink)]">作品简介</h2>
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--ink-secondary)]">
              {game.description || '暂无简介，点击右上角「同步封面」或「手动刮削」获取作品资料。'}
            </p>
          </section>

          {/* Play Sessions */}
          <section className="apple-card rounded-[20px] p-5">
            <h2 className="mb-2.5 text-[15px] font-semibold text-[var(--ink)]">近期游玩记录</h2>
            {sessions.length === 0 ? (
              <p className="text-[12px] text-[var(--ink-tertiary)]">暂无游玩记录</p>
            ) : (
              <div className="apple-row-divider max-h-48 overflow-y-auto rounded-[12px] ring-1 ring-[var(--separator)]">
                {sessions.slice(0, 20).map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between px-3.5 py-2 text-[12px] tabular-nums"
                  >
                    <span className="text-[var(--ink-secondary)]">
                      {formatDateTime(s.startedAt)}
                    </span>
                    <span className="font-medium text-[var(--ink)]">
                      {formatDuration(s.durationSec)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {showMetaModal && (
        <MetadataModal
          gameId={game.id}
          initialQuery={game.title}
          onClose={() => setShowMetaModal(false)}
          onApplied={() => void loadAll()}
        />
      )}
    </div>
  )
}

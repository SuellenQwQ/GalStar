import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Archive,
  ArrowLeft,
  Clock,
  FolderOpen,
  Gamepad2,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Search,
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
  const refreshGames = useAppStore((s) => s.refreshGames)
  const showToast = useAppStore((s) => s.showToast)

  const [game, setGame] = useState<Game | null>(null)
  const [sessions, setSessions] = useState<PlaySession[]>([])
  const [backups, setBackups] = useState<SaveBackup[]>([])
  const [saveCandidates, setSaveCandidates] = useState<SaveDirCandidate[]>([])
  const [exeCandidates, setExeCandidates] = useState<ExeCandidate[]>([])
  const [showMetaModal, setShowMetaModal] = useState(false)
  const [autoMatching, setAutoMatching] = useState(false)
  const [backupLabel, setBackupLabel] = useState('')
  const [elapsedTick, setElapsedTick] = useState(0)

  // Editable fields
  const [exePath, setExePath] = useState('')
  const [installDir, setInstallDir] = useState('')
  const [launchArgs, setLaunchArgs] = useState('')
  const [useLE, setUseLE] = useState(false)
  const [leProfile, setLeProfile] = useState('')
  const [saveDir, setSaveDir] = useState('')
  const [autoBackup, setAutoBackup] = useState(false)

  const runningState = runningGames.find((r) => r.gameId === id)

  const loadAll = useCallback(async () => {
    if (!id) return
    try {
      const g = await window.galstar.getGame(id)
      if (!g) {
        navigate('/')
        return
      }
      setGame(g)
      setExePath(g.exePath ?? '')
      setInstallDir(g.installDir ?? '')
      setLaunchArgs(g.launchArgs ?? '')
      setUseLE(g.useLocaleEmulator)
      setLeProfile(g.leProfile ?? '')
      setSaveDir(g.saveDir ?? '')
      setAutoBackup(g.autoBackupSave)

      const [sess, bks] = await Promise.all([
        window.galstar.listPlaySessions(id),
        window.galstar.listSaveBackups(id)
      ])
      setSessions(sess)
      setBackups(bks)
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }, [id, navigate, showToast])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // Refresh when global games update (e.g. game stopped)
  const games = useAppStore((s) => s.games)
  useEffect(() => {
    if (!id) return
    const latest = games.find((g) => g.id === id)
    if (latest) {
      void loadAll()
    }
  }, [games, id, loadAll])

  useEffect(() => {
    if (!runningState) return
    const updateElapsed = () => {
      const sec = Math.max(0, Math.floor((Date.now() - new Date(runningState.startedAt).getTime()) / 1000))
      setElapsedTick(sec)
    }
    updateElapsed()
    const timer = setInterval(updateElapsed, 1000)
    return () => clearInterval(timer)
  }, [runningState])

  if (!game) {
    return <div className="p-8 text-sm text-slate-400">加载中...</div>
  }

  const coverUrl = getMediaUrl(game.coverPath)
  const backdropUrl = getMediaUrl(game.backdropPath) || coverUrl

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
      setGame(updated)
      await refreshGames()
      showToast('配置已保存', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleStatusChange = async (status: GameStatus) => {
    try {
      const updated = await window.galstar.updateGame(game.id, { status })
      setGame(updated)
      await refreshGames()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleRatingChange = async (val: string) => {
    const rating = val === '' ? null : Math.min(10, Math.max(0, Number(val)))
    try {
      const updated = await window.galstar.updateGame(game.id, { rating })
      setGame(updated)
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
    try {
      const list = await window.galstar.scanSaveCandidates(game.id)
      setSaveCandidates(list)
      if (list.length === 0) {
        showToast('未自动发现存档目录，请手动选择', 'info')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleApplySaveCandidate = async (candidatePath: string) => {
    setSaveDir(candidatePath)
    try {
      const updated = await window.galstar.updateGame(game.id, { saveDir: candidatePath })
      setGame(updated)
      showToast('已应用存档目录', 'success')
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
      `确定还原备份“${backup.label}”吗？\n系统会在覆盖前自动将当前存档备份一份以防误操作。`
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
    <div className="h-full overflow-y-auto pb-12">
      {/* Hero Banner */}
      <div className="relative border-b border-white/10">
        {backdropUrl && (
          <div
            className={`pointer-events-none absolute inset-0 bg-cover bg-center ${
              game.backdropPath ? 'opacity-30 blur-sm' : 'opacity-20 blur-2xl'
            }`}
            style={{ backgroundImage: `url("${backdropUrl}")` }}
          />
        )}
        <div className="relative bg-gradient-to-b from-white/35 to-[#f4f6fb] px-6 py-5 dark:from-slate-950/40 dark:to-[#0b0e17]">
          <div className="app-drag mb-4 flex items-center pr-36">
            <button
              onClick={() => navigate('/')}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>返回游戏库</span>
            </button>
          </div>

          <div className="flex flex-col gap-6 md:flex-row">
            <GameCover
              game={game}
              nsfwBlur={settings?.nsfwBlur ?? true}
              className="h-64 w-48 shrink-0 rounded-2xl shadow-2xl ring-1 ring-white/10"
            />

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold text-white">{game.title}</h1>
                  {game.originalTitle && game.originalTitle !== game.title && (
                    <p className="mt-0.5 text-sm text-slate-400">{game.originalTitle}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => void handleAutoMatch()}
                    disabled={autoMatching}
                    className="flex items-center gap-1.5 rounded-xl bg-indigo-600/80 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
                    title="联网自动识别该游戏并同步封面与背景图"
                  >
                    {autoMatching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    <span>{autoMatching ? '识别中...' : '自动识别同步图片'}</span>
                  </button>
                  <button
                    onClick={() => setShowMetaModal(true)}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-indigo-300 hover:bg-white/15"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>手动刮削</span>
                  </button>
                  <button
                    onClick={() => void handleDeleteGame()}
                    className="rounded-xl bg-rose-500/15 p-2 text-rose-300 hover:bg-rose-500/25"
                    title="移除游戏条目"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-300">
                {game.developer && <span>开发商: {game.developer}</span>}
                {game.releaseDate && <span>发售日: {game.releaseDate}</span>}
                {game.vndbId && <span>VNDB: {game.vndbId}</span>}
                {game.bangumiId && <span>Bangumi: #{game.bangumiId}</span>}
              </div>

              {game.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {game.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] text-slate-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {runningState ? (
                  <div className="flex items-center gap-2 rounded-xl bg-emerald-500/20 px-5 py-2.5 text-sm font-semibold text-emerald-300 ring-1 ring-emerald-500/40">
                    <Gamepad2 className="h-4 w-4 animate-pulse" />
                    <span>运行中 · 已运行 {formatDuration(elapsedTick)}</span>
                  </div>
                ) : (
                  <button
                    onClick={() => void handleLaunch()}
                    className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 hover:from-indigo-500 hover:to-violet-500"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>开始游戏</span>
                  </button>
                )}

                {game.installDir && (
                  <button
                    onClick={() => void window.galstar.openGameFolder(game.id)}
                    className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/15"
                  >
                    <FolderOpen className="h-4 w-4" />
                    <span>打开目录</span>
                  </button>
                )}

                <select
                  value={game.status}
                  onChange={(e) => void handleStatusChange(e.target.value as GameStatus)}
                  className="rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-xs text-slate-200 outline-none"
                >
                  {(['want', 'playing', 'completed', 'on_hold'] as const).map((s) => (
                    <option key={s} value={s}>
                      状态: {GAME_STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900/90 px-3 py-1.5 text-xs">
                  <span className="text-amber-300">★ 评分</span>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    step="0.5"
                    value={game.rating ?? ''}
                    onChange={(e) => void handleRatingChange(e.target.value)}
                    placeholder="--"
                    className="w-12 bg-transparent text-white outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <Clock className="h-3.5 w-3.5" />
                  <span>总时长: {formatDuration(game.playtimeSec)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid gap-6 px-6 pt-6 lg:grid-cols-2">
        {/* Launch Config */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">启动与转区配置</h2>
            <button
              onClick={() => void handleSaveLaunchConfig()}
              className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Save className="h-3.5 w-3.5" />
              <span>保存配置</span>
            </button>
          </div>

          <div>
            <label className="text-xs text-slate-400">游戏安装目录</label>
            <div className="mt-1 flex gap-2">
              <input
                value={installDir}
                onChange={(e) => setInstallDir(e.target.value)}
                placeholder="C:\Games\..."
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickDirectory('选择游戏目录')
                  if (p) setInstallDir(p)
                }}
                className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/15"
              >
                浏览
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label className="text-xs text-slate-400">主程序路径 (.exe)</label>
              <button
                onClick={() => void handleDetectExes()}
                className="flex items-center gap-1 text-[11px] text-indigo-300 hover:text-indigo-200"
              >
                <Wand2 className="h-3 w-3" />
                <span>自动探测可执行文件</span>
              </button>
            </div>
            <div className="mt-1 flex gap-2">
              <input
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                placeholder="C:\Games\...\game.exe"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickFile('选择游戏主程序', [
                    { name: '可执行文件', extensions: ['exe'] }
                  ])
                  if (p) setExePath(p)
                }}
                className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/15"
              >
                浏览
              </button>
            </div>

            {exeCandidates.length > 0 && (
              <select
                value={exePath}
                onChange={(e) => setExePath(e.target.value)}
                className="mt-2 w-full rounded-xl border border-indigo-500/30 bg-slate-900 px-3 py-1.5 text-xs text-indigo-200 outline-none"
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
            <label className="text-xs text-slate-400">启动参数</label>
            <input
              value={launchArgs}
              onChange={(e) => setLaunchArgs(e.target.value)}
              placeholder="例如: -windowed"
              className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white outline-none"
            />
          </div>

          <div className="rounded-xl bg-slate-900/50 p-3 space-y-2">
            <label className="flex cursor-pointer items-center justify-between text-xs text-slate-200">
              <span>通过 Locale Emulator (日区转区) 启动</span>
              <input
                type="checkbox"
                checked={useLE}
                onChange={(e) => setUseLE(e.target.checked)}
                className="h-4 w-4 accent-indigo-500"
              />
            </label>
            {useLE && (
              <input
                value={leProfile}
                onChange={(e) => setLeProfile(e.target.value)}
                placeholder="可选 LE Profile GUID（留空则使用默认 -run）"
                className="w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-1.5 text-xs text-white outline-none"
              />
            )}
          </div>
        </section>

        {/* Save Management Panel */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-white">
              <Archive className="h-4 w-4 text-indigo-400" />
              <span>存档扫描与快照备份</span>
            </h2>
            <button
              onClick={() => void handleScanSaves()}
              className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-indigo-300 hover:bg-white/15"
            >
              <Search className="h-3.5 w-3.5" />
              <span>自动扫描目录</span>
            </button>
          </div>

          <div>
            <label className="text-xs text-slate-400">当前存档目录</label>
            <div className="mt-1 flex gap-2">
              <input
                value={saveDir}
                onChange={(e) => setSaveDir(e.target.value)}
                placeholder="尚未配置存档目录"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickDirectory('选择存档目录')
                  if (p) {
                    await handleApplySaveCandidate(p)
                  }
                }}
                className="rounded-xl bg-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/15"
              >
                选择
              </button>
            </div>
          </div>

          {saveCandidates.length > 0 && (
            <div className="space-y-1.5 rounded-xl bg-slate-900/60 p-2.5">
              <div className="text-[11px] text-slate-400">探测到以下候选存档路径（点击应用）：</div>
              {saveCandidates.map((cand) => (
                <button
                  key={cand.path}
                  onClick={() => void handleApplySaveCandidate(cand.path)}
                  className="flex w-full items-center justify-between rounded-lg bg-white/5 px-2.5 py-1.5 text-left text-xs hover:bg-indigo-500/20"
                >
                  <span className="truncate text-slate-200">{cand.path}</span>
                  <span className="ml-2 shrink-0 text-[10px] text-slate-400">
                    {cand.reason} · {cand.fileCount} 文件
                  </span>
                </button>
              ))}
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between rounded-xl bg-slate-900/50 px-3 py-2 text-xs text-slate-200">
            <span>退出游戏后自动备份存档</span>
            <input
              type="checkbox"
              checked={autoBackup}
              onChange={async (e) => {
                const next = e.target.checked
                setAutoBackup(next)
                await window.galstar.updateGame(game.id, { autoBackupSave: next })
              }}
              className="h-4 w-4 accent-indigo-500"
            />
          </label>

          <div className="flex gap-2">
            <input
              value={backupLabel}
              onChange={(e) => setBackupLabel(e.target.value)}
              placeholder="备份备注（可选，例如：共通线结束）"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white outline-none"
            />
            <button
              onClick={() => void handleCreateBackup()}
              className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              立即备份
            </button>
          </div>

          <div className="max-h-48 space-y-1.5 overflow-y-auto pt-1">
            {backups.length === 0 ? (
              <div className="py-4 text-center text-xs text-slate-500">暂无存档快照</div>
            ) : (
              backups.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-xl bg-slate-900/60 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-medium text-slate-200">
                      <span className="truncate">{b.label}</span>
                      {b.isAuto && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                          自动
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {formatDateTime(b.createdAt)} · {formatBytes(b.sizeBytes)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => void handleRestoreBackup(b)}
                      className="flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/25"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>还原</span>
                    </button>
                    <button
                      onClick={() => void handleDeleteBackup(b.id)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Description */}
        <section className="glass-card rounded-2xl p-5">
          <h2 className="mb-2 text-sm font-semibold text-white">作品简介</h2>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
            {game.description || '暂无简介，点击右上角“刮削元数据”自动获取作品信息。'}
          </p>
        </section>

        {/* Play Sessions */}
        <section className="glass-card rounded-2xl p-5">
          <h2 className="mb-2 text-sm font-semibold text-white">近期游玩记录</h2>
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500">暂无游玩记录</p>
          ) : (
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {sessions.slice(0, 20).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-lg bg-slate-900/50 px-3 py-1.5 text-xs text-slate-300"
                >
                  <span>{formatDateTime(s.startedAt)}</span>
                  <span className="text-indigo-300">{formatDuration(s.durationSec)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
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

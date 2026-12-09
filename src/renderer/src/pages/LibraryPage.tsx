import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Clock,
  FolderArchive,
  FolderPlus,
  FolderSearch,
  LayoutGrid,
  List,
  Loader2,
  Play,
  Plus,
  Search,
  Sparkles
} from 'lucide-react'
import type { Game, GameStatus, ScanRootResult } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { GameCover } from '../components/GameCover'
import { BatchScanModal } from '../components/BatchScanModal'
import { PasswordModal } from '../components/PasswordModal'
import { GAME_STATUS_LABELS, formatDuration } from '../utils/format'
import { errMsg } from '../utils/errors'

type SortBy = 'recent' | 'playtime' | 'title'

export function LibraryPage() {
  const navigate = useNavigate()
  const games = useAppStore((s) => s.games)
  const runningGames = useAppStore((s) => s.runningGames)
  const settings = useAppStore((s) => s.settings)
  const refreshGames = useAppStore((s) => s.refreshGames)
  const showToast = useAppStore((s) => s.showToast)

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [statusFilter, setStatusFilter] = useState<'all' | GameStatus>('all')
  const [tagFilter, setTagFilter] = useState<string>('')
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<SortBy>('recent')
  const [addingWant, setAddingWant] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [batchMatching, setBatchMatching] = useState(false)
  const [scanningRoot, setScanningRoot] = useState(false)
  const [scanResult, setScanResult] = useState<ScanRootResult | null>(null)
  const [extractingArchive, setExtractingArchive] = useState(false)
  const [needPasswordArchive, setNeedPasswordArchive] = useState<{
    filePath: string
    title: string
  } | null>(null)

  const missingCoverCount = useMemo(
    () => games.filter((g) => !g.coverPath).length,
    [games]
  )

  const nsfwBlur = settings?.nsfwBlur ?? true
  const runningIds = useMemo(() => new Set(runningGames.map((r) => r.gameId)), [runningGames])

  const allTags = useMemo(() => {
    const set = new Set<string>()
    for (const g of games) {
      for (const t of g.tags) set.add(t)
    }
    return Array.from(set).sort()
  }, [games])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return games
      .filter((g) => {
        if (statusFilter !== 'all' && g.status !== statusFilter) return false
        if (tagFilter && !g.tags.includes(tagFilter)) return false
        if (q) {
          const hay = `${g.title} ${g.originalTitle ?? ''} ${g.developer ?? ''}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      .sort((a, b) => {
        if (sortBy === 'playtime') return b.playtimeSec - a.playtimeSec
        if (sortBy === 'title') return a.title.localeCompare(b.title, 'zh-CN')
        const ta = a.lastPlayedAt || a.createdAt
        const tb = b.lastPlayedAt || b.createdAt
        return tb.localeCompare(ta)
      })
  }, [games, statusFilter, tagFilter, search, sortBy])

  const handleImportDir = async () => {
    try {
      const game = await window.galstar.importLocalGameDir()
      if (game) {
        await refreshGames()
        showToast(`已导入游戏: ${game.title}，正在联网自动识别并同步图片...`, 'info')
        navigate(`/game/${game.id}`)
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleScanRootDir = async () => {
    if (scanningRoot) return
    setScanningRoot(true)
    try {
      const res = await window.galstar.scanLocalRootDir()
      if (res) {
        setScanResult(res)
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setScanningRoot(false)
    }
  }

  const handleImportArchive = async () => {
    if (extractingArchive) return
    setExtractingArchive(true)
    try {
      const res = await window.galstar.importLocalArchive()
      if (res.status === 'imported') {
        await refreshGames()
        showToast(`已解压并导入: ${res.game.title}，正在自动同步封面...`, 'success')
        navigate(`/game/${res.game.id}`)
      } else if (res.status === 'need_password') {
        setNeedPasswordArchive({ filePath: res.filePath, title: res.title })
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setExtractingArchive(false)
    }
  }

  const handleCreateWant = async () => {
    if (!newTitle.trim()) return
    try {
      const game = await window.galstar.createGame({
        title: newTitle.trim(),
        status: 'want'
      })
      setNewTitle('')
      setAddingWant(false)
      await refreshGames()
      showToast(`已添加: ${game.title}，正在联网自动识别并同步图片...`, 'info')
      void window.galstar
        .autoMatchGame(game.id)
        .then(async (res) => {
          await refreshGames()
          showToast(res.message, res.matched ? 'success' : 'info')
        })
        .catch(() => {})
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleBatchAutoMatch = async () => {
    if (batchMatching) return
    setBatchMatching(true)
    showToast('正在联网自动识别缺少封面的游戏...', 'info')
    try {
      const res = await window.galstar.autoMatchMissing()
      await refreshGames()
      if (res.total === 0) {
        showToast('所有游戏均已有封面图片', 'info')
      } else {
        showToast(`自动识别完成：成功同步 ${res.matched} / ${res.total} 部作品图片`, 'success')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBatchMatching(false)
    }
  }

  const handleQuickLaunch = async (e: React.MouseEvent, game: Game) => {
    e.stopPropagation()
    try {
      await window.galstar.launchGame(game.id)
      showToast(`正在启动 ${game.title}`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="app-drag flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-4 pl-6 pr-40">
        <div>
          <h1 className="text-xl font-bold text-white">游戏库</h1>
          <p className="text-xs text-slate-400">共 {games.length} 部作品</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {missingCoverCount > 0 && (
            <button
              onClick={() => void handleBatchAutoMatch()}
              disabled={batchMatching}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600/80 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-60"
              title="自动联网识别缺少封面的游戏并下载封面与背景图"
            >
              {batchMatching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {batchMatching ? '识别同步中...' : `自动识别补全图片 (${missingCoverCount})`}
              </span>
            </button>
          )}
          <button
            onClick={() => void handleScanRootDir()}
            disabled={scanningRoot}
            className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-60"
            title="选择游戏总目录，纯本地离线按引擎指纹批量筛选 Galgame"
          >
            {scanningRoot ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderSearch className="h-3.5 w-3.5" />
            )}
            <span>{scanningRoot ? '扫描中...' : '批量扫描目录'}</span>
          </button>
          <button
            onClick={() => void handleImportDir()}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>导入单个目录</span>
          </button>
          <button
            onClick={() => void handleImportArchive()}
            disabled={extractingArchive}
            className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/15 disabled:opacity-60"
          >
            {extractingArchive ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderArchive className="h-3.5 w-3.5" />
            )}
            <span>{extractingArchive ? '解压中...' : '导入压缩包'}</span>
          </button>
          <button
            onClick={() => setAddingWant((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>新建条目</span>
          </button>
        </div>
      </header>

      {addingWant && (
        <div className="flex items-center gap-2 border-b border-white/10 bg-slate-900/50 px-6 py-3">
          <input
            autoFocus
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleCreateWant()}
            placeholder="输入游戏名称（可稍后刮削元数据与配置路径）..."
            className="flex-1 rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-sm text-white outline-none focus:border-indigo-500"
          />
          <button
            onClick={() => void handleCreateWant()}
            className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            添加
          </button>
          <button
            onClick={() => setAddingWant(false)}
            className="rounded-xl px-3 py-1.5 text-xs text-slate-400 hover:bg-white/10"
          >
            取消
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'want', 'playing', 'completed', 'on_hold'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                statusFilter === st
                  ? 'bg-indigo-500/25 text-indigo-300 ring-1 ring-indigo-400/40'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
              }`}
            >
              {st === 'all' ? '全部' : GAME_STATUS_LABELS[st]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索库内游戏..."
              className="w-44 rounded-xl border border-white/10 bg-slate-900/70 py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-indigo-500"
            />
          </div>

          {allTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="rounded-xl border border-white/10 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
            >
              <option value="">全部标签</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="rounded-xl border border-white/10 bg-slate-900/70 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
          >
            <option value="recent">最近游玩</option>
            <option value="playtime">游玩时长</option>
            <option value="title">标题排序</option>
          </select>

          <div className="flex rounded-xl border border-white/10 bg-slate-900/70 p-0.5">
            <button
              onClick={() => setViewMode('grid')}
              className={`rounded-lg p-1.5 ${
                viewMode === 'grid' ? 'bg-white/15 text-white' : 'text-slate-400'
              }`}
              title="网格视图"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`rounded-lg p-1.5 ${
                viewMode === 'list' ? 'bg-white/15 text-white' : 'text-slate-400'
              }`}
              title="列表视图"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 pb-8">
        {filtered.length === 0 ? (
          <div className="glass-card mt-8 flex flex-col items-center justify-center rounded-2xl p-12 text-center">
            <p className="text-sm font-medium text-slate-300">当前筛选下还没有游戏</p>
            <p className="mt-1 text-xs text-slate-500">
              点击上方“导入本地游戏目录”或前往“资源探索”添加作品
            </p>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((game) => {
              const isRunning = runningIds.has(game.id)
              return (
                <div
                  key={game.id}
                  onClick={() => navigate(`/game/${game.id}`)}
                  className={`glass-card group relative flex cursor-pointer flex-col overflow-hidden rounded-2xl transition-all hover:-translate-y-0.5 hover:border-indigo-400/40 ${
                    isRunning ? 'ring-2 ring-emerald-400/70' : ''
                  }`}
                >
                  <div className="relative aspect-[3/4] w-full overflow-hidden">
                    <GameCover game={game} nsfwBlur={nsfwBlur} className="h-full w-full" />

                    <div className="absolute left-2 top-2 flex gap-1">
                      <span className="keep-light rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-slate-200 backdrop-blur-sm">
                        {GAME_STATUS_LABELS[game.status]}
                      </span>
                      {isRunning && (
                        <span className="rounded-md bg-emerald-500 px-2 py-0.5 text-[10px] font-semibold text-white">
                          运行中
                        </span>
                      )}
                    </div>

                    {game.exePath && !isRunning && (
                      <button
                        onClick={(e) => void handleQuickLaunch(e, game)}
                        title="快速启动"
                        className="absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-white opacity-0 shadow-lg transition group-hover:opacity-100 hover:bg-indigo-500"
                      >
                        <Play className="ml-0.5 h-4 w-4 fill-current" />
                      </button>
                    )}
                  </div>

                  <div className="p-3">
                    <div className="truncate text-sm font-semibold text-white">{game.title}</div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDuration(game.playtimeSec)}
                      </span>
                      {game.rating !== null && (
                        <span className="text-amber-300">★ {game.rating}</span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="space-y-2">
            {filtered.map((game) => {
              const isRunning = runningIds.has(game.id)
              return (
                <div
                  key={game.id}
                  onClick={() => navigate(`/game/${game.id}`)}
                  className={`glass-card flex cursor-pointer items-center gap-4 rounded-xl p-3 transition hover:border-indigo-400/40 ${
                    isRunning ? 'ring-1 ring-emerald-400/60' : ''
                  }`}
                >
                  <GameCover
                    game={game}
                    nsfwBlur={nsfwBlur}
                    className="h-16 w-12 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">
                        {game.title}
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                        {GAME_STATUS_LABELS[game.status]}
                      </span>
                      {isRunning && (
                        <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-300">
                          运行中
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-400">
                      {game.developer && <span>{game.developer}</span>}
                      <span>游玩 {formatDuration(game.playtimeSec)}</span>
                      {game.installDir && (
                        <span className="truncate max-w-xs">{game.installDir}</span>
                      )}
                    </div>
                  </div>
                  {game.exePath && !isRunning && (
                    <button
                      onClick={(e) => void handleQuickLaunch(e, game)}
                      className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>启动</span>
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {scanResult && (
        <BatchScanModal
          initialResult={scanResult}
          onClose={() => setScanResult(null)}
          onImported={() => void refreshGames()}
        />
      )}

      {needPasswordArchive && (
        <PasswordModal
          filePath={needPasswordArchive.filePath}
          title={needPasswordArchive.title}
          onClose={() => setNeedPasswordArchive(null)}
          onImported={(gameId) => navigate(`/game/${gameId}`)}
        />
      )}
    </div>
  )
}

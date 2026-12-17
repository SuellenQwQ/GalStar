import { useEffect, useMemo, useRef, useState } from 'react'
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
  ShieldCheck,
  Sparkles,
  X
} from 'lucide-react'
import type { Game, GameStatus, ScanRootResult } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { GameCover } from '../components/GameCover'
import { LiquidGlass } from '../components/LiquidGlass'
import { LiquidSegmented } from '../components/LiquidSegmented'
import { BatchScanModal } from '../components/BatchScanModal'
import { PasswordModal } from '../components/PasswordModal'
import { GAME_STATUS_LABELS, formatDuration, getMediaUrl } from '../utils/format'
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
  const [addMenuOpen, setAddMenuOpen] = useState(false)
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

  const addMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!addMenuOpen) return
    const onDocClick = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false)
      }
    }
    window.addEventListener('mousedown', onDocClick)
    return () => window.removeEventListener('mousedown', onDocClick)
  }, [addMenuOpen])

  const missingCoverCount = useMemo(
    () => games.filter((g) => !g.coverPath).length,
    [games]
  )
  const guardedCount = useMemo(
    () => games.filter((g) => g.autoBackupSave && Boolean(g.saveDir)).length,
    [games]
  )

  const nsfwBlur = settings?.nsfwBlur ?? true
  const runningIds = useMemo(() => new Set(runningGames.map((r) => r.gameId)), [runningGames])

  // Subtle ambient artwork sample from the most recent game cover for organic Liquid Glass refraction
  const ambientArtUrl = useMemo(() => {
    const firstWithArt = games.find((g) => g.backdropPath || g.coverPath)
    if (!firstWithArt) return null
    return getMediaUrl(firstWithArt.backdropPath || firstWithArt.coverPath)
  }, [games])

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
    setAddMenuOpen(false)
    try {
      const game = await window.galstar.importLocalGameDir()
      if (game) {
        await refreshGames()
        showToast(
          game.saveDir
            ? `已导入并关联存档目录，正在同步封面...`
            : `已导入游戏: ${game.title}，正在同步封面...`,
          'info'
        )
        navigate(`/game/${game.id}`)
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleScanRootDir = async () => {
    setAddMenuOpen(false)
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
    setAddMenuOpen(false)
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
        status: 'want',
        autoBackupSave: settings?.defaultAutoBackupSave !== false
      })
      setNewTitle('')
      setAddingWant(false)
      await refreshGames()
      showToast(`已添加: ${game.title}，正在联网自动识别并同步封面...`, 'info')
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
    setAddMenuOpen(false)
    if (batchMatching) return
    setBatchMatching(true)
    showToast('正在联网自动识别缺少封面的游戏...', 'info')
    try {
      const res = await window.galstar.autoMatchMissing()
      await refreshGames()
      if (res.total === 0) {
        showToast('所有游戏均已有封面图片', 'info')
      } else {
        showToast(`自动识别完成：成功同步 ${res.matched} / ${res.total} 部作品封面`, 'success')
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

  const statusOptions = [
    { value: 'all' as const, label: '全部' },
    { value: 'want' as const, label: GAME_STATUS_LABELS.want },
    { value: 'playing' as const, label: GAME_STATUS_LABELS.playing },
    { value: 'completed' as const, label: GAME_STATUS_LABELS.completed },
    { value: 'on_hold' as const, label: GAME_STATUS_LABELS.on_hold }
  ]

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Ultra-subtle artwork-derived ambient top veil (real Apple Music/TV depth without neon clutter) */}
      {ambientArtUrl && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-80 overflow-hidden"
          style={{
            maskImage: 'linear-gradient(to bottom, black 0%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to bottom, black 0%, transparent 100%)'
          }}
        >
          <div
            className="h-full w-full scale-110 bg-cover bg-center opacity-[0.14] blur-[72px] saturate-150 dark:opacity-[0.22]"
            style={{ backgroundImage: `url("${ambientArtUrl}")` }}
          />
        </div>
      )}

      {/* Floating macOS Tahoe Liquid Glass Top Navigation & Search Toolbar */}
      <div className="pointer-events-none fixed left-[252px] right-[148px] top-3 z-30 flex flex-wrap items-center justify-between gap-2.5">
        <div className="pointer-events-auto">
          <LiquidSegmented
            floating
            options={statusOptions}
            value={statusFilter}
            onChange={setStatusFilter}
          />
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {/* Unified Floating Liquid Glass Search + Controls Bar */}
          <LiquidGlass variant="bar" radius={999}>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5">
              <div className="relative flex items-center">
                <Search className="pointer-events-none ml-1 h-3.5 w-3.5 text-[var(--ink-tertiary)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索作品"
                  className="w-32 bg-transparent px-2 text-[12px] text-[var(--ink)] placeholder:text-[var(--ink-tertiary)] focus:w-44 focus:outline-none transition-all duration-200"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    className="rounded-full p-0.5 text-[var(--ink-tertiary)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="h-4 w-px bg-[var(--separator)]" />

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortBy)}
                className="cursor-pointer bg-transparent px-1.5 text-[12px] font-medium text-[var(--ink-secondary)] outline-none hover:text-[var(--ink)]"
                title="排序方式"
              >
                <option value="recent" className="bg-[var(--canvas-elevated)] text-[var(--ink)]">
                  最近游玩
                </option>
                <option value="playtime" className="bg-[var(--canvas-elevated)] text-[var(--ink)]">
                  游玩时长
                </option>
                <option value="title" className="bg-[var(--canvas-elevated)] text-[var(--ink)]">
                  名称排序
                </option>
              </select>

              <div className="h-4 w-px bg-[var(--separator)]" />

              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                title={viewMode === 'grid' ? '切换列表视图' : '切换画廊视图'}
              >
                {viewMode === 'grid' ? (
                  <List className="h-3.5 w-3.5" />
                ) : (
                  <LayoutGrid className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </LiquidGlass>

          {/* Clean Floating + Add Popover Pill */}
          <div ref={addMenuRef} className="relative">
            <LiquidGlass variant="pill" radius={999} interactive>
              <button
                type="button"
                onClick={() => setAddMenuOpen((v) => !v)}
                disabled={scanningRoot || extractingArchive || batchMatching}
                className="flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium text-[var(--ink)] disabled:opacity-60"
              >
                {scanningRoot || extractingArchive || batchMatching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-[var(--accent)]" />
                )}
                <span>
                  {scanningRoot
                    ? '扫描中'
                    : extractingArchive
                      ? '解压中'
                      : batchMatching
                        ? '同步中'
                        : '添加'}
                </span>
              </button>
            </LiquidGlass>

            {addMenuOpen && (
              <div className="absolute right-0 top-12 z-50 w-56">
                <LiquidGlass variant="sheet" radius={18}>
                  <div className="p-1.5 text-[12px]">
                    <button
                      type="button"
                      onClick={() => void handleScanRootDir()}
                      className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[var(--ink)] transition hover:bg-[var(--surface-hover)]"
                    >
                      <FolderSearch className="h-4 w-4 text-[var(--accent)]" />
                      <div>
                        <div className="font-medium">批量扫描总目录</div>
                        <div className="text-[10px] text-[var(--ink-tertiary)]">
                          离线引擎指纹自动筛选
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleImportDir()}
                      className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[var(--ink)] transition hover:bg-[var(--surface-hover)]"
                    >
                      <FolderPlus className="h-4 w-4 text-[var(--ink-secondary)]" />
                      <span>导入单个游戏目录</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleImportArchive()}
                      className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[var(--ink)] transition hover:bg-[var(--surface-hover)]"
                    >
                      <FolderArchive className="h-4 w-4 text-[var(--ink-secondary)]" />
                      <span>导入压缩包自动解压</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAddMenuOpen(false)
                        setAddingWant(true)
                      }}
                      className="flex w-full items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-[var(--ink)] transition hover:bg-[var(--surface-hover)]"
                    >
                      <Plus className="h-4 w-4 text-[var(--ink-secondary)]" />
                      <span>新建想玩条目</span>
                    </button>

                    {missingCoverCount > 0 && (
                      <>
                        <div className="my-1 h-px bg-[var(--separator)]" />
                        <button
                          type="button"
                          onClick={() => void handleBatchAutoMatch()}
                          className="flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-[var(--accent)] transition hover:bg-[var(--accent-soft)]"
                        >
                          <span className="flex items-center gap-2.5 font-medium">
                            <Sparkles className="h-4 w-4" />
                            <span>自动补全封面</span>
                          </span>
                          <span className="tabular-nums text-[11px]">{missingCoverCount}</span>
                        </button>
                      </>
                    )}
                  </div>
                </LiquidGlass>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Full-Bleed Scrolling Canvas (Posters slide underneath the floating Liquid Glass bar!) */}
      <div className="h-full overflow-y-auto pl-[252px] pr-7 pt-[78px] pb-12">
        {/* Clean Editorial Page Heading (scrolls naturally under the glass bar) */}
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">
              游戏库
            </h1>
            <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
              共 {games.length} 部作品 · {guardedCount} 部已开启退出自动存档备份
            </p>
          </div>

          {allTags.length > 0 && (
            <select
              value={tagFilter}
              onChange={(e) => setTagFilter(e.target.value)}
              className="apple-input rounded-full px-3.5 py-1.5 text-[12px]"
            >
              <option value="">全部标签</option>
              {allTags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Inline Quick-Add Bar */}
        {addingWant && (
          <div className="apple-card mb-6 flex items-center gap-2.5 rounded-[16px] p-3">
            <input
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleCreateWant()}
              placeholder="输入游戏名称，添加后将自动联网匹配封面与作品资料..."
              className="apple-input flex-1 rounded-full px-4 py-2 text-[13px]"
            />
            <button
              type="button"
              onClick={() => void handleCreateWant()}
              className="apple-btn-primary rounded-full px-4 py-2 text-[12px]"
            >
              添加
            </button>
            <button
              type="button"
              onClick={() => setAddingWant(false)}
              className="apple-btn-subtle rounded-full px-3.5 py-2 text-[12px]"
            >
              取消
            </button>
          </div>
        )}

        {/* Gallery Grid / List */}
        {filtered.length === 0 ? (
          <div className="apple-card mt-8 flex flex-col items-center justify-center rounded-[22px] p-14 text-center">
            <Sparkles className="mb-3 h-7 w-7 text-[var(--ink-tertiary)]" />
            <p className="text-[15px] font-semibold text-[var(--ink)]">当前筛选下还没有游戏</p>
            <p className="mt-1 text-[13px] text-[var(--ink-secondary)]">
              点击右上角「+ 添加」扫描本地目录或导入压缩包即可入库
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleScanRootDir()}
                className="apple-btn-primary flex items-center gap-1.5 rounded-full px-4 py-2 text-[12px]"
              >
                <FolderSearch className="h-3.5 w-3.5" />
                <span>批量扫描目录</span>
              </button>
              <button
                type="button"
                onClick={() => void handleImportDir()}
                className="apple-btn-subtle flex items-center gap-1.5 rounded-full px-4 py-2 text-[12px]"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>导入单个目录</span>
              </button>
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-x-5 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {filtered.map((game) => {
              const isRunning = runningIds.has(game.id)
              const saveProtected = game.autoBackupSave && Boolean(game.saveDir)
              return (
                <div
                  key={game.id}
                  onClick={() => navigate(`/game/${game.id}`)}
                  className="group flex cursor-pointer flex-col"
                >
                  {/* Full-bleed Apple TV+ Poster */}
                  <div
                    className={`poster-frame aspect-[3/4] w-full ${
                      isRunning ? 'ring-2 ring-[var(--guard)]' : ''
                    }`}
                  >
                    <GameCover game={game} nsfwBlur={nsfwBlur} className="h-full w-full" />

                    {/* Minimal Floating Badges on Poster */}
                    <div className="pointer-events-none absolute left-2.5 right-2.5 top-2.5 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5">
                        {isRunning ? (
                          <span className="rounded-full bg-[var(--guard)] px-2.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                            运行中
                          </span>
                        ) : (
                          <span className="rounded-full bg-black/48 px-2.5 py-0.5 text-[10px] font-medium text-white/95 opacity-90 backdrop-blur-md">
                            {GAME_STATUS_LABELS[game.status]}
                          </span>
                        )}
                      </div>

                      {saveProtected && (
                        <span
                          title={`自动存档守护中：${game.saveDir}`}
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-[var(--guard)] backdrop-blur-md"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>

                    {/* Optical Liquid Glass Play Orb on Hover */}
                    {game.exePath && !isRunning && (
                      <div
                        onClick={(e) => void handleQuickLaunch(e, game)}
                        title="启动游戏"
                        className="absolute bottom-2.5 right-2.5 opacity-0 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:opacity-100"
                      >
                        <LiquidGlass
                          variant="orb"
                          radius={999}
                          interactive
                          className="flex h-10 w-10 items-center justify-center"
                        >
                          <div className="flex h-10 w-10 items-center justify-center text-[var(--ink)]">
                            <Play className="ml-0.5 h-4 w-4 fill-current" />
                          </div>
                        </LiquidGlass>
                      </div>
                    )}
                  </div>

                  {/* Clean Apple Below-Poster Typography */}
                  <div className="mt-2.5 px-0.5">
                    <div className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[var(--ink)]">
                      {game.title}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-[var(--ink-secondary)]">
                      <span className="flex items-center gap-1 tabular-nums">
                        <Clock className="h-3 w-3 opacity-70" />
                        {formatDuration(game.playtimeSec)}
                      </span>
                      {game.rating !== null && (
                        <span className="tabular-nums font-medium text-[var(--warning)]">
                          ★ {game.rating}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="apple-list-group apple-row-divider rounded-[18px]">
            {filtered.map((game) => {
              const isRunning = runningIds.has(game.id)
              const saveProtected = game.autoBackupSave && Boolean(game.saveDir)
              return (
                <div
                  key={game.id}
                  onClick={() => navigate(`/game/${game.id}`)}
                  className="flex cursor-pointer items-center gap-4 px-4 py-3 transition hover:bg-[var(--surface-hover)]"
                >
                  <GameCover
                    game={game}
                    nsfwBlur={nsfwBlur}
                    className="h-14 w-10 shrink-0 rounded-[8px] shadow-sm"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-semibold text-[var(--ink)]">
                        {game.title}
                      </span>
                      <span className="rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[10px] font-medium text-[var(--ink-secondary)]">
                        {GAME_STATUS_LABELS[game.status]}
                      </span>
                      {saveProtected && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--guard)]">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          已守护
                        </span>
                      )}
                      {isRunning && (
                        <span className="rounded-full bg-[var(--guard-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--guard)]">
                          运行中
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-4 text-[12px] text-[var(--ink-secondary)]">
                      {game.developer && <span>{game.developer}</span>}
                      <span className="tabular-nums">游玩 {formatDuration(game.playtimeSec)}</span>
                      {game.saveDir && (
                        <span className="max-w-sm truncate text-[var(--ink-tertiary)]">
                          {game.saveDir}
                        </span>
                      )}
                    </div>
                  </div>
                  {game.exePath && !isRunning && (
                    <button
                      type="button"
                      onClick={(e) => void handleQuickLaunch(e, game)}
                      className="apple-btn-primary flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px]"
                    >
                      <Play className="h-3 w-3 fill-current" />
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

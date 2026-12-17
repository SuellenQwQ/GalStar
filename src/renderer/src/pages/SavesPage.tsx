import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Archive,
  CheckCircle2,
  Download,
  FolderOpen,
  FolderSearch,
  HardDrive,
  Loader2,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wand2,
  X
} from 'lucide-react'
import type { Game, SaveBackupWithGame } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { GameCover } from '../components/GameCover'
import { LiquidGlass } from '../components/LiquidGlass'
import { LiquidSegmented } from '../components/LiquidSegmented'
import { LiquidSwitch } from '../components/LiquidSwitch'
import { formatBytes, formatDateTime } from '../utils/format'
import { errMsg } from '../utils/errors'

type SaveTab = 'games' | 'timeline'

export function SavesPage() {
  const navigate = useNavigate()
  const games = useAppStore((s) => s.games)
  const settings = useAppStore((s) => s.settings)
  const refreshGames = useAppStore((s) => s.refreshGames)
  const showToast = useAppStore((s) => s.showToast)

  const [tab, setTab] = useState<SaveTab>('games')
  const [backups, setBackups] = useState<SaveBackupWithGame[]>([])
  const [loading, setLoading] = useState(true)
  const [scanningAll, setScanningAll] = useState(false)
  const [backingUpAll, setBackingUpAll] = useState(false)
  const [busyGameId, setBusyGameId] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const loadBackups = useCallback(async () => {
    try {
      const list = await window.galstar.listAllSaveBackups()
      setBackups(list)
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setLoading(false)
    }
  }, [showToast])

  useEffect(() => {
    void loadBackups()
  }, [loadBackups, games])

  const backupsByGame = useMemo(() => {
    const map = new Map<string, SaveBackupWithGame[]>()
    for (const b of backups) {
      const arr = map.get(b.gameId)
      if (arr) arr.push(b)
      else map.set(b.gameId, [b])
    }
    return map
  }, [backups])

  const stats = useMemo(() => {
    const totalGames = games.length
    const guardedGames = games.filter((g) => g.autoBackupSave && Boolean(g.saveDir)).length
    const totalSize = backups.reduce((acc, b) => acc + b.sizeBytes, 0)
    return {
      totalGames,
      guardedGames,
      totalSnapshots: backups.length,
      totalSize
    }
  }, [games, backups])

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase()
    return games.filter((g) => {
      if (!q) return true
      return `${g.title} ${g.developer ?? ''} ${g.saveDir ?? ''}`.toLowerCase().includes(q)
    })
  }, [games, search])

  const filteredTimeline = useMemo(() => {
    const q = search.trim().toLowerCase()
    return backups.filter((b) => {
      if (!q) return true
      return `${b.gameTitle} ${b.label}`.toLowerCase().includes(q)
    })
  }, [backups, search])

  const handleAutoScanAll = async () => {
    if (scanningAll) return
    setScanningAll(true)
    try {
      const res = await window.galstar.autoScanAllSaveDirs()
      await refreshGames()
      if (res.matched === 0 && res.enabledAutoBackup === 0) {
        showToast(
          `已扫描 ${res.scanned} 款未配置游戏，暂未发现新存档目录，游玩退出后会自动追踪`,
          'info'
        )
      } else {
        showToast(
          `全库扫描完成：新定位 ${res.matched} 款存档目录，已守护 ${res.enabledAutoBackup} 款`,
          'success'
        )
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setScanningAll(false)
    }
  }

  const handleBackupAll = async () => {
    if (backingUpAll) return
    setBackingUpAll(true)
    try {
      const res = await window.galstar.backupAllProtectedGames()
      await loadBackups()
      if (res.total === 0) {
        showToast('暂无已关联存档目录的游戏，请先扫描或配置存档路径', 'info')
      } else {
        showToast(
          `全库备份完成：新建 ${res.backedUp} 份快照，跳过未变动 ${res.skippedUnchanged} 款`,
          'success'
        )
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBackingUpAll(false)
    }
  }

  const handleAutoDetectOne = async (game: Game) => {
    setBusyGameId(game.id)
    try {
      const res = await window.galstar.autoDetectSaveDir(game.id)
      await refreshGames()
      if (res.detected && res.saveDir) {
        if (!game.autoBackupSave) {
          await window.galstar.updateGame(game.id, { autoBackupSave: true })
          await refreshGames()
        }
        showToast(`已定位存档目录：${res.saveDir}`, 'success')
      } else if (res.candidates.length > 0) {
        showToast(`发现 ${res.candidates.length} 个候选目录，请进入详情页确认`, 'info')
        navigate(`/game/${game.id}`)
      } else {
        showToast('暂未发现已有存档目录，开启守护后游玩退出会自动追踪', 'info')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBusyGameId(null)
    }
  }

  const handlePickSaveDir = async (game: Game) => {
    try {
      const picked = await window.galstar.pickDirectory(`选择“${game.title}”的存档目录`)
      if (!picked) return
      await window.galstar.updateGame(game.id, {
        saveDir: picked,
        autoBackupSave: true
      })
      await refreshGames()
      showToast('已关联存档目录并开启自动备份守护', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleToggleAutoBackup = async (game: Game, next: boolean) => {
    try {
      await window.galstar.updateGame(game.id, { autoBackupSave: next })
      await refreshGames()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleBackupOne = async (game: Game) => {
    setBusyGameId(game.id)
    try {
      await window.galstar.createSaveBackup(game.id, '手动快照备份')
      await loadBackups()
      showToast(`已为“${game.title}”创建存档快照`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBusyGameId(null)
    }
  }

  const handleRestore = async (b: SaveBackupWithGame) => {
    const ok = window.confirm(
      `确定还原“${b.gameTitle}”的快照「${b.label}」吗？\n还原前会自动保留当前存档作为安全快照。`
    )
    if (!ok) return
    try {
      await window.galstar.restoreSaveBackup(b.id)
      await loadBackups()
      showToast(`已安全还原“${b.gameTitle}”存档`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleExport = async (b: SaveBackupWithGame) => {
    try {
      const savedTo = await window.galstar.exportSaveBackup(b.id)
      if (savedTo) {
        showToast(`已导出快照至: ${savedTo}`, 'success')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleDelete = async (b: SaveBackupWithGame) => {
    try {
      await window.galstar.deleteSaveBackup(b.id)
      await loadBackups()
      showToast('已删除该存档快照', 'info')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Floating Apple Liquid Glass Top Toolbar */}
      <div className="pointer-events-none fixed left-[252px] right-[148px] top-3 z-30 flex flex-wrap items-center justify-between gap-2.5">
        <div className="pointer-events-auto">
          <LiquidSegmented
            floating
            value={tab}
            onChange={setTab}
            options={[
              { value: 'games', label: `按游戏守护 (${games.length})` },
              { value: 'timeline', label: `快照时间线 (${backups.length})` }
            ]}
          />
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <LiquidGlass variant="bar" radius={999}>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5">
              <div className="relative flex items-center">
                <Search className="pointer-events-none ml-1 h-3.5 w-3.5 text-[var(--ink-tertiary)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tab === 'games' ? '搜索游戏或路径' : '搜索快照'}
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

              <button
                type="button"
                onClick={() => void handleAutoScanAll()}
                disabled={scanningAll}
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium text-[var(--ink)] transition hover:bg-[var(--surface-hover)] disabled:opacity-50"
                title="智能扫描全部游戏存档路径"
              >
                {scanningAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                ) : (
                  <FolderSearch className="h-3.5 w-3.5 text-[var(--accent)]" />
                )}
                <span>全库扫描</span>
              </button>

              <button
                type="button"
                onClick={() => void handleBackupAll()}
                disabled={backingUpAll}
                className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium text-[var(--guard)] transition hover:bg-[var(--guard-soft)] disabled:opacity-50"
              >
                {backingUpAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Archive className="h-3.5 w-3.5" />
                )}
                <span>全库备份</span>
              </button>

              <button
                type="button"
                onClick={() => void window.galstar.openBackupsFolder()}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-secondary)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
                title="打开备份目录"
              >
                <FolderOpen className="h-3.5 w-3.5" />
              </button>
            </div>
          </LiquidGlass>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="h-full overflow-y-auto pl-[252px] pr-7 pt-[78px] pb-12">
        <div className="mb-6">
          <h1 className="text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">存档守护</h1>
          <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
            退出游戏自动增量备份 · 还原前自动保留安全快照 · 支持网盘同步目录
          </p>
        </div>

        {/* Clean Apple Bento Stat Cards */}
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="apple-card rounded-[18px] p-4">
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--ink-secondary)]">
              <span>自动守护覆盖</span>
              <ShieldCheck className="h-4 w-4 text-[var(--guard)]" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="tabular-nums text-[26px] font-bold tracking-tight text-[var(--ink)]">
                {stats.guardedGames}
              </span>
              <span className="text-[12px] text-[var(--ink-secondary)]">
                / {stats.totalGames} 部作品已就绪
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--ink-tertiary)]">
              未定位存档的作品开启守护后，游玩退出将自动追踪新存档
            </p>
          </div>

          <div className="apple-card rounded-[18px] p-4">
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--ink-secondary)]">
              <span>历史快照总量</span>
              <Archive className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="tabular-nums text-[26px] font-bold tracking-tight text-[var(--ink)]">
                {stats.totalSnapshots}
              </span>
              <span className="tabular-nums text-[12px] text-[var(--ink-secondary)]">
                份 · {formatBytes(stats.totalSize)}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--ink-tertiary)]">
              {settings?.skipUnchangedSaveBackup !== false
                ? '已开启 SHA-256 指纹去重，存档未改不重复打包'
                : '每次退出均完整保留一份快照'}
            </p>
          </div>

          <div className="apple-card rounded-[18px] p-4">
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--ink-secondary)]">
              <span>快照存放目录</span>
              <HardDrive className="h-4 w-4 text-[var(--ink-secondary)]" />
            </div>
            <div className="mt-2.5 truncate text-[13px] font-semibold text-[var(--ink)]">
              {settings?.saveBackupsDir?.trim() || '应用默认 backups 目录'}
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px]">
              <span className="text-[var(--ink-tertiary)]">
                上限 {settings?.maxAutoBackups ?? 10} 份/游戏
              </span>
              <button
                type="button"
                onClick={() => navigate('/settings')}
                className="font-medium text-[var(--accent)] hover:underline"
              >
                配置策略 →
              </button>
            </div>
          </div>
        </div>

        {/* Grouped Inset List */}
        {loading ? (
          <div className="py-12 text-center text-[13px] text-[var(--ink-secondary)]">
            加载存档守护数据中...
          </div>
        ) : tab === 'games' ? (
          filteredGames.length === 0 ? (
            <div className="apple-card rounded-[18px] p-12 text-center text-[13px] text-[var(--ink-secondary)]">
              库中还没有匹配的游戏，请先在「游戏库」导入作品。
            </div>
          ) : (
            <div className="apple-list-group apple-row-divider rounded-[18px]">
              {filteredGames.map((game) => {
                const list = backupsByGame.get(game.id) ?? []
                const latest = list[0]
                const busy = busyGameId === game.id
                const isReady = Boolean(game.saveDir)
                return (
                  <div
                    key={game.id}
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition hover:bg-[var(--surface-hover)]"
                  >
                    <div
                      onClick={() => navigate(`/game/${game.id}`)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5"
                    >
                      <GameCover
                        game={game}
                        nsfwBlur={settings?.nsfwBlur ?? true}
                        className="h-14 w-10 shrink-0 rounded-[8px] shadow-sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[14px] font-semibold text-[var(--ink)]">
                            {game.title}
                          </span>
                          {game.autoBackupSave && isReady ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--guard-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--guard)]">
                              <CheckCircle2 className="h-3 w-3" />
                              守护中
                            </span>
                          ) : game.autoBackupSave ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--warning)]">
                              <ShieldAlert className="h-3 w-3" />
                              待定位目录
                            </span>
                          ) : (
                            <span className="rounded-full bg-[var(--surface-strong)] px-2 py-0.5 text-[10px] text-[var(--ink-tertiary)]">
                              已关闭
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 truncate text-[12px] text-[var(--ink-secondary)]">
                          {game.saveDir || '暂未配置存档路径'}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[11px] text-[var(--ink-tertiary)] tabular-nums">
                          <span>{list.length} 份快照</span>
                          {latest && (
                            <span>
                              最近：{formatDateTime(latest.createdAt)} · {formatBytes(latest.sizeBytes)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 pr-1">
                        <span className="text-[11px] text-[var(--ink-secondary)]">自动备份</span>
                        <LiquidSwitch
                          checked={game.autoBackupSave}
                          onChange={(next) => void handleToggleAutoBackup(game, next)}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleAutoDetectOne(game)}
                        disabled={busy}
                        className="apple-btn-subtle flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] disabled:opacity-50"
                      >
                        <Wand2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>识别</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handlePickSaveDir(game)}
                        className="apple-btn-subtle rounded-full px-3 py-1.5 text-[12px]"
                      >
                        目录
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleBackupOne(game)}
                        disabled={!isReady || busy}
                        className="apple-btn-primary flex items-center gap-1 rounded-full px-3.5 py-1.5 text-[12px] disabled:opacity-35"
                      >
                        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>立即备份</span>
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : filteredTimeline.length === 0 ? (
          <div className="apple-card rounded-[18px] p-12 text-center text-[13px] text-[var(--ink-secondary)]">
            暂无快照记录，游玩退出游戏后会自动生成。
          </div>
        ) : (
          <div className="apple-list-group apple-row-divider rounded-[18px]">
            {filteredTimeline.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-[var(--surface-hover)]"
              >
                <div
                  onClick={() => navigate(`/game/${b.gameId}`)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5"
                >
                  <GameCover
                    game={{
                      title: b.gameTitle,
                      coverPath: b.gameCoverPath,
                      nsfw: false
                    }}
                    nsfwBlur={false}
                    className="h-12 w-9 shrink-0 rounded-[7px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-[14px] font-semibold text-[var(--ink)]">
                        {b.gameTitle}
                      </span>
                      <span className="text-[12px] text-[var(--ink-secondary)]">· {b.label}</span>
                      {b.isAuto && (
                        <span className="rounded-full bg-[var(--guard-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--guard)]">
                          自动
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 text-[11px] text-[var(--ink-tertiary)] tabular-nums">
                      <span>{formatDateTime(b.createdAt)}</span>
                      <span>{formatBytes(b.sizeBytes)}</span>
                      <span className="max-w-md truncate">{b.sourceSaveDir}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleRestore(b)}
                    className="apple-btn-subtle flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-medium text-[var(--warning)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>还原</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExport(b)}
                    className="apple-btn-subtle flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>导出</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(b)}
                    className="rounded-full p-2 text-[var(--ink-tertiary)] transition hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                    title="删除快照"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

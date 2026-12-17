import { useMemo, useState } from 'react'
import {
  CheckCircle2,
  Cpu,
  FolderSearch,
  Loader2,
  RefreshCw,
  Sparkles,
  X
} from 'lucide-react'
import type { ScanRootResult, ScannedGameCandidate } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { LiquidGlass } from './LiquidGlass'
import { LiquidSegmented } from './LiquidSegmented'
import { LiquidSwitch } from './LiquidSwitch'
import { errMsg } from '../utils/errors'

interface BatchScanModalProps {
  initialResult: ScanRootResult
  onClose: () => void
  onImported: () => void
}

type FilterTab = 'all' | 'galgame' | 'other' | 'imported'

function getEngineBadge(c: ScannedGameCandidate): { label: string; className: string } {
  if (c.category === 'galgame' && c.confidence === 'high') {
    return {
      label: c.engine || 'Galgame 专用引擎',
      className: 'bg-[var(--accent-soft)] text-[var(--accent)]'
    }
  }
  if (c.category === 'galgame' && c.confidence === 'medium') {
    return {
      label: c.engine || '疑似 Galgame',
      className: 'bg-[var(--warning-soft)] text-[var(--warning)]'
    }
  }
  return {
    label: c.engine || '待确认引擎',
    className: 'bg-[var(--surface-strong)] text-[var(--ink-secondary)]'
  }
}

export function BatchScanModal({ initialResult, onClose, onImported }: BatchScanModalProps) {
  const showToast = useAppStore((s) => s.showToast)

  const [scanResult, setScanResult] = useState<ScanRootResult>(initialResult)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialResult.candidates.filter((c) => c.recommended).map((c) => c.id))
  )
  const [tab, setTab] = useState<FilterTab>('all')
  const [autoMatch, setAutoMatch] = useState(true)
  const [rescanning, setRescanning] = useState(false)
  const [importing, setImporting] = useState(false)

  const counts = useMemo(() => {
    const all = scanResult.candidates.length
    const galgame = scanResult.candidates.filter((c) => c.category === 'galgame').length
    const other = scanResult.candidates.filter((c) => c.category !== 'galgame').length
    const imported = scanResult.candidates.filter((c) => c.alreadyImported).length
    return { all, galgame, other, imported }
  }, [scanResult])

  const visible = useMemo(() => {
    return scanResult.candidates.filter((c) => {
      if (tab === 'galgame') return c.category === 'galgame'
      if (tab === 'other') return c.category !== 'galgame'
      if (tab === 'imported') return c.alreadyImported
      return true
    })
  }, [scanResult, tab])

  const toggleItem = (c: ScannedGameCandidate) => {
    if (c.alreadyImported) return
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(c.id)) next.delete(c.id)
      else next.add(c.id)
      return next
    })
  }

  const selectOnlyGalgame = () => {
    setSelectedIds(
      new Set(
        scanResult.candidates
          .filter((c) => !c.alreadyImported && c.category === 'galgame')
          .map((c) => c.id)
      )
    )
  }

  const selectAllUnimported = () => {
    setSelectedIds(
      new Set(scanResult.candidates.filter((c) => !c.alreadyImported).map((c) => c.id))
    )
  }

  const clearSelection = () => setSelectedIds(new Set())

  const handlePickNewRoot = async () => {
    setRescanning(true)
    try {
      const res = await window.galstar.scanLocalRootDir()
      if (res) {
        setScanResult(res)
        setSelectedIds(new Set(res.candidates.filter((c) => c.recommended).map((c) => c.id)))
        setTab('all')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setRescanning(false)
    }
  }

  const handleImport = async () => {
    const chosen = scanResult.candidates.filter(
      (c) => !c.alreadyImported && selectedIds.has(c.id)
    )
    if (chosen.length === 0) return

    setImporting(true)
    try {
      const res = await window.galstar.batchImportGames(
        chosen.map((c) => ({
          title: c.title,
          installDir: c.installDir,
          exePath: c.exePath
        })),
        autoMatch
      )
      onImported()
      showToast(
        autoMatch
          ? `已批量导入 ${res.imported.length} 部游戏，自动扫描存档并同步封面...`
          : `已批量导入 ${res.imported.length} 部游戏，已启用存档守护`,
        'success'
      )
      onClose()
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
      <LiquidGlass
        variant="sheet"
        radius={24}
        chromatic={false}
        className="max-h-[86vh] w-full max-w-4xl"
      >
        <div className="flex max-h-[86vh] flex-col">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-[var(--separator)] px-6 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--ink)]">
                <FolderSearch className="h-4 w-4 text-[var(--accent)]" />
                <span>批量扫描本地目录 · 离线引擎指纹筛选</span>
              </div>
              <p className="mt-1 truncate text-[12px] text-[var(--ink-secondary)]">
                {scanResult.rootDir}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handlePickNewRoot()}
                disabled={rescanning || importing}
                className="apple-btn-subtle flex items-center gap-1 rounded-full px-3 py-1.5 text-[12px] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? 'animate-spin' : ''}`} />
                <span>切换目录</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--separator)] px-6 py-3">
            <LiquidSegmented
              floating={false}
              size="sm"
              value={tab}
              onChange={setTab}
              options={[
                { value: 'all', label: `全部 (${counts.all})` },
                { value: 'galgame', label: `推荐 Galgame (${counts.galgame})` },
                { value: 'other', label: `其他 (${counts.other})` },
                { value: 'imported', label: `已在库 (${counts.imported})` }
              ]}
            />

            <div className="flex items-center gap-1.5 text-[12px]">
              <button
                type="button"
                onClick={selectOnlyGalgame}
                className="apple-btn-subtle rounded-full px-3 py-1 text-[var(--accent)]"
              >
                仅选 Galgame
              </button>
              <button
                type="button"
                onClick={selectAllUnimported}
                className="apple-btn-subtle rounded-full px-3 py-1"
              >
                全选未入库
              </button>
              <button
                type="button"
                onClick={clearSelection}
                className="rounded-full px-2.5 py-1 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)]"
              >
                清空
              </button>
            </div>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto p-5">
            {visible.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[var(--ink-secondary)]">
                {counts.all === 0
                  ? '该目录下未扫描到包含可执行文件的游戏目录，请检查所选路径。'
                  : '当前分类下没有匹配条目。'}
              </div>
            ) : (
              <div className="apple-list-group apple-row-divider rounded-[16px]">
                {visible.map((c) => {
                  const checked = selectedIds.has(c.id)
                  const badge = getEngineBadge(c)
                  return (
                    <label
                      key={c.id}
                      onClick={() => toggleItem(c)}
                      className={`flex cursor-pointer items-start gap-3 px-4 py-3 transition ${
                        c.alreadyImported
                          ? 'cursor-not-allowed opacity-50'
                          : checked
                            ? 'bg-[var(--accent-soft)]'
                            : 'hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={c.alreadyImported}
                        onChange={() => {}}
                        className="mt-1 h-4 w-4 shrink-0 accent-[var(--accent)]"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-[13px] font-semibold text-[var(--ink)]">
                            {c.title}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.className}`}
                          >
                            <Cpu className="h-3 w-3" />
                            {badge.label}
                          </span>
                          {c.alreadyImported && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--guard-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--guard)]">
                              <CheckCircle2 className="h-3 w-3" />
                              已在库中
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-x-3 text-[11px] text-[var(--ink-secondary)]">
                          {c.reasons.map((r, i) => (
                            <span key={i}>• {r}</span>
                          ))}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-[var(--ink-tertiary)]">
                          {c.relativeDir}
                        </div>
                      </div>
                    </label>
                  )
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--separator)] px-6 py-4">
            <div className="flex items-center gap-2.5 text-[12px] text-[var(--ink-secondary)]">
              <LiquidSwitch accent="blue" checked={autoMatch} onChange={setAutoMatch} />
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>导入后自动联网识别封面并关联存档</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="apple-btn-subtle rounded-full px-4 py-2 text-[12px]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleImport()}
                disabled={selectedIds.size === 0 || importing}
                className="apple-btn-primary flex items-center gap-1.5 rounded-full px-5 py-2 text-[12px] disabled:opacity-45"
              >
                {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{importing ? '导入中...' : `批量导入 (${selectedIds.size})`}</span>
              </button>
            </div>
          </div>
        </div>
      </LiquidGlass>
    </div>
  )
}

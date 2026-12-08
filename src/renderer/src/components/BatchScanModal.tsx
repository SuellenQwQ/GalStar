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
      className: 'bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/30'
    }
  }
  if (c.category === 'galgame' && c.confidence === 'medium') {
    return {
      label: c.engine || '疑似 Galgame',
      className: 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/30'
    }
  }
  if (c.category === 'generic') {
    return {
      label: c.engine || '通用引擎',
      className: 'bg-slate-600/35 text-slate-300 ring-1 ring-white/10'
    }
  }
  return {
    label: '未知引擎 · 待确认',
    className: 'bg-slate-700/40 text-slate-400 ring-1 ring-white/10'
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

  const clearSelection = () => {
    setSelectedIds(new Set())
  }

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
          ? `已批量导入 ${res.imported.length} 部游戏，正在后台联网识别封面与简介...`
          : `已批量导入 ${res.imported.length} 部游戏`,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="glass-panel flex max-h-[88vh] w-full max-w-4xl flex-col rounded-2xl shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-base font-semibold text-white">
              <FolderSearch className="h-4 w-4 text-indigo-400" />
              <span>批量扫描本地目录 · 离线引擎指纹筛选</span>
            </div>
            <p className="mt-1 truncate text-xs text-slate-400">
              扫描根目录：<span className="text-slate-200">{scanResult.rootDir}</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => void handlePickNewRoot()}
              disabled={rescanning || importing}
              className="flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs text-slate-200 hover:bg-white/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rescanning ? 'animate-spin' : ''}`} />
              <span>切换目录</span>
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Filter tabs & quick select */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', `全部 (${counts.all})`],
                ['galgame', `推荐 Galgame (${counts.galgame})`],
                ['other', `通用引擎 / 待确认 (${counts.other})`],
                ['imported', `已在库中 (${counts.imported})`]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  tab === key
                    ? 'bg-indigo-500/25 text-indigo-300 ring-1 ring-indigo-400/40'
                    : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              onClick={selectOnlyGalgame}
              className="rounded-lg bg-indigo-500/15 px-2.5 py-1 text-indigo-300 hover:bg-indigo-500/25"
            >
              仅选 Galgame
            </button>
            <button
              onClick={selectAllUnimported}
              className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-300 hover:bg-white/15"
            >
              全选未入库
            </button>
            <button
              onClick={clearSelection}
              className="rounded-lg px-2 py-1 text-slate-400 hover:bg-white/10 hover:text-slate-200"
            >
              清空
            </button>
          </div>
        </div>

        {/* Candidate List */}
        <div className="flex-1 space-y-2 overflow-y-auto p-4">
          {visible.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              {counts.all === 0
                ? '该目录下未扫描到包含可执行文件的游戏目录，请检查所选路径。'
                : '当前分类下没有匹配条目。'}
            </div>
          ) : (
            visible.map((c) => {
              const checked = selectedIds.has(c.id)
              const badge = getEngineBadge(c)
              return (
                <label
                  key={c.id}
                  onClick={() => toggleItem(c)}
                  className={`glass-card flex cursor-pointer items-start gap-3 rounded-xl p-3 transition ${
                    c.alreadyImported
                      ? 'cursor-not-allowed opacity-55'
                      : checked
                        ? 'border-indigo-500/50 bg-indigo-500/10'
                        : 'hover:border-white/15'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={c.alreadyImported}
                    onChange={() => {}}
                    className="mt-1 h-4 w-4 shrink-0 accent-indigo-500"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">{c.title}</span>

                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${badge.className}`}
                      >
                        <Cpu className="h-3 w-3" />
                        {badge.label}
                      </span>

                      {c.category === 'galgame' && c.confidence === 'high' && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          高置信度
                        </span>
                      )}

                      {c.alreadyImported && (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          已在库中
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
                      {c.reasons.map((r, i) => (
                        <span key={i}>• {r}</span>
                      ))}
                    </div>

                    <div className="mt-1 truncate text-[11px] text-slate-500">
                      相对路径：{c.relativeDir}
                    </div>
                  </div>
                </label>
              )
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-5 py-3.5">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={autoMatch}
              onChange={(e) => setAutoMatch(e.target.checked)}
              className="h-4 w-4 accent-indigo-500"
            />
            <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
            <span>导入后自动联网识别并同步封面、背景图与作品简介</span>
          </label>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs text-slate-300 hover:bg-white/10"
            >
              取消
            </button>
            <button
              onClick={() => void handleImport()}
              disabled={selectedIds.size === 0 || importing}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>{importing ? '导入中...' : `批量导入已选 (${selectedIds.size})`}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

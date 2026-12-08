import { useState } from 'react'
import { Loader2, Search, Sparkles, X } from 'lucide-react'
import type { MetadataCandidate } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { errMsg } from '../utils/errors'

interface MetadataModalProps {
  gameId: string
  initialQuery: string
  onClose: () => void
  onApplied: () => void
}

export function MetadataModal({ gameId, initialQuery, onClose, onApplied }: MetadataModalProps) {
  const showToast = useAppStore((s) => s.showToast)
  const [query, setQuery] = useState(initialQuery)
  const [provider, setProvider] = useState<'all' | 'bangumi' | 'vndb'>('all')
  const [loading, setLoading] = useState(false)
  const [applyingId, setApplyingId] = useState<string | null>(null)
  const [results, setResults] = useState<MetadataCandidate[]>([])
  const [searched, setSearched] = useState(false)

  const handleSearch = async () => {
    if (!query.trim()) return
    setLoading(true)
    setSearched(true)
    try {
      const list = await window.galstar.searchMetadata(query.trim(), provider)
      setResults(list)
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setLoading(false)
    }
  }

  const handleApply = async (candidate: MetadataCandidate) => {
    const key = `${candidate.provider}:${candidate.externalId}`
    setApplyingId(key)
    try {
      await window.galstar.applyMetadata(gameId, candidate)
      showToast('元数据及封面已成功应用', 'success')
      onApplied()
      onClose()
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setApplyingId(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <Sparkles className="h-4 w-4 text-indigo-400" />
            <span>从 Bangumi / VNDB 刮削元数据</span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 p-4">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
            placeholder="输入游戏名称进行检索..."
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3.5 py-2 text-sm text-white outline-none focus:border-indigo-500"
          />
          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value as 'all' | 'bangumi' | 'vndb')}
            className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-sm text-slate-200 outline-none"
          >
            <option value="all">全部数据源</option>
            <option value="bangumi">Bangumi（中文优先）</option>
            <option value="vndb">VNDB（全库资料）</option>
          </select>
          <button
            onClick={() => void handleSearch()}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            <span>搜索</span>
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-sm text-slate-400">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-400" />
              正在检索 Bangumi / VNDB...
            </div>
          ) : results.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              {searched ? '未找到匹配的作品，请尝试精简关键词后重新搜索。' : '点击“搜索”开始查询候选作品。'}
            </div>
          ) : (
            results.map((item) => {
              const key = `${item.provider}:${item.externalId}`
              const busy = applyingId === key
              return (
                <div
                  key={key}
                  className="glass-card flex gap-4 rounded-xl p-3 transition hover:border-indigo-500/40"
                >
                  {item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      className="h-28 w-20 shrink-0 rounded-lg object-cover bg-slate-900"
                    />
                  ) : (
                    <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs text-slate-500">
                      无封面
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                          item.provider === 'bangumi'
                            ? 'bg-pink-500/20 text-pink-300'
                            : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {item.provider === 'bangumi' ? 'Bangumi' : 'VNDB'} #{item.externalId}
                      </span>
                      {item.nsfw && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[11px] text-rose-300">
                          NSFW
                        </span>
                      )}
                      {item.rating !== null && (
                        <span className="text-xs text-amber-300">★ {item.rating}</span>
                      )}
                    </div>

                    <div className="mt-1 truncate text-sm font-semibold text-white">{item.title}</div>
                    {item.originalTitle && item.originalTitle !== item.title && (
                      <div className="truncate text-xs text-slate-400">{item.originalTitle}</div>
                    )}
                    <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-400">
                      {item.developer && <span>开发商: {item.developer}</span>}
                      {item.releaseDate && <span>发售日: {item.releaseDate}</span>}
                    </div>
                    {item.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">{item.description}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center">
                    <button
                      onClick={() => void handleApply(item)}
                      disabled={Boolean(applyingId)}
                      className="rounded-xl bg-indigo-600/90 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      {busy ? '应用中...' : '应用此条'}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}

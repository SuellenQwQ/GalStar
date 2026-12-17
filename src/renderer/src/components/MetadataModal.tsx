import { useState } from 'react'
import { Loader2, Search, Sparkles, X } from 'lucide-react'
import type { MetadataCandidate } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { LiquidGlass } from './LiquidGlass'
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
      <LiquidGlass
        variant="sheet"
        radius={24}
        chromatic={false}
        className="max-h-[85vh] w-full max-w-3xl"
      >
        <div className="flex max-h-[85vh] flex-col">
          <div className="flex items-center justify-between border-b border-[var(--separator)] px-6 py-4">
            <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--ink)]">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
              <span>从 Bangumi / VNDB 刮削元数据</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-[var(--separator)] px-6 py-3.5">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleSearch()}
              placeholder="输入游戏名称进行检索..."
              className="apple-input min-w-0 flex-1 rounded-full px-4 py-2 text-[13px]"
            />
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'all' | 'bangumi' | 'vndb')}
              className="apple-input rounded-full px-3.5 py-2 text-[13px]"
            >
              <option value="all">全部数据源</option>
              <option value="bangumi">Bangumi（中文优先）</option>
              <option value="vndb">VNDB（全库资料）</option>
            </select>
            <button
              type="button"
              onClick={() => void handleSearch()}
              disabled={loading}
              className="apple-btn-primary flex items-center gap-1.5 rounded-full px-5 py-2 text-[13px] disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>搜索</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {loading ? (
              <div className="flex items-center justify-center py-12 text-[13px] text-[var(--ink-secondary)]">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-[var(--accent)]" />
                正在检索 Bangumi / VNDB...
              </div>
            ) : results.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[var(--ink-secondary)]">
                {searched ? '未找到匹配的作品，请尝试精简关键词后重试。' : '点击“搜索”查询候选作品。'}
              </div>
            ) : (
              <div className="apple-list-group apple-row-divider rounded-[16px]">
                {results.map((item) => {
                  const key = `${item.provider}:${item.externalId}`
                  const busy = applyingId === key
                  return (
                    <div key={key} className="flex gap-4 p-3.5">
                      {item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          className="h-24 w-18 shrink-0 rounded-[10px] bg-black/10 object-cover"
                        />
                      ) : (
                        <div className="flex h-24 w-18 shrink-0 items-center justify-center rounded-[10px] bg-[var(--surface-strong)] text-[11px] text-[var(--ink-tertiary)]">
                          无封面
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                            {item.provider === 'bangumi' ? 'Bangumi' : 'VNDB'} #{item.externalId}
                          </span>
                          {item.nsfw && (
                            <span className="rounded-full bg-[var(--danger-soft)] px-2 py-0.5 text-[10px] font-medium text-[var(--danger)]">
                              18+
                            </span>
                          )}
                          {item.rating !== null && (
                            <span className="text-[11px] font-medium text-[var(--warning)]">
                              ★ {item.rating}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 truncate text-[14px] font-semibold text-[var(--ink)]">
                          {item.title}
                        </div>
                        {item.originalTitle && item.originalTitle !== item.title && (
                          <div className="truncate text-[12px] text-[var(--ink-secondary)]">
                            {item.originalTitle}
                          </div>
                        )}
                        <div className="mt-1 flex flex-wrap gap-x-4 text-[11px] text-[var(--ink-tertiary)]">
                          {item.developer && <span>{item.developer}</span>}
                          {item.releaseDate && <span>{item.releaseDate}</span>}
                        </div>
                        {item.description && (
                          <p className="mt-1 line-clamp-2 text-[11px] text-[var(--ink-secondary)]">
                            {item.description}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center">
                        <button
                          type="button"
                          onClick={() => void handleApply(item)}
                          disabled={Boolean(applyingId)}
                          className="apple-btn-primary rounded-full px-4 py-2 text-[12px] disabled:opacity-50"
                        >
                          {busy ? '应用中...' : '应用'}
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </LiquidGlass>
    </div>
  )
}

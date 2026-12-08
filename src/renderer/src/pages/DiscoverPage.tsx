import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BookmarkPlus,
  Compass,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Magnet,
  Search
} from 'lucide-react'
import type { MetadataCandidate, SourceDownloadOption, SourceItem } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { WebLinkModal } from '../components/WebLinkModal'
import { errMsg } from '../utils/errors'

export function DiscoverPage() {
  const navigate = useNavigate()
  const sources = useAppStore((s) => s.sources)
  const refreshSources = useAppStore((s) => s.refreshSources)
  const refreshDownloads = useAppStore((s) => s.refreshDownloads)
  const refreshGames = useAppStore((s) => s.refreshGames)
  const showToast = useAppStore((s) => s.showToast)

  const [tab, setTab] = useState<'sources' | 'metadata'>('sources')
  const [query, setQuery] = useState('')
  const [selectedSourceId, setSelectedSourceId] = useState<string>('')
  const [sourceItems, setSourceItems] = useState<SourceItem[]>([])
  const [loadingSources, setLoadingSources] = useState(false)

  const [metaQuery, setMetaQuery] = useState('')
  const [metaResults, setMetaResults] = useState<MetadataCandidate[]>([])
  const [loadingMeta, setLoadingMeta] = useState(false)

  const [webModal, setWebModal] = useState<{ item: SourceItem; option: SourceDownloadOption } | null>(
    null
  )

  useEffect(() => {
    void refreshSources()
  }, [refreshSources])

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setLoadingSources(true)
      try {
        const items = await window.galstar.searchSourceItems(
          query,
          selectedSourceId || undefined
        )
        if (!cancelled) setSourceItems(items)
      } catch (err) {
        if (!cancelled) showToast(errMsg(err), 'error')
      } finally {
        if (!cancelled) setLoadingSources(false)
      }
    }, 300)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, selectedSourceId, sources, showToast])

  const handleDownloadOption = async (item: SourceItem, option: SourceDownloadOption) => {
    if (option.type === 'web') {
      setWebModal({ item, option })
      return
    }
    try {
      await window.galstar.createDownload({
        title: item.title,
        url: option.url,
        headers: option.headers,
        sourceId: item.sourceId,
        sourceItemId: item.id,
        vndbId: item.vndbId,
        bangumiId: item.bangumiId,
        extractPassword: option.password ?? null,
        autoExtract: true
      })
      await refreshDownloads()
      showToast(
        option.type === 'magnet' ? '已提交磁力任务' : `已加入下载队列: ${item.title}`,
        'success'
      )
      navigate('/downloads')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleAddSourceItemToWant = async (item: SourceItem) => {
    try {
      const game = await window.galstar.createGame({
        title: item.title,
        vndbId: item.vndbId,
        bangumiId: item.bangumiId,
        tags: item.tags,
        description: item.description,
        status: 'want'
      })
      if (item.vndbId || item.bangumiId) {
        try {
          const candidate = await window.galstar.fetchMetadataByIds(item.vndbId, item.bangumiId)
          if (candidate) {
            await window.galstar.applyMetadata(game.id, candidate)
          }
        } catch {
          // non-fatal
        }
      }
      await refreshGames()
      showToast(`已将“${item.title}”加入想玩`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleMetaSearch = async () => {
    if (!metaQuery.trim()) return
    setLoadingMeta(true)
    try {
      const res = await window.galstar.searchMetadata(metaQuery.trim(), 'all')
      setMetaResults(res)
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setLoadingMeta(false)
    }
  }

  const handleAddMetaToWant = async (candidate: MetadataCandidate) => {
    try {
      const game = await window.galstar.createGame({
        title: candidate.title,
        status: 'want'
      })
      await window.galstar.applyMetadata(game.id, candidate)
      await refreshGames()
      showToast(`已将“${candidate.title}”加入想玩并补全资料`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="app-drag flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-4 pl-6 pr-40">
        <div className="flex items-center gap-2">
          <Compass className="h-5 w-5 text-indigo-400" />
          <div>
            <h1 className="text-xl font-bold text-white">资源探索</h1>
            <p className="text-xs text-slate-400">全订阅源聚合检索与 Bangumi / VNDB 在线作品查询</p>
          </div>
        </div>

        <div className="flex rounded-xl border border-white/10 bg-slate-900/80 p-1">
          <button
            onClick={() => setTab('sources')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              tab === 'sources' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            订阅源资源
          </button>
          <button
            onClick={() => setTab('metadata')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              tab === 'metadata' ? 'bg-indigo-600 text-white' : 'text-slate-300 hover:text-white'
            }`}
          >
            在线数据库 (Bangumi / VNDB)
          </button>
        </div>
      </header>

      {tab === 'sources' ? (
        <>
          <div className="flex flex-wrap items-center gap-3 px-6 py-3">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索作品标题、别名或标签..."
                className="w-full rounded-xl border border-white/10 bg-slate-900/70 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>

            <select
              value={selectedSourceId}
              onChange={(e) => setSelectedSourceId(e.target.value)}
              className="rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs text-slate-200 outline-none"
            >
              <option value="">全部已启用订阅源</option>
              {sources
                .filter((s) => s.enabled)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.itemCount})
                  </option>
                ))}
            </select>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-6 pb-8">
            {loadingSources ? (
              <div className="flex items-center justify-center py-12 text-xs text-slate-400">
                <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-400" />
                正在检索订阅源...
              </div>
            ) : sourceItems.length === 0 ? (
              <div className="glass-card rounded-2xl p-10 text-center text-sm text-slate-400">
                未检索到匹配的订阅源条目。你可以前往“订阅源”页面导入更多 JSON 源，或切换到“在线数据库”查询。
              </div>
            ) : (
              sourceItems.map((item) => (
                <div key={item.id} className="glass-card flex flex-col gap-4 rounded-2xl p-4 sm:flex-row">
                  {item.coverUrl ? (
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      className="h-32 w-24 shrink-0 rounded-xl object-cover bg-slate-900"
                    />
                  ) : (
                    <div className="flex h-32 w-24 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-200 to-pink-100 text-2xl font-bold text-indigo-700/35 dark:from-indigo-900/50 dark:to-slate-900 dark:text-white/25">
                      {item.title.charAt(0)}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-semibold text-white">{item.title}</h3>
                        {item.aliases.length > 0 && (
                          <p className="text-xs text-slate-400">{item.aliases.join(' / ')}</p>
                        )}
                      </div>
                      <button
                        onClick={() => void handleAddSourceItemToWant(item)}
                        className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        <span>加入想玩</span>
                      </button>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      {item.sourceName && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-indigo-300">
                          {item.sourceName}
                        </span>
                      )}
                      {item.sizeText && <span>大小: {item.sizeText}</span>}
                      {item.vndbId && <span>VNDB: {item.vndbId}</span>}
                      {item.tags.map((t) => (
                        <span key={t} className="rounded bg-white/5 px-1.5 py-0.5">
                          {t}
                        </span>
                      ))}
                    </div>

                    {item.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-300">{item.description}</p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.downloads.map((opt, idx) => (
                        <button
                          key={idx}
                          onClick={() => void handleDownloadOption(item, opt)}
                          className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                            opt.type === 'direct'
                              ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                              : opt.type === 'magnet'
                                ? 'bg-amber-600/80 text-white hover:bg-amber-500'
                                : 'bg-white/10 text-slate-200 hover:bg-white/15'
                          }`}
                        >
                          {opt.type === 'direct' && <Download className="h-3.5 w-3.5" />}
                          {opt.type === 'magnet' && <Magnet className="h-3.5 w-3.5" />}
                          {opt.type === 'web' && <ExternalLink className="h-3.5 w-3.5" />}
                          <span>
                            {opt.label ||
                              (opt.type === 'direct'
                                ? '直链下载'
                                : opt.type === 'magnet'
                                  ? '磁力下载'
                                  : '打开链接')}
                          </span>
                          {opt.size && <span className="opacity-75">({opt.size})</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2 px-6 py-3">
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={metaQuery}
                onChange={(e) => setMetaQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void handleMetaSearch()}
                placeholder="输入作品名，同步检索 Bangumi 与 VNDB..."
                className="w-full rounded-xl border border-white/10 bg-slate-900/70 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>
            <button
              onClick={() => void handleMetaSearch()}
              disabled={loadingMeta}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {loadingMeta ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              <span>检索</span>
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-6 pb-8">
            {metaResults.length === 0 ? (
              <div className="glass-card rounded-2xl p-10 text-center text-xs text-slate-400">
                输入关键字并点击检索，可将作品资料一键加入本地“想玩”库。
              </div>
            ) : (
              metaResults.map((cand) => (
                <div
                  key={`${cand.provider}:${cand.externalId}`}
                  className="glass-card flex gap-4 rounded-2xl p-4"
                >
                  {cand.coverUrl ? (
                    <img
                      src={cand.coverUrl}
                      alt={cand.title}
                      className="h-28 w-20 shrink-0 rounded-lg object-cover bg-slate-900"
                    />
                  ) : (
                    <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs text-slate-500">
                      无封面
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                          cand.provider === 'bangumi'
                            ? 'bg-pink-500/20 text-pink-300'
                            : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {cand.provider === 'bangumi' ? 'Bangumi' : 'VNDB'} #{cand.externalId}
                      </span>
                      {cand.rating !== null && (
                        <span className="text-xs text-amber-300">★ {cand.rating}</span>
                      )}
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-white">{cand.title}</h3>
                    {cand.originalTitle && cand.originalTitle !== cand.title && (
                      <p className="text-xs text-slate-400">{cand.originalTitle}</p>
                    )}
                    <div className="mt-1 flex gap-3 text-xs text-slate-400">
                      {cand.developer && <span>{cand.developer}</span>}
                      {cand.releaseDate && <span>{cand.releaseDate}</span>}
                    </div>
                    {cand.description && (
                      <p className="mt-1.5 line-clamp-2 text-xs text-slate-300">{cand.description}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center">
                    <button
                      onClick={() => void handleAddMetaToWant(cand)}
                      className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>加入想玩</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {webModal && (
        <WebLinkModal
          item={webModal.item}
          option={webModal.option}
          onClose={() => setWebModal(null)}
        />
      )}
    </div>
  )
}

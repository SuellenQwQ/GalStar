import { useEffect, useState } from 'react'
import { Copy, FileJson, Link2, RefreshCw, Rss, Trash2 } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { formatDateTime } from '../utils/format'
import { errMsg } from '../utils/errors'

const GSP_EXAMPLE = `{
  "gsp": 1,
  "name": "示例资源订阅源",
  "homepage": "https://example.com",
  "description": "GalStar Source Protocol v1 标准格式示例",
  "items": [
    {
      "id": "game-001",
      "title": "作品中文名",
      "aliases": ["原名", "English Title"],
      "vndbId": "v17",
      "bangumiId": "13",
      "size": "3.2 GB",
      "tags": ["纯爱", "校园"],
      "downloads": [
        {
          "type": "direct",
          "label": "高速直链",
          "url": "https://cdn.example.com/game.7z",
          "password": "gal"
        },
        {
          "type": "web",
          "label": "网盘页面",
          "url": "https://pan.example.com/s/xxx",
          "extractCode": "1234",
          "password": "gal"
        }
      ]
    }
  ]
}`

export function SourcesPage() {
  const sources = useAppStore((s) => s.sources)
  const refreshSources = useAppStore((s) => s.refreshSources)
  const showToast = useAppStore((s) => s.showToast)

  const [url, setUrl] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    void refreshSources()
  }, [refreshSources])

  const handleImportUrl = async () => {
    if (!url.trim()) return
    setImporting(true)
    try {
      const s = await window.galstar.importSourceFromUrl(url.trim())
      setUrl('')
      await refreshSources()
      showToast(`已导入订阅源“${s.name}” (${s.itemCount} 条)`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setImporting(false)
    }
  }

  const handleImportFile = async () => {
    setImporting(true)
    try {
      const s = await window.galstar.importSourceFromFile()
      if (s) {
        await refreshSources()
        showToast(`已导入订阅源“${s.name}” (${s.itemCount} 条)`, 'success')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setImporting(false)
    }
  }

  const handleRefresh = async (id: string) => {
    setBusyId(id)
    try {
      const s = await window.galstar.refreshSource(id)
      await refreshSources()
      showToast(`已更新“${s.name}” (${s.itemCount} 条)`, 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBusyId(null)
    }
  }

  const handleToggle = async (id: string, enabled: boolean) => {
    try {
      await window.galstar.toggleSource(id, enabled)
      await refreshSources()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleDelete = async (id: string, name: string) => {
    if (!window.confirm(`确定移除订阅源“${name}”吗？`)) return
    try {
      await window.galstar.deleteSource(id)
      await refreshSources()
      showToast('已删除订阅源', 'info')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="app-drag border-b border-white/10 py-4 pl-6 pr-40">
        <div className="flex items-center gap-2">
          <Rss className="h-5 w-5 text-indigo-400" />
          <div>
            <h1 className="text-xl font-bold text-white">订阅源管理</h1>
            <p className="text-xs text-slate-400">
              导入与管理 GSP v1 / Hydra JSON 源，扩展资源搜索渠道
            </p>
          </div>
        </div>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto p-6 pb-10">
        {/* Import Box */}
        <section className="glass-card rounded-2xl p-4">
          <h2 className="mb-3 text-sm font-semibold text-white">导入订阅源</h2>
          <div className="flex flex-wrap gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void handleImportUrl()}
              placeholder="输入远程 JSON 订阅源 URL (https://.../source.json)"
              className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => void handleImportUrl()}
              disabled={!url.trim() || importing}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>从 URL 导入</span>
            </button>
            <button
              onClick={() => void handleImportFile()}
              disabled={importing}
              className="flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/15 disabled:opacity-50"
            >
              <FileJson className="h-3.5 w-3.5" />
              <span>导入本地 JSON 文件</span>
            </button>
          </div>
        </section>

        {/* Source List */}
        <section className="space-y-2.5">
          {sources.map((source) => (
            <div
              key={source.id}
              className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-white">{source.name}</span>
                  <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[10px] text-indigo-300">
                    {source.type === 'builtin' ? '内置' : source.type === 'url' ? '远程 URL' : '本地文件'}
                  </span>
                  <span className="text-xs text-slate-400">{source.itemCount} 条目</span>
                </div>
                {source.description && (
                  <p className="mt-1 text-xs text-slate-400">{source.description}</p>
                )}
                <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-slate-500">
                  <span className="truncate max-w-md">{source.urlOrPath}</span>
                  <span>上次同步: {formatDateTime(source.lastSyncedAt)}</span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={source.enabled}
                    onChange={(e) => void handleToggle(source.id, e.target.checked)}
                    className="h-4 w-4 accent-indigo-500"
                  />
                  <span>启用</span>
                </label>

                <button
                  onClick={() => void handleRefresh(source.id)}
                  disabled={busyId === source.id}
                  className="rounded-lg bg-white/10 p-2 text-slate-300 hover:bg-white/15"
                  title="刷新同步"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${busyId === source.id ? 'animate-spin' : ''}`}
                  />
                </button>

                {source.type !== 'builtin' && (
                  <button
                    onClick={() => void handleDelete(source.id, source.name)}
                    className="rounded-lg bg-white/10 p-2 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                    title="删除源"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>

        {/* GSP Protocol Spec */}
        <section className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">GSP v1 订阅源协议 &amp; Hydra 兼容说明</h2>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(GSP_EXAMPLE)
                showToast('已复制示例 JSON', 'success')
              }}
              className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-xs text-slate-200 hover:bg-white/15"
            >
              <Copy className="h-3 w-3" />
              <span>复制示例</span>
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            本软件不内置任何第三方站点（如 TouchGal 等）的爬虫抓取或登录/验证码绕过逻辑。你可以将任意站点或个人整理的资源清单封装为标准 JSON 文件导入使用；同时兼容 Hydra Launcher 的 <code className="text-indigo-300">downloads[].uris[]</code> 源格式。
          </p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-slate-950/90 p-3.5 text-[11px] leading-relaxed text-slate-300">
            {GSP_EXAMPLE}
          </pre>
        </section>
      </div>
    </div>
  )
}

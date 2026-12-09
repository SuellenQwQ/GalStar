import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Download,
  Globe,
  KeyRound,
  RotateCw,
  Star,
  X
} from 'lucide-react'
import type {
  BrowserBookmark,
  BrowserDownloadInterceptedEvent,
  BrowserState
} from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { errMsg } from '../utils/errors'

export function BrowserPage() {
  const navigate = useNavigate()
  const settings = useAppStore((s) => s.settings)
  const downloads = useAppStore((s) => s.downloads)
  const refreshSettings = useAppStore((s) => s.refreshSettings)
  const refreshDownloads = useAppStore((s) => s.refreshDownloads)
  const showToast = useAppStore((s) => s.showToast)

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const addressFocusedRef = useRef(false)

  const [browserState, setBrowserState] = useState<BrowserState>({
    url: 'https://itch.io/games/free/tag-visual-novel',
    title: '中转浏览器',
    canGoBack: false,
    canGoForward: false,
    isLoading: false,
    visible: true
  })
  const [addressInput, setAddressInput] = useState('https://itch.io/games/free/tag-visual-novel')
  const [presetPassword, setPresetPassword] = useState('')
  const [interceptBanner, setInterceptBanner] = useState<BrowserDownloadInterceptedEvent | null>(null)

  const bookmarks = settings?.browserBookmarks ?? []
  const activeCount = downloads.filter((d) =>
    ['queued', 'downloading', 'extracting', 'need_password'].includes(d.status)
  ).length

  const isBookmarked = bookmarks.some(
    (b) => b.url.replace(/\/+$/, '') === browserState.url.replace(/\/+$/, '')
  )

  const syncBounds = useCallback(() => {
    const el = viewportRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    void window.galstar.browserSetBounds({
      x: rect.left,
      y: rect.top,
      width: rect.width,
      height: rect.height
    })
  }, [])

  useEffect(() => {
    let active = true

    const initBrowser = async () => {
      try {
        const st = await window.galstar.browserGetState()
        if (!active) return
        setBrowserState(st)
        setAddressInput(st.url)
        syncBounds()
        await window.galstar.browserSetVisible(true)
      } catch (err) {
        if (active) showToast(errMsg(err), 'error')
      }
    }
    void initBrowser()

    const unsubState = window.galstar.onBrowserState((st) => {
      setBrowserState(st)
      if (!addressFocusedRef.current && st.url) {
        setAddressInput(st.url)
      }
    })

    const unsubDownload = window.galstar.onBrowserDownloadIntercepted((ev) => {
      setInterceptBanner(ev)
      void refreshDownloads()
    })

    const ro = new ResizeObserver(() => {
      syncBounds()
    })
    if (viewportRef.current) {
      ro.observe(viewportRef.current)
    }
    window.addEventListener('resize', syncBounds)

    return () => {
      active = false
      unsubState()
      unsubDownload()
      ro.disconnect()
      window.removeEventListener('resize', syncBounds)
      void window.galstar.browserSetVisible(false)
    }
  }, [syncBounds, refreshDownloads, showToast])

  // Re-sync bounds if intercept banner toggles height
  useEffect(() => {
    const timer = setTimeout(syncBounds, 20)
    return () => clearTimeout(timer)
  }, [interceptBanner, syncBounds])

  const handleNavigate = async (targetUrl?: string) => {
    const url = (targetUrl ?? addressInput).trim()
    if (!url) return
    try {
      await window.galstar.browserNavigate(url)
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handlePasswordChange = (val: string) => {
    setPresetPassword(val)
    void window.galstar.browserSetPresetPassword(val)
  }

  const handleToggleBookmark = async () => {
    const cleanUrl = browserState.url.trim()
    if (!cleanUrl) return
    try {
      let next: BrowserBookmark[]
      if (isBookmarked) {
        next = bookmarks.filter(
          (b) => b.url.replace(/\/+$/, '') !== cleanUrl.replace(/\/+$/, '')
        )
        showToast('已从常用书签移除', 'info')
      } else {
        const title =
          browserState.title.replace(/\s*[-|–—]\s*.*$/, '').trim() ||
          new URL(cleanUrl).hostname
        next = [
          ...bookmarks,
          { id: `bm-${Date.now()}`, title: title.slice(0, 24), url: cleanUrl }
        ]
        showToast(`已收藏书签: ${title}`, 'success')
      }
      await window.galstar.updateSettings({ browserBookmarks: next })
      await refreshSettings()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleRemoveBookmark = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    try {
      const next = bookmarks.filter((b) => b.id !== id)
      await window.galstar.updateSettings({ browserBookmarks: next })
      await refreshSettings()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* Top Toolbar */}
      <header className="glass-panel border-b border-white/10">
        <div className="app-drag flex items-center gap-2 py-2.5 pl-4 pr-40">
          <div className="flex items-center gap-1">
            <button
              onClick={() => void window.galstar.browserBack()}
              disabled={!browserState.canGoBack}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-35"
              title="后退"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              onClick={() => void window.galstar.browserForward()}
              disabled={!browserState.canGoForward}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 disabled:opacity-35"
              title="前进"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              onClick={() =>
                void (browserState.isLoading
                  ? window.galstar.browserStop()
                  : window.galstar.browserReload())
              }
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10"
              title={browserState.isLoading ? '停止加载' : '刷新页面'}
            >
              {browserState.isLoading ? (
                <X className="h-4 w-4" />
              ) : (
                <RotateCw className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="relative flex min-w-0 flex-1 items-center">
            <Globe className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-indigo-400" />
            <input
              value={addressInput}
              onFocus={() => {
                addressFocusedRef.current = true
              }}
              onBlur={() => {
                addressFocusedRef.current = false
              }}
              onChange={(e) => setAddressInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  void handleNavigate()
                }
              }}
              placeholder="输入任意资源站网址（如 touchgal / itch.io / 网盘页面），点击下载按钮将自动接管..."
              className="w-full rounded-xl border border-white/10 bg-slate-900/80 py-1.5 pl-8 pr-16 text-xs text-white outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => void handleNavigate()}
              className="absolute right-1.5 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-500"
            >
              前往
            </button>
          </div>

          <button
            onClick={() => void handleToggleBookmark()}
            className={`rounded-lg p-1.5 transition ${
              isBookmarked
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-slate-300 hover:bg-white/10'
            }`}
            title={isBookmarked ? '取消收藏此网址' : '收藏到常用书签栏'}
          >
            <Star className={`h-4 w-4 ${isBookmarked ? 'fill-current' : ''}`} />
          </button>

          <button
            onClick={() => navigate('/downloads')}
            className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/15"
            title="前往下载与解压队列"
          >
            <Download className="h-3.5 w-3.5 text-indigo-400" />
            <span>队列{activeCount > 0 ? ` (${activeCount})` : ''}</span>
          </button>
        </div>

        {/* Bookmarks & Preset Extract Password Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-4 py-1.5">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
            <Bookmark className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            {bookmarks.map((bm) => (
              <div
                key={bm.id}
                onClick={() => void handleNavigate(bm.url)}
                className="group flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-indigo-500/20 hover:text-indigo-200"
                title={bm.url}
              >
                <span>{bm.title}</span>
                <button
                  onClick={(e) => void handleRemoveBookmark(e, bm.id)}
                  className="hidden rounded p-0.5 hover:bg-white/15 group-hover:inline-flex"
                  title="删除书签"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5 text-amber-400" />
            <input
              value={presetPassword}
              onChange={(e) => handlePasswordChange(e.target.value)}
              placeholder="预设解压密码（可选）"
              className="w-40 rounded-lg border border-white/10 bg-slate-900/80 px-2.5 py-1 text-[11px] text-white outline-none focus:border-indigo-500"
              title="如果在网页看到了解压密码，可提前填在这里，下载完成后会自动使用它解压"
            />
            {presetPassword && (
              <button
                onClick={() => handlePasswordChange('')}
                className="rounded px-1.5 py-0.5 text-[11px] text-slate-400 hover:bg-white/10"
              >
                清空
              </button>
            )}
          </div>
        </div>

        {/* Inline Download Intercept Banner (never occluded by native WebContentsView) */}
        {interceptBanner && (
          <div className="flex items-center justify-between gap-3 border-t border-emerald-500/30 bg-emerald-500/15 px-4 py-2 text-xs text-emerald-300">
            <div className="flex min-w-0 items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span className="truncate">
                已嗅探并接管下载：<strong>{interceptBanner.filename}</strong>
                （下载完成后将自动解压并同步封面入库）
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                onClick={() => navigate('/downloads')}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-500"
              >
                查看下载进度
              </button>
              <button
                onClick={() => setInterceptBanner(null)}
                className="rounded p-1 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Native WebContentsView Mount Region */}
      <div
        ref={viewportRef}
        className="relative flex flex-1 items-center justify-center bg-slate-950/30 text-xs text-slate-400"
      >
        正在加载内置中转浏览器... 在页面中点击任何下载按钮或磁力链接，都会自动接管到 GalStar 下载解压流水线。
      </div>
    </div>
  )
}

import { NavLink } from 'react-router-dom'
import {
  Compass,
  Download,
  Gamepad2,
  Globe,
  Library,
  Monitor,
  Moon,
  Rss,
  Settings,
  Sparkles,
  Sun
} from 'lucide-react'
import type { ThemeMode } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'

export function Sidebar() {
  const downloads = useAppStore((s) => s.downloads)
  const runningGames = useAppStore((s) => s.runningGames)
  const themeMode = useAppStore((s) => s.themeMode)
  const setTheme = useAppStore((s) => s.setTheme)

  const activeDownloads = downloads.filter((d) =>
    ['queued', 'downloading', 'extracting', 'need_password'].includes(d.status)
  ).length

  const navItems = [
    { to: '/', label: '游戏库', icon: Library, end: true },
    { to: '/browser', label: '中转浏览器', icon: Globe },
    { to: '/discover', label: '资源探索', icon: Compass },
    {
      to: '/downloads',
      label: '下载队列',
      icon: Download,
      badge: activeDownloads > 0 ? activeDownloads : undefined
    },
    { to: '/sources', label: '订阅源', icon: Rss },
    { to: '/settings', label: '系统设置', icon: Settings }
  ]

  const themeOptions: Array<{ mode: ThemeMode; label: string; icon: typeof Sun }> = [
    { mode: 'light', label: '亮色', icon: Sun },
    { mode: 'dark', label: '暗色', icon: Moon },
    { mode: 'system', label: '系统', icon: Monitor }
  ]

  return (
    <aside className="glass-panel flex h-screen w-56 shrink-0 flex-col justify-between border-r border-white/10 p-4">
      <div>
        <div className="app-drag mb-6 flex items-center gap-2.5 px-2 pt-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-pink-500 shadow-lg shadow-indigo-500/25">
            <Sparkles className="keep-white h-5 w-5 text-white" />
          </div>
          <div>
            <div className="text-base font-bold tracking-wide text-white">GalStar</div>
            <div className="text-[11px] text-slate-400">资源中转 · 启动器</div>
          </div>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                    isActive
                      ? 'bg-indigo-500/20 text-indigo-300 shadow-inner ring-1 ring-indigo-400/30'
                      : 'text-slate-300 hover:bg-white/5 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-indigo-500 px-2 py-0.5 text-xs font-semibold text-white">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </div>

      <div className="space-y-2.5 border-t border-white/10 pt-3">
        {/* Quick Theme Switcher */}
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1 ring-1 ring-black/5 dark:ring-white/10">
          {themeOptions.map((opt) => {
            const Icon = opt.icon
            const active = themeMode === opt.mode
            return (
              <button
                key={opt.mode}
                onClick={() => void setTheme(opt.mode)}
                title={`切换为${opt.label}主题`}
                className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-medium transition ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{opt.label}</span>
              </button>
            )
          })}
        </div>

        {runningGames.length > 0 ? (
          <div className="rounded-xl bg-emerald-500/15 p-2.5 text-xs text-emerald-300 ring-1 ring-emerald-500/30">
            <div className="flex items-center gap-1.5 font-medium">
              <Gamepad2 className="h-3.5 w-3.5 animate-pulse" />
              <span>有 {runningGames.length} 款游戏运行中</span>
            </div>
          </div>
        ) : (
          <div className="px-2 text-xs text-slate-500">v0.1.3 · 纯本地桌面端</div>
        )}
      </div>
    </aside>
  )
}

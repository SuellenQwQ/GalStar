import type { ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  Gamepad2,
  Library,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun
} from 'lucide-react'
import type { ThemeMode } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { LiquidGlass } from './LiquidGlass'
import { LiquidSegmented } from './LiquidSegmented'

export function Sidebar() {
  const navigate = useNavigate()
  const games = useAppStore((s) => s.games)
  const runningGames = useAppStore((s) => s.runningGames)
  const themeMode = useAppStore((s) => s.themeMode)
  const setTheme = useAppStore((s) => s.setTheme)

  const protectedCount = games.filter((g) => g.autoBackupSave && Boolean(g.saveDir)).length

  const navItems = [
    {
      to: '/',
      label: '游戏库',
      icon: Library,
      end: true,
      badge: games.length > 0 ? games.length : undefined
    },
    {
      to: '/saves',
      label: '存档守护',
      icon: ShieldCheck,
      end: false,
      badge: protectedCount > 0 ? protectedCount : undefined
    },
    {
      to: '/settings',
      label: '系统设置',
      icon: Settings,
      end: false
    }
  ]

  const themeOptions: Array<{ value: ThemeMode; label: string; icon: ReactNode }> = [
    { value: 'light', label: '浅色', icon: <Sun className="h-3 w-3 shrink-0" /> },
    { value: 'dark', label: '深色', icon: <Moon className="h-3 w-3 shrink-0" /> },
    { value: 'system', label: '自动', icon: <Monitor className="h-3 w-3 shrink-0" /> }
  ]

  return (
    <aside className="fixed bottom-3 left-3 top-3 z-30 w-[228px]">
      <LiquidGlass variant="sidebar" radius={22} className="h-full w-full">
        <div className="flex h-full flex-col justify-between p-3">
          <div>
            {/* Brand Header (Window Draggable) */}
            <div className="app-drag mb-5 flex items-center gap-2.5 px-2 pt-1.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[var(--accent)] text-white shadow-[inset_0_0.5px_0_rgba(255,255,255,0.45),0_4px_12px_-3px_rgba(10,132,255,0.5)]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[15px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
                  GalStar
                </div>
                <div className="text-[11px] text-[var(--ink-tertiary)]">本地游戏库</div>
              </div>
            </div>

            <div className="mb-1.5 px-2.5 text-[11px] font-medium text-[var(--ink-tertiary)]">
              导航
            </div>

            {/* Native macOS Tahoe Sidebar Items */}
            <nav className="space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    style={({ isActive }) =>
                      isActive
                        ? {
                            backgroundColor: 'var(--sidebar-active-bg)',
                            boxShadow: 'var(--sidebar-active-shadow)'
                          }
                        : undefined
                    }
                    className={({ isActive }) =>
                      `flex items-center justify-between rounded-[11px] px-2.5 py-2 text-[13px] font-medium transition-all duration-200 ${
                        isActive
                          ? 'text-[var(--ink)]'
                          : 'text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className={`h-[16px] w-[16px] ${
                              isActive
                                ? item.to === '/saves'
                                  ? 'text-[var(--guard)]'
                                  : 'text-[var(--accent)]'
                                : 'text-[var(--ink-secondary)]'
                            }`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span className="tabular-nums text-[11px] text-[var(--ink-tertiary)]">
                            {item.badge}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                )
              })}
            </nav>
          </div>

          {/* Bottom Status & Theme Control */}
          <div className="space-y-2.5 border-t border-[var(--separator)] pt-3">
            {runningGames.length > 0 ? (
              <div className="flex items-center gap-2 rounded-[11px] bg-[var(--guard-soft)] px-2.5 py-2 text-[12px] font-medium text-[var(--guard)]">
                <Gamepad2 className="h-3.5 w-3.5 shrink-0 animate-pulse" />
                <span className="truncate">{runningGames.length} 款运行中 · 退出即存</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/saves')}
                className="flex w-full items-center justify-between rounded-[11px] px-2.5 py-1.5 text-left text-[12px] transition hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2 font-medium text-[var(--ink-secondary)]">
                  <ShieldCheck
                    className={`h-3.5 w-3.5 ${
                      protectedCount > 0 ? 'text-[var(--guard)]' : 'text-[var(--ink-tertiary)]'
                    }`}
                  />
                  <span>自动备份</span>
                </span>
                <span className="tabular-nums text-[11px] font-medium text-[var(--ink-tertiary)]">
                  已守护 {protectedCount}/{games.length}
                </span>
              </button>
            )}

            <LiquidSegmented
              floating={false}
              size="sm"
              options={themeOptions}
              value={themeMode}
              onChange={(mode) => void setTheme(mode)}
              className="w-full"
            />
          </div>
        </div>
      </LiquidGlass>
    </aside>
  )
}

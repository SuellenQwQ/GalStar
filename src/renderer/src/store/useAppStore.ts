import { create } from 'zustand'
import type { AppSettings, Game, RunningGameState, ThemeMode } from '../../../shared/types'

function computeResolvedTheme(mode: ThemeMode): 'dark' | 'light' {
  if (mode === 'system') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return mode
}

function applyThemeToDocument(mode: ThemeMode): 'dark' | 'light' {
  const resolved = computeResolvedTheme(mode)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  root.classList.toggle('light', resolved === 'light')
  return resolved
}

interface AppState {
  games: Game[]
  runningGames: RunningGameState[]
  settings: AppSettings | null
  themeMode: ThemeMode
  resolvedTheme: 'dark' | 'light'
  initialized: boolean
  toast: { message: string; type: 'info' | 'success' | 'error' } | null

  init: () => Promise<void>
  refreshGames: () => Promise<void>
  refreshSettings: () => Promise<void>
  setTheme: (mode: ThemeMode) => Promise<void>
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void
  clearToast: () => void
}

let eventsBound = false
let toastTimer: ReturnType<typeof setTimeout> | null = null

export const useAppStore = create<AppState>((set, get) => ({
  games: [],
  runningGames: [],
  settings: null,
  themeMode: 'dark',
  resolvedTheme: 'dark',
  initialized: false,
  toast: null,

  showToast: (message, type = 'info') => {
    if (toastTimer) clearTimeout(toastTimer)
    set({ toast: { message, type } })
    toastTimer = setTimeout(() => {
      set({ toast: null })
    }, 3800)
  },

  clearToast: () => set({ toast: null }),

  refreshGames: async () => {
    const games = await window.galstar.listGames()
    set({ games })
  },

  refreshSettings: async () => {
    const settings = await window.galstar.getSettings()
    const mode: ThemeMode = settings.theme ?? 'dark'
    const resolved = applyThemeToDocument(mode)
    set({ settings, themeMode: mode, resolvedTheme: resolved })
  },

  setTheme: async (mode: ThemeMode) => {
    const resolved = applyThemeToDocument(mode)
    set((state) => ({
      themeMode: mode,
      resolvedTheme: resolved,
      settings: state.settings ? { ...state.settings, theme: mode } : state.settings
    }))
    await window.galstar.setWindowTheme(mode)
    const updated = await window.galstar.updateSettings({ theme: mode })
    set({ settings: updated })
  },

  init: async () => {
    const [games, runningGames, settings] = await Promise.all([
      window.galstar.listGames(),
      window.galstar.getRunningGames(),
      window.galstar.getSettings()
    ])
    const mode: ThemeMode = settings.theme ?? 'dark'
    const resolved = applyThemeToDocument(mode)
    await window.galstar.setWindowTheme(mode)

    set({
      games,
      runningGames,
      settings,
      themeMode: mode,
      resolvedTheme: resolved,
      initialized: true
    })

    if (!eventsBound) {
      eventsBound = true

      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      mediaQuery.addEventListener('change', () => {
        if (get().themeMode === 'system') {
          const nextResolved = applyThemeToDocument('system')
          set({ resolvedTheme: nextResolved })
        }
      })

      window.galstar.onGameStarted((running) => {
        set((state) => ({
          runningGames: [
            ...state.runningGames.filter((r) => r.gameId !== running.gameId),
            running
          ]
        }))
        if (running.preLaunchBackedUp) {
          get().showToast('已创建启动前自动安全备份', 'success')
        }
      })

      window.galstar.onGameStopped((stopped) => {
        set((state) => ({
          runningGames: state.runningGames.filter((r) => r.gameId !== stopped.gameId)
        }))
        void get().refreshGames()
        if (stopped.saveAutoDetected && stopped.autoBackedUp) {
          get().showToast('游戏已退出，已智能发现存档目录并自动完成备份', 'success')
        } else if (stopped.autoBackedUp) {
          get().showToast('游戏已退出，游玩时长已记录并自动备份存档', 'success')
        } else if (stopped.backupSkippedUnchanged) {
          get().showToast('游戏已退出，游玩时长已记录（存档未变动，跳过重复备份）', 'info')
        } else {
          get().showToast('游戏已退出，游玩时长已记录', 'success')
        }
      })

      window.galstar.onGamesUpdated(() => {
        void get().refreshGames()
      })

      window.galstar.onAutoMatchDone((ev) => {
        void get().refreshGames()
        get().showToast(ev.message, ev.matched ? 'success' : 'info')
      })
    }
  }
}))

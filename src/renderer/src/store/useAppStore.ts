import { create } from 'zustand'
import type {
  AppSettings,
  DownloadProgressEvent,
  DownloadTask,
  Game,
  RunningGameState,
  Source,
  ThemeMode
} from '../../../shared/types'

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
  downloads: DownloadTask[]
  sources: Source[]
  settings: AppSettings | null
  themeMode: ThemeMode
  resolvedTheme: 'dark' | 'light'
  initialized: boolean
  toast: { message: string; type: 'info' | 'success' | 'error' } | null

  init: () => Promise<void>
  refreshGames: () => Promise<void>
  refreshDownloads: () => Promise<void>
  refreshSources: () => Promise<void>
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
  downloads: [],
  sources: [],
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
    }, 3500)
  },

  clearToast: () => set({ toast: null }),

  refreshGames: async () => {
    const games = await window.galstar.listGames()
    set({ games })
  },

  refreshDownloads: async () => {
    const downloads = await window.galstar.listDownloads()
    set({ downloads })
  },

  refreshSources: async () => {
    const sources = await window.galstar.listSources()
    set({ sources })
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
    const [games, runningGames, downloads, sources, settings] = await Promise.all([
      window.galstar.listGames(),
      window.galstar.getRunningGames(),
      window.galstar.listDownloads(),
      window.galstar.listSources(),
      window.galstar.getSettings()
    ])
    const mode: ThemeMode = settings.theme ?? 'dark'
    const resolved = applyThemeToDocument(mode)
    await window.galstar.setWindowTheme(mode)

    set({
      games,
      runningGames,
      downloads,
      sources,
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

      window.galstar.onDownloadProgress((ev: DownloadProgressEvent) => {
        const exists = get().downloads.some((d) => d.id === ev.taskId)
        if (!exists) {
          void get().refreshDownloads()
        } else {
          set((state) => ({
            downloads: state.downloads.map((d) =>
              d.id === ev.taskId
                ? {
                    ...d,
                    status: ev.status,
                    downloadedBytes: ev.downloadedBytes,
                    totalBytes: ev.totalBytes,
                    speedBytesPerSec: ev.speedBytesPerSec,
                    etaSeconds: ev.etaSeconds,
                    errorMessage: ev.errorMessage ?? null,
                    gameId: ev.gameId ?? d.gameId,
                    filePath: ev.filePath ?? d.filePath,
                    extractDir: ev.extractDir ?? d.extractDir
                  }
                : d
            )
          }))
        }

        if (ev.status === 'extracted') {
          void get().refreshGames()
          get().showToast('压缩包已自动解压并加入游戏库', 'success')
        } else if (ev.status === 'need_password') {
          get().showToast('压缩包需要输入解压密码，请前往下载队列处理', 'info')
        }
      })

      window.galstar.onGameStarted((running) => {
        set((state) => ({
          runningGames: [
            ...state.runningGames.filter((r) => r.gameId !== running.gameId),
            running
          ]
        }))
      })

      window.galstar.onGameStopped((stopped) => {
        set((state) => ({
          runningGames: state.runningGames.filter((r) => r.gameId !== stopped.gameId)
        }))
        void get().refreshGames()
        get().showToast(
          stopped.autoBackedUp
            ? '游戏已退出，时长已记录并自动备份存档'
            : '游戏已退出，游玩时长已记录',
          'success'
        )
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

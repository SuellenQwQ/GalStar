import { useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Sidebar } from './components/Sidebar'
import { LibraryPage } from './pages/LibraryPage'
import { GameDetailPage } from './pages/GameDetailPage'
import { BrowserPage } from './pages/BrowserPage'
import { DiscoverPage } from './pages/DiscoverPage'
import { DownloadsPage } from './pages/DownloadsPage'
import { SourcesPage } from './pages/SourcesPage'
import { SettingsPage } from './pages/SettingsPage'
import { useAppStore } from './store/useAppStore'

export function App() {
  const init = useAppStore((s) => s.init)
  const toast = useAppStore((s) => s.toast)
  const clearToast = useAppStore((s) => s.clearToast)

  useEffect(() => {
    void init()
  }, [init])

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <Sidebar />

      <main className="relative flex-1 overflow-hidden">
        {/* Top edge drag strip so window remains draggable even on scrolled detail views */}
        <div className="app-drag fixed left-56 right-36 top-0 z-30 h-3" />
        <Routes>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/game/:id" element={<GameDetailPage />} />
          <Route path="/browser" element={<BrowserPage />} />
          <Route path="/discover" element={<DiscoverPage />} />
          <Route path="/downloads" element={<DownloadsPage />} />
          <Route path="/sources" element={<SourcesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>

        {toast && (
          <div
            onClick={clearToast}
            className={`fixed bottom-5 right-5 z-50 cursor-pointer rounded-xl px-4 py-3 text-xs font-medium shadow-2xl backdrop-blur-md transition ${
              toast.type === 'error'
                ? 'bg-rose-600/90 text-white ring-1 ring-rose-400/50'
                : toast.type === 'success'
                  ? 'bg-emerald-600/90 text-white ring-1 ring-emerald-400/50'
                  : 'bg-white/95 text-slate-800 ring-1 ring-slate-900/10 dark:bg-slate-800/95 dark:text-slate-100 dark:ring-white/15'
            }`}
          >
            {toast.message}
          </div>
        )}
      </main>
    </div>
  )
}

export default App

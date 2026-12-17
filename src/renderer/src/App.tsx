import { useEffect } from 'react'
import { Route, Routes } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { Sidebar } from './components/Sidebar'
import { LiquidGlass } from './components/LiquidGlass'
import { LibraryPage } from './pages/LibraryPage'
import { GameDetailPage } from './pages/GameDetailPage'
import { SavesPage } from './pages/SavesPage'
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
    <div className="relative h-screen w-screen overflow-hidden bg-[var(--canvas)] text-[var(--ink)]">
      {/* Full-width top window drag strip clearing native Windows titleBarOverlay on the right */}
      <div className="app-drag fixed left-0 right-[142px] top-0 z-20 h-11" />

      {/* Full-bleed content canvas: artwork & scroll regions flow seamlessly beneath floating Liquid Glass chrome */}
      <main className="relative h-full w-full overflow-hidden">
        <Routes>
          <Route path="/" element={<LibraryPage />} />
          <Route path="/saves" element={<SavesPage />} />
          <Route path="/game/:id" element={<GameDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>

      {/* Floating Apple Liquid Glass Sidebar */}
      <Sidebar />

      {/* Floating Optical Liquid Glass Toast Notification */}
      {toast && (
        <div
          onClick={clearToast}
          className="fixed bottom-5 right-5 z-50 max-w-md cursor-pointer"
        >
          <LiquidGlass variant="pill" radius={999} interactive className="px-4 py-2.5">
            <div className="flex items-center gap-2.5 text-[12px] font-medium text-[var(--ink)]">
              {toast.type === 'error' ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger)]" />
              ) : toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--guard)]" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              )}
              <span className="leading-snug">{toast.message}</span>
            </div>
          </LiquidGlass>
        </div>
      )}
    </div>
  )
}

export default App

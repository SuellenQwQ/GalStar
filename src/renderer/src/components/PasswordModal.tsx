import { useState } from 'react'
import { KeyRound, Loader2, X } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
import { LiquidGlass } from './LiquidGlass'
import { errMsg } from '../utils/errors'

interface PasswordModalProps {
  filePath: string
  title: string
  onClose: () => void
  onImported: (gameId: string) => void
}

export function PasswordModal({ filePath, title, onClose, onImported }: PasswordModalProps) {
  const showToast = useAppStore((s) => s.showToast)
  const refreshGames = useAppStore((s) => s.refreshGames)
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (!password) return
    setSubmitting(true)
    try {
      const res = await window.galstar.importLocalArchive(filePath, title, password)
      if (res.status === 'imported') {
        await refreshGames()
        showToast(`已解压并导入: ${res.game.title}，正在自动同步封面...`, 'success')
        onClose()
        onImported(res.game.id)
      } else if (res.status === 'need_password') {
        showToast('解压密码不正确，请重试', 'error')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm">
      <LiquidGlass variant="sheet" radius={24} chromatic={false} className="w-full max-w-md">
        <div className="p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-[15px] font-semibold text-[var(--ink)]">
              <KeyRound className="h-4 w-4 text-[var(--warning)]" />
              <span>输入压缩包解压密码</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
            压缩包 <span className="font-medium text-[var(--ink)]">{title}</span>{' '}
            已加密（且未命中常用密码本），请输入解压密码继续自动解压入库。
          </p>

          <input
            type="text"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void handleSubmit()}
            placeholder="请输入解压密码..."
            className="apple-input mt-4 w-full rounded-[12px] px-3.5 py-2.5 text-[13px]"
          />

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="apple-btn-subtle rounded-full px-4 py-2 text-[12px]"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={!password || submitting}
              className="apple-btn-primary flex items-center gap-1.5 rounded-full px-5 py-2 text-[12px] disabled:opacity-45"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>确认解压</span>
            </button>
          </div>
        </div>
      </LiquidGlass>
    </div>
  )
}

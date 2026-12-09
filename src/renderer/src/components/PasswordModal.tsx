import { useState } from 'react'
import { KeyRound, Loader2, X } from 'lucide-react'
import { useAppStore } from '../store/useAppStore'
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-md rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-semibold text-white">
            <KeyRound className="h-4 w-4 text-amber-400" />
            <span>输入压缩包解压密码</span>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-400">
          压缩包 <span className="text-slate-200">{title}</span> 已加密（且未命中设置中的常用密码本），请输入解压密码继续自动解压入库。
        </p>

        <input
          type="text"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void handleSubmit()}
          placeholder="请输入解压密码..."
          className="mt-4 w-full rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
        />

        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-xl px-4 py-2 text-xs text-slate-300 hover:bg-white/10"
          >
            取消
          </button>
          <button
            onClick={() => void handleSubmit()}
            disabled={!password || submitting}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>确认解压</span>
          </button>
        </div>
      </div>
    </div>
  )
}

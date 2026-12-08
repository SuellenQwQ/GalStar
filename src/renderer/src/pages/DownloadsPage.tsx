import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Download,
  FolderArchive,
  FolderOpen,
  Gamepad2,
  KeyRound,
  Pause,
  Play,
  Plus,
  RotateCw,
  Trash2,
  XCircle
} from 'lucide-react'
import type { DownloadStatus, DownloadTask } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { PasswordModal } from '../components/PasswordModal'
import { DOWNLOAD_STATUS_LABELS, formatBytes, formatEta } from '../utils/format'
import { errMsg } from '../utils/errors'

const STATUS_BADGE_CLASS: Record<DownloadStatus, string> = {
  queued: 'bg-slate-500/20 text-slate-300',
  downloading: 'bg-indigo-500/25 text-indigo-300',
  paused: 'bg-amber-500/20 text-amber-300',
  completed: 'bg-emerald-500/20 text-emerald-300',
  extracting: 'bg-cyan-500/25 text-cyan-300',
  need_password: 'bg-rose-500/25 text-rose-300',
  extracted: 'bg-emerald-500/25 text-emerald-300',
  failed: 'bg-rose-500/25 text-rose-300',
  cancelled: 'bg-slate-600/25 text-slate-400'
}

export function DownloadsPage() {
  const navigate = useNavigate()
  const downloads = useAppStore((s) => s.downloads)
  const refreshDownloads = useAppStore((s) => s.refreshDownloads)
  const showToast = useAppStore((s) => s.showToast)

  const [showNewForm, setShowNewForm] = useState(false)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [password, setPassword] = useState('')
  const [passwordTask, setPasswordTask] = useState<DownloadTask | null>(null)

  const handleCreateTask = async () => {
    if (!url.trim()) return
    const derivedTitle =
      title.trim() ||
      url
        .trim()
        .split('/')
        .pop()
        ?.split('?')[0]
        ?.replace(/\.(?:zip|7z|rar)$/i, '') ||
      '未命名资源'
    try {
      await window.galstar.createDownload({
        title: derivedTitle,
        url: url.trim(),
        extractPassword: password.trim() || null,
        autoExtract: true
      })
      setUrl('')
      setTitle('')
      setPassword('')
      setShowNewForm(false)
      await refreshDownloads()
      showToast('下载任务已创建', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleImportArchive = async () => {
    try {
      const task = await window.galstar.importLocalArchive()
      if (task) {
        await refreshDownloads()
        showToast('已开始解压本地压缩包', 'success')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const runAction = async (fn: () => Promise<void>) => {
    try {
      await fn()
      await refreshDownloads()
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="app-drag flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-4 pl-6 pr-40">
        <div className="flex items-center gap-2">
          <Download className="h-5 w-5 text-indigo-400" />
          <div>
            <h1 className="text-xl font-bold text-white">下载与解压队列</h1>
            <p className="text-xs text-slate-400">支持断点续传、分卷密码自动解压与入库</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNewForm((v) => !v)}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>粘贴直链新建任务</span>
          </button>
          <button
            onClick={() => void handleImportArchive()}
            className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/15"
          >
            <FolderArchive className="h-3.5 w-3.5" />
            <span>导入本地压缩包</span>
          </button>
        </div>
      </header>

      {showNewForm && (
        <div className="border-b border-white/10 bg-slate-900/60 px-6 py-4">
          <div className="grid gap-2.5 sm:grid-cols-3">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="下载直链或磁力链接 (https://... / magnet:...)"
              className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500 sm:col-span-2"
            />
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="作品名称（可选）"
              className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="解压密码（可选）"
              className="w-64 rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
            <button
              onClick={() => void handleCreateTask()}
              disabled={!url.trim()}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              开始下载
            </button>
            <button
              onClick={() => setShowNewForm(false)}
              className="rounded-xl px-3 py-2 text-xs text-slate-400 hover:bg-white/10"
            >
              取消
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto px-6 py-4 pb-10">
        {downloads.length === 0 ? (
          <div className="glass-card mt-6 rounded-2xl p-12 text-center text-sm text-slate-400">
            暂无下载或解压任务
          </div>
        ) : (
          downloads.map((task) => {
            const percent =
              task.totalBytes > 0
                ? Math.min(100, Math.round((task.downloadedBytes / task.totalBytes) * 100))
                : task.status === 'completed' || task.status === 'extracted'
                  ? 100
                  : 0

            return (
              <div key={task.id} className="glass-card rounded-2xl p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-white">{task.title}</span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          STATUS_BADGE_CLASS[task.status]
                        }`}
                      >
                        {DOWNLOAD_STATUS_LABELS[task.status]}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                        {task.engine}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-slate-500">{task.url}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {task.status === 'downloading' && (
                      <button
                        onClick={() => void runAction(() => window.galstar.pauseDownload(task.id))}
                        className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-white/15"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        <span>暂停</span>
                      </button>
                    )}

                    {(task.status === 'paused' || task.status === 'queued') && (
                      <button
                        onClick={() => void runAction(() => window.galstar.resumeDownload(task.id))}
                        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs text-white hover:bg-indigo-500"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>继续</span>
                      </button>
                    )}

                    {task.status === 'need_password' && (
                      <button
                        onClick={() => setPasswordTask(task)}
                        className="flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-medium text-slate-950 hover:bg-amber-400"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>输入密码</span>
                      </button>
                    )}

                    {(task.status === 'failed' || task.status === 'cancelled') && (
                      <button
                        onClick={() => void runAction(() => window.galstar.retryDownload(task.id))}
                        className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs text-white hover:bg-indigo-500"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        <span>重试</span>
                      </button>
                    )}

                    {task.gameId && (
                      <button
                        onClick={() => navigate(`/game/${task.gameId}`)}
                        className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
                      >
                        <Gamepad2 className="h-3.5 w-3.5" />
                        <span>查看游戏</span>
                      </button>
                    )}

                    {task.extractDir && (
                      <button
                        onClick={() => void window.galstar.openPath(task.extractDir!)}
                        className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-white/15"
                        title="打开解压目录"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {['downloading', 'queued', 'paused'].includes(task.status) && (
                      <button
                        onClick={() => void runAction(() => window.galstar.cancelDownload(task.id))}
                        className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-rose-500/20 hover:text-rose-300"
                        title="取消任务"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      onClick={() => void runAction(() => window.galstar.deleteDownload(task.id))}
                      className="rounded-lg bg-white/10 p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                      title="移除记录"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-3">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full transition-all duration-300 ${
                        task.status === 'failed' || task.status === 'need_password'
                          ? 'bg-rose-500'
                          : task.status === 'extracted' || task.status === 'completed'
                            ? 'bg-emerald-500'
                            : 'bg-indigo-500'
                      }`}
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {formatBytes(task.downloadedBytes)}
                      {task.totalBytes > 0 ? ` / ${formatBytes(task.totalBytes)} (${percent}%)` : ''}
                    </span>
                    <div className="flex items-center gap-3">
                      {task.status === 'downloading' && (
                        <>
                          <span>{formatBytes(task.speedBytesPerSec)}/s</span>
                          <span>剩余 {formatEta(task.etaSeconds)}</span>
                        </>
                      )}
                      {task.errorMessage && (
                        <span className="text-rose-300">{task.errorMessage}</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })
        )}
      </div>

      {passwordTask && (
        <PasswordModal task={passwordTask} onClose={() => setPasswordTask(null)} />
      )}
    </div>
  )
}

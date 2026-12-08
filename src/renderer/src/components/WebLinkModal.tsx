import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy, Download, ExternalLink, FolderArchive, X } from 'lucide-react'
import type { SourceDownloadOption, SourceItem } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { errMsg } from '../utils/errors'

interface WebLinkModalProps {
  item: SourceItem
  option: SourceDownloadOption
  onClose: () => void
}

export function WebLinkModal({ item, option, onClose }: WebLinkModalProps) {
  const navigate = useNavigate()
  const showToast = useAppStore((s) => s.showToast)
  const refreshDownloads = useAppStore((s) => s.refreshDownloads)

  const [directUrl, setDirectUrl] = useState('')
  const [password, setPassword] = useState(option.password || '')
  const [busy, setBusy] = useState(false)

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      showToast(`已复制${label}: ${text}`, 'success')
    } catch {
      showToast('复制失败', 'error')
    }
  }

  const handleOpenExternal = async () => {
    try {
      await window.galstar.openExternal(option.url)
    } catch (err) {
      showToast(errMsg(err), 'error')
    }
  }

  const handleCreateDirect = async () => {
    if (!directUrl.trim()) return
    setBusy(true)
    try {
      await window.galstar.createDownload({
        title: item.title,
        url: directUrl.trim(),
        sourceId: item.sourceId,
        sourceItemId: item.id,
        vndbId: item.vndbId,
        bangumiId: item.bangumiId,
        extractPassword: password.trim() || null,
        autoExtract: true
      })
      await refreshDownloads()
      showToast('已创建下载任务', 'success')
      onClose()
      navigate('/downloads')
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleImportLocalArchive = async () => {
    setBusy(true)
    try {
      const task = await window.galstar.importLocalArchive(
        undefined,
        item.title,
        password.trim() || undefined
      )
      if (task) {
        await refreshDownloads()
        showToast('已开始解压本地压缩包', 'success')
        onClose()
        navigate('/downloads')
      }
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="glass-panel w-full max-w-lg rounded-2xl p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div>
            <h3 className="text-base font-semibold text-white">{item.title}</h3>
            <p className="text-xs text-slate-400">
              {option.label || '外部网页 / 网盘资源'} · 需在浏览器内获取真实文件或下载链接
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="rounded-xl bg-slate-900/70 p-3 text-xs">
            <div className="break-all text-slate-300">{option.url}</div>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                onClick={() => void handleOpenExternal()}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>在浏览器打开</span>
              </button>

              {option.extractCode && (
                <button
                  onClick={() => void copyText('提取码', option.extractCode!)}
                  className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-amber-300 hover:bg-white/15"
                >
                  <Copy className="h-3 w-3" />
                  <span>提取码: {option.extractCode}</span>
                </button>
              )}

              {option.password && (
                <button
                  onClick={() => void copyText('解压密码', option.password!)}
                  className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-emerald-300 hover:bg-white/15"
                >
                  <Copy className="h-3 w-3" />
                  <span>解压密码: {option.password}</span>
                </button>
              )}
            </div>
          </div>

          <div className="border-t border-white/10 pt-3">
            <label className="block text-xs font-medium text-slate-300">
              方式一：粘贴获取到的直链 / 磁力创建下载任务
            </label>
            <input
              value={directUrl}
              onChange={(e) => setDirectUrl(e.target.value)}
              placeholder="https://... 或 magnet:?xt=..."
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="解压密码（可选）"
              className="mt-2 w-full rounded-xl border border-white/10 bg-slate-900/90 px-3 py-2 text-xs text-white outline-none focus:border-indigo-500"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => void handleCreateDirect()}
                disabled={!directUrl.trim() || busy}
                className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>创建下载任务</span>
              </button>
              <button
                onClick={() => void handleImportLocalArchive()}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/15 disabled:opacity-50"
              >
                <FolderArchive className="h-3.5 w-3.5" />
                <span>方式二：导入已下载的本地压缩包</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { Monitor, Moon, Save, Settings, Sun } from 'lucide-react'
import type { AppSettings, ThemeMode } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { errMsg } from '../utils/errors'

export function SettingsPage() {
  const settings = useAppStore((s) => s.settings)
  const themeMode = useAppStore((s) => s.themeMode)
  const setTheme = useAppStore((s) => s.setTheme)
  const refreshSettings = useAppStore((s) => s.refreshSettings)
  const showToast = useAppStore((s) => s.showToast)

  const [form, setForm] = useState<AppSettings | null>(null)
  const [passwordsText, setPasswordsText] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    void refreshSettings()
  }, [refreshSettings])

  useEffect(() => {
    if (settings) {
      setForm(settings)
      setPasswordsText((settings.commonPasswords || []).join('\n'))
    }
  }, [settings])

  if (!form) {
    return <div className="p-8 text-xs text-slate-400">加载设置中...</div>
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const commonPasswords = passwordsText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)

      await window.galstar.updateSettings({
        ...form,
        maxConcurrentDownloads: Math.max(1, Number(form.maxConcurrentDownloads) || 3),
        maxAutoBackups: Math.max(1, Number(form.maxAutoBackups) || 10),
        commonPasswords
      })
      await refreshSettings()
      showToast('系统设置已保存', 'success')
    } catch (err) {
      showToast(errMsg(err), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <header className="app-drag flex items-center justify-between border-b border-white/10 py-4 pl-6 pr-40">
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-indigo-400" />
          <div>
            <h1 className="text-xl font-bold text-white">系统设置</h1>
            <p className="text-xs text-slate-400">目录路径、解压与转区工具、Aria2 及密码本配置</p>
          </div>
        </div>

        <button
          onClick={() => void handleSave()}
          disabled={saving}
          className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? '保存中...' : '保存设置'}</span>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-4xl space-y-5 p-6 pb-12">
        {/* Theme Appearance */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <div>
            <h2 className="text-sm font-semibold text-white">外观主题</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              实时切换暗色模式、亮色模式或自动跟随 Windows 系统主题（左侧导航栏底部也可一键切换）
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {(
              [
                { mode: 'light' as ThemeMode, title: '亮色模式', desc: '清爽明亮毛玻璃风格', icon: Sun },
                { mode: 'dark' as ThemeMode, title: '暗色模式', desc: '沉浸深邃夜间护眼风格', icon: Moon },
                { mode: 'system' as ThemeMode, title: '跟随系统', desc: '自动同步 Windows 明暗设置', icon: Monitor }
              ]
            ).map((opt) => {
              const Icon = opt.icon
              const active = themeMode === opt.mode
              return (
                <button
                  key={opt.mode}
                  type="button"
                  onClick={() => {
                    setForm({ ...form, theme: opt.mode })
                    void setTheme(opt.mode)
                  }}
                  className={`flex items-center gap-3 rounded-xl p-3.5 text-left transition ${
                    active
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-500/20'
                      : 'bg-white/5 text-slate-200 ring-1 ring-black/5 hover:bg-white/10 dark:ring-white/10'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold">{opt.title}</div>
                    <div className={`mt-0.5 text-[11px] ${active ? 'keep-light text-indigo-100' : 'text-slate-400'}`}>
                      {opt.desc}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </section>

        {/* Directories */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-white">路径配置</h2>
          <div>
            <label className="text-xs text-slate-400">默认下载目录</label>
            <div className="mt-1 flex gap-2">
              <input
                value={form.downloadDir}
                onChange={(e) => setForm({ ...form, downloadDir: e.target.value })}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickDirectory('选择默认下载目录')
                  if (p) setForm({ ...form, downloadDir: p })
                }}
                className="rounded-xl bg-white/10 px-3.5 py-2 text-xs text-slate-200 hover:bg-white/15"
              >
                浏览
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400">默认解压入库目录（游戏库目录）</label>
            <div className="mt-1 flex gap-2">
              <input
                value={form.libraryDir}
                onChange={(e) => setForm({ ...form, libraryDir: e.target.value })}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickDirectory('选择游戏库目录')
                  if (p) setForm({ ...form, libraryDir: p })
                }}
                className="rounded-xl bg-white/10 px-3.5 py-2 text-xs text-slate-200 hover:bg-white/15"
              >
                浏览
              </button>
            </div>
          </div>
        </section>

        {/* External tools */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-white">外部工具集成</h2>

          <div>
            <label className="text-xs text-slate-400">
              7-Zip 可执行文件路径（7z.exe）· 提示：内置 7za.exe 不支持 .rar 格式，如需解压 RAR 请指定系统安装的 7z.exe
            </label>
            <div className="mt-1 flex gap-2">
              <input
                value={form.sevenZipPath}
                onChange={(e) => setForm({ ...form, sevenZipPath: e.target.value })}
                placeholder="C:\Program Files\7-Zip\7z.exe"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickFile('选择 7z.exe', [
                    { name: '7-Zip', extensions: ['exe'] }
                  ])
                  if (p) setForm({ ...form, sevenZipPath: p })
                }}
                className="rounded-xl bg-white/10 px-3.5 py-2 text-xs text-slate-200 hover:bg-white/15"
              >
                浏览
              </button>
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400">
              Locale Emulator 路径（LEProc.exe）· 用于日区转区启动游戏
            </label>
            <div className="mt-1 flex gap-2">
              <input
                value={form.leProcPath}
                onChange={(e) => setForm({ ...form, leProcPath: e.target.value })}
                placeholder="C:\Program Files\Locale Emulator\LEProc.exe"
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
              <button
                onClick={async () => {
                  const p = await window.galstar.pickFile('选择 LEProc.exe', [
                    { name: 'LEProc', extensions: ['exe'] }
                  ])
                  if (p) setForm({ ...form, leProcPath: p })
                }}
                className="rounded-xl bg-white/10 px-3.5 py-2 text-xs text-slate-200 hover:bg-white/15"
              >
                浏览
              </button>
            </div>
          </div>
        </section>

        {/* Download & Aria2 */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-white">下载与 Aria2 RPC</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-slate-400">最大并发下载任务数</label>
              <input
                type="number"
                min={1}
                max={10}
                value={form.maxConcurrentDownloads}
                onChange={(e) =>
                  setForm({ ...form, maxConcurrentDownloads: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl bg-slate-900/60 px-3.5 py-2 text-xs text-slate-200">
              <span>解压成功后删除源压缩包</span>
              <input
                type="checkbox"
                checked={form.deleteArchiveAfterExtract}
                onChange={(e) =>
                  setForm({ ...form, deleteArchiveAfterExtract: e.target.checked })
                }
                className="h-4 w-4 accent-indigo-500"
              />
            </label>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-200">
            <span>启用 Aria2 RPC 下载引擎（用于磁力链接与外部高并发下载）</span>
            <input
              type="checkbox"
              checked={form.aria2Enabled}
              onChange={(e) => setForm({ ...form, aria2Enabled: e.target.checked })}
              className="h-4 w-4 accent-indigo-500"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-slate-400">Aria2 RPC 地址</label>
              <input
                value={form.aria2RpcUrl}
                onChange={(e) => setForm({ ...form, aria2RpcUrl: e.target.value })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400">Aria2 RPC Secret Token（可选）</label>
              <input
                type="password"
                value={form.aria2Secret}
                onChange={(e) => setForm({ ...form, aria2Secret: e.target.value })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
            </div>
          </div>
        </section>

        {/* Passwords & Privacy & Backups */}
        <section className="glass-card space-y-3 rounded-2xl p-5">
          <h2 className="text-sm font-semibold text-white">解压密码本 · 隐私与备份</h2>

          <div>
            <label className="text-xs text-slate-400">
              常用解压密码本（每行一个，自动解压时将依次尝试）
            </label>
            <textarea
              rows={4}
              value={passwordsText}
              onChange={(e) => setPasswordsText(e.target.value)}
              placeholder={'galstar\npassword123'}
              className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 p-3 text-xs text-white outline-none"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between rounded-xl bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-200">
              <span>对 NSFW 封面启用模糊遮罩（悬停显示）</span>
              <input
                type="checkbox"
                checked={form.nsfwBlur}
                onChange={(e) => setForm({ ...form, nsfwBlur: e.target.checked })}
                className="h-4 w-4 accent-indigo-500"
              />
            </label>

            <div>
              <label className="text-xs text-slate-400">单游戏保留最大自动备份数</label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.maxAutoBackups}
                onChange={(e) => setForm({ ...form, maxAutoBackups: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2 text-xs text-white outline-none"
              />
            </div>
          </div>
        </section>
      </div>
      </div>
    </div>
  )
}

import { useEffect, useState } from 'react'
import { FolderOpen, Monitor, Moon, Save, Sun } from 'lucide-react'
import type { AppSettings, ThemeMode } from '../../../shared/types'
import { useAppStore } from '../store/useAppStore'
import { LiquidGlass } from '../components/LiquidGlass'
import { LiquidSwitch } from '../components/LiquidSwitch'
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
    return (
      <div className="flex h-full items-center justify-center pl-[252px] text-[13px] text-[var(--ink-secondary)]">
        加载设置中...
      </div>
    )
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
    <div className="relative h-full w-full overflow-hidden">
      {/* Floating Apple Liquid Glass Save Pill */}
      <div className="pointer-events-none fixed left-[252px] right-[148px] top-3 z-30 flex items-center justify-end">
        <div className="pointer-events-auto">
          <LiquidGlass variant="pill" radius={999} interactive>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 text-[12px] font-semibold text-[var(--accent)] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? '保存中...' : '保存设置'}</span>
            </button>
          </LiquidGlass>
        </div>
      </div>

      {/* macOS Tahoe Inset Grouped System Settings */}
      <div className="h-full overflow-y-auto pl-[252px] pr-7 pt-[78px] pb-16">
        <div className="mx-auto max-w-3xl space-y-7">
          <div>
            <h1 className="text-[28px] font-bold tracking-[-0.03em] text-[var(--ink)]">系统设置</h1>
            <p className="mt-0.5 text-[13px] text-[var(--ink-secondary)]">
              外观主题、自动存档备份策略、目录与外部工具配置
            </p>
          </div>

          {/* Section 1: Appearance */}
          <div>
            <div className="mb-2 px-3 text-[12px] font-semibold text-[var(--ink-secondary)]">
              外观
            </div>
            <div className="apple-list-group rounded-[18px] p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                {(
                  [
                    {
                      mode: 'light' as ThemeMode,
                      title: '浅色',
                      desc: '洁净珠光白与通透玻璃',
                      icon: Sun,
                      previewBg: 'bg-[#f5f5f7]',
                      previewBar: 'bg-white/90 border-black/10'
                    },
                    {
                      mode: 'dark' as ThemeMode,
                      title: '深色',
                      desc: '深邃曜石黑与折光玻璃',
                      icon: Moon,
                      previewBg: 'bg-[#0b0b0e]',
                      previewBar: 'bg-white/15 border-white/20'
                    },
                    {
                      mode: 'system' as ThemeMode,
                      title: '自动',
                      desc: '跟随 Windows 外观切换',
                      icon: Monitor,
                      previewBg: 'bg-gradient-to-r from-[#f5f5f7] 50% to-[#0b0b0e] 50%',
                      previewBar: 'bg-white/30 border-white/30'
                    }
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
                      className={`group flex flex-col items-start rounded-[14px] p-3 text-left transition ${
                        active
                          ? 'ring-2 ring-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'ring-1 ring-[var(--separator)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      {/* Authentic macOS Mini Theme Preview */}
                      <div
                        className={`relative mb-3 h-14 w-full overflow-hidden rounded-[9px] border border-[var(--separator)] ${opt.previewBg}`}
                      >
                        <div
                          className={`absolute left-2 top-2 bottom-2 w-7 rounded-[5px] border ${opt.previewBar}`}
                        />
                        <div
                          className={`absolute left-11 right-2 top-2 h-3 rounded-full border ${opt.previewBar}`}
                        />
                      </div>

                      <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink)]">
                        <Icon className="h-3.5 w-3.5 text-[var(--accent)]" />
                        <span>{opt.title}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                        {opt.desc}
                      </div>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Section 2: Auto Save Backup */}
          <div>
            <div className="mb-2 flex items-center justify-between px-3">
              <span className="text-[12px] font-semibold text-[var(--ink-secondary)]">
                自动存档备份策略
              </span>
              <button
                type="button"
                onClick={() => void window.galstar.openBackupsFolder()}
                className="flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
              >
                <FolderOpen className="h-3 w-3" />
                <span>打开备份目录</span>
              </button>
            </div>

            <div className="apple-list-group apple-row-divider rounded-[18px]">
              <div className="p-4">
                <div className="text-[13px] font-medium text-[var(--ink)]">
                  快照存储路径（可设为网盘同步目录）
                </div>
                <div className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                  留空则存入应用默认 backups 目录；指向 OneDrive / 坚果云同步盘即可实现无感云备份
                </div>
                <div className="mt-2.5 flex gap-2">
                  <input
                    value={form.saveBackupsDir ?? ''}
                    onChange={(e) => setForm({ ...form, saveBackupsDir: e.target.value })}
                    placeholder="留空使用默认 userData\backups"
                    className="apple-input min-w-0 flex-1 rounded-[10px] px-3 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const p = await window.galstar.pickDirectory('选择存档备份存放目录')
                      if (p) setForm({ ...form, saveBackupsDir: p })
                    }}
                    className="apple-btn-subtle rounded-[10px] px-3.5 py-1.5 text-[12px]"
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    新导入游戏默认开启自动备份
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    导入即启用守护，退出游戏后自动保存进度快照
                  </div>
                </div>
                <LiquidSwitch
                  checked={form.defaultAutoBackupSave !== false}
                  onChange={(v) => setForm({ ...form, defaultAutoBackupSave: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    导入及退出时智能追踪存档目录
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    自动识别常见路径及游戏运行期间新写入的存档文件夹
                  </div>
                </div>
                <LiquidSwitch
                  checked={form.autoScanSaveOnImport !== false}
                  onChange={(v) => setForm({ ...form, autoScanSaveOnImport: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    启动游戏前自动备份一次
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    开玩前额外保留安全快照，彻底防止坏档或误删
                  </div>
                </div>
                <LiquidSwitch
                  checked={Boolean(form.backupBeforeLaunch)}
                  onChange={(v) => setForm({ ...form, backupBeforeLaunch: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    仅在存档有变动时创建备份
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    基于内容指纹比对去重，未保存新档时不重复占用空间
                  </div>
                </div>
                <LiquidSwitch
                  checked={form.skipUnchangedSaveBackup !== false}
                  onChange={(v) => setForm({ ...form, skipUnchangedSaveBackup: v })}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div>
                  <div className="text-[13px] font-medium text-[var(--ink)]">
                    单游戏最大自动快照保留份数
                  </div>
                  <div className="text-[11px] text-[var(--ink-secondary)]">
                    超出上限后自动清理最早的自动备份（手动快照不受影响）
                  </div>
                </div>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={form.maxAutoBackups}
                  onChange={(e) => setForm({ ...form, maxAutoBackups: Number(e.target.value) })}
                  className="apple-input w-20 rounded-[10px] px-3 py-1 text-center text-[13px] tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Library & Archives */}
          <div>
            <div className="mb-2 px-3 text-[12px] font-semibold text-[var(--ink-secondary)]">
              游戏库与压缩包
            </div>
            <div className="apple-list-group apple-row-divider rounded-[18px]">
              <div className="p-4">
                <div className="text-[13px] font-medium text-[var(--ink)]">默认压缩包解压目录</div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={form.libraryDir}
                    onChange={(e) => setForm({ ...form, libraryDir: e.target.value })}
                    className="apple-input min-w-0 flex-1 rounded-[10px] px-3 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const p = await window.galstar.pickDirectory('选择游戏库目录')
                      if (p) setForm({ ...form, libraryDir: p })
                    }}
                    className="apple-btn-subtle rounded-[10px] px-3.5 py-1.5 text-[12px]"
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <span className="text-[13px] font-medium text-[var(--ink)]">
                  解压入库成功后删除源压缩包（含分卷）
                </span>
                <LiquidSwitch
                  accent="blue"
                  checked={form.deleteArchiveAfterExtract}
                  onChange={(v) => setForm({ ...form, deleteArchiveAfterExtract: v })}
                />
              </div>
            </div>
          </div>

          {/* Section 4: Tools & Privacy */}
          <div>
            <div className="mb-2 px-3 text-[12px] font-semibold text-[var(--ink-secondary)]">
              外部工具与隐私
            </div>
            <div className="apple-list-group apple-row-divider rounded-[18px]">
              <div className="p-4">
                <div className="text-[13px] font-medium text-[var(--ink)]">7-Zip 路径 (7z.exe)</div>
                <div className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                  内置 7za.exe 不含 RAR 解码器，如需解压 .rar 请指定系统安装的 7z.exe
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={form.sevenZipPath}
                    onChange={(e) => setForm({ ...form, sevenZipPath: e.target.value })}
                    placeholder="C:\Program Files\7-Zip\7z.exe"
                    className="apple-input min-w-0 flex-1 rounded-[10px] px-3 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const p = await window.galstar.pickFile('选择 7z.exe', [
                        { name: '7-Zip', extensions: ['exe'] }
                      ])
                      if (p) setForm({ ...form, sevenZipPath: p })
                    }}
                    className="apple-btn-subtle rounded-[10px] px-3.5 py-1.5 text-[12px]"
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="p-4">
                <div className="text-[13px] font-medium text-[var(--ink)]">
                  Locale Emulator 路径 (LEProc.exe)
                </div>
                <div className="mt-2 flex gap-2">
                  <input
                    value={form.leProcPath}
                    onChange={(e) => setForm({ ...form, leProcPath: e.target.value })}
                    placeholder="C:\Program Files\Locale Emulator\LEProc.exe"
                    className="apple-input min-w-0 flex-1 rounded-[10px] px-3 py-1.5 text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const p = await window.galstar.pickFile('选择 LEProc.exe', [
                        { name: 'LEProc', extensions: ['exe'] }
                      ])
                      if (p) setForm({ ...form, leProcPath: p })
                    }}
                    className="apple-btn-subtle rounded-[10px] px-3.5 py-1.5 text-[12px]"
                  >
                    浏览
                  </button>
                </div>
              </div>

              <div className="p-4">
                <div className="text-[13px] font-medium text-[var(--ink)]">常用解压密码本</div>
                <div className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                  每行一个密码，导入加密压缩包时自动依次尝试
                </div>
                <textarea
                  rows={3}
                  value={passwordsText}
                  onChange={(e) => setPasswordsText(e.target.value)}
                  placeholder={'galstar\npassword123'}
                  className="apple-input mt-2 w-full rounded-[12px] p-3 text-[12px]"
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3.5">
                <span className="text-[13px] font-medium text-[var(--ink)]">
                  对 NSFW 封面启用模糊遮罩（悬停预览）
                </span>
                <LiquidSwitch
                  accent="blue"
                  checked={form.nsfwBlur}
                  onChange={(v) => setForm({ ...form, nsfwBlur: v })}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

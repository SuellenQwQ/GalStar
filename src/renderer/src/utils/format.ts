import type { DownloadStatus, GameStatus } from '../../../shared/types'

export function getMediaUrl(coverPath: string | null | undefined): string | null {
  if (!coverPath) return null
  if (/^https?:\/\//i.test(coverPath)) return coverPath
  const normalized = coverPath.replace(/\\/g, '/').replace(/^\/+/, '')
  return `galstar-media://local/${normalized}`
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  const val = bytes / Math.pow(1024, i)
  return `${val >= 100 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0 分钟'
  const hours = Math.floor(seconds / 3600)
  const mins = Math.floor((seconds % 3600) / 60)
  if (hours > 0) {
    return `${hours} 小时 ${mins} 分钟`
  }
  if (mins > 0) {
    return `${mins} 分钟`
  }
  return `${seconds} 秒`
}

export function formatEta(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || seconds < 0) return '--'
  if (seconds === 0) return '即将完成'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '从未'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

export const GAME_STATUS_LABELS: Record<GameStatus, string> = {
  want: '想玩',
  playing: '游玩中',
  completed: '已通关',
  on_hold: '搁置'
}

export const DOWNLOAD_STATUS_LABELS: Record<DownloadStatus, string> = {
  queued: '排队中',
  downloading: '下载中',
  paused: '已暂停',
  completed: '已完成',
  extracting: '解压中',
  need_password: '需要密码',
  extracted: '已解压入库',
  failed: '失败',
  cancelled: '已取消'
}

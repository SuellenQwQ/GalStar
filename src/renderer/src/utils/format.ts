import type { GameStatus } from '../../../shared/types'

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

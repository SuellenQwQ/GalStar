import type { Game } from '../../../shared/types'
import { getMediaUrl } from '../utils/format'

interface GameCoverProps {
  game: Pick<Game, 'title' | 'coverPath' | 'nsfw'>
  nsfwBlur: boolean
  className?: string
}

export function GameCover({ game, nsfwBlur, className = '' }: GameCoverProps) {
  const url = getMediaUrl(game.coverPath)
  const shouldBlur = Boolean(game.nsfw && nsfwBlur)
  const initial = (game.title || 'G').trim().charAt(0).toUpperCase()

  if (!url) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-slate-200 to-slate-300 dark:from-[#1e1e26] dark:to-[#131318] ${className}`}
      >
        <span className="select-none text-3xl font-semibold tracking-tight text-slate-500/45 dark:text-white/20">
          {initial}
        </span>
      </div>
    )
  }

  return (
    <div className={`relative overflow-hidden bg-black/5 dark:bg-white/5 ${className}`}>
      <img
        src={url}
        alt={game.title}
        loading="lazy"
        className={`h-full w-full object-cover transition-all duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] ${
          shouldBlur ? 'scale-105 blur-xl hover:scale-100 hover:blur-none' : ''
        }`}
      />
      {shouldBlur && (
        <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-md">
          18+
        </span>
      )}
    </div>
  )
}

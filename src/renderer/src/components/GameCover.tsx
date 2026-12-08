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
        className={`relative flex items-center justify-center overflow-hidden bg-gradient-to-br from-indigo-200 via-violet-100 to-pink-200 dark:from-indigo-900/70 dark:via-slate-900 dark:to-fuchsia-900/50 ${className}`}
      >
        <span className="select-none text-4xl font-bold tracking-wider text-indigo-700/35 dark:text-white/30">
          {initial}
        </span>
      </div>
    )
  }

  return (
    <div className={`relative overflow-hidden bg-slate-200 dark:bg-slate-900 ${className}`}>
      <img
        src={url}
        alt={game.title}
        loading="lazy"
        className={`h-full w-full object-cover transition-all duration-300 ${
          shouldBlur ? 'blur-lg scale-105 hover:blur-none hover:scale-100' : ''
        }`}
      />
      {shouldBlur && (
        <span className="keep-light pointer-events-none absolute bottom-2 right-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-rose-300">
          NSFW
        </span>
      )}
    </div>
  )
}

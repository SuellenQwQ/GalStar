import type { GalStarApi } from '../../shared/types'

declare global {
  interface Window {
    galstar: GalStarApi
  }
}

export {}

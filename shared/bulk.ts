import type { JobState } from './api'
import type { Settings } from './timeline'

export const MAX_BULK = 200

/** A video shape that suits the screen: tall for phones, portrait for tablets, wide for computers. */
export function fitScreen(screen: number): Pick<Settings, 'format'> & Partial<Pick<Settings, 'videoWidth' | 'videoHeight'>> {
  if (screen <= 500) return { format: '9x16' }
  if (screen <= 1000) return { format: 'custom', videoWidth: 1080, videoHeight: 1440 }
  return { format: '1080p' }
}

/** One set of settings, made to work for one of many pages and screens. */
export const bulkSettings = (s: Settings, screen: number, fit: boolean): Settings => ({
  ...s, screen, ...(fit ? fitScreen(screen) : {}),
  // Own stops belong to a single page.
  pauseMode: s.pauseMode === 'own' ? 'sections' : s.pauseMode,
})

/** Links pasted in any shape: one per line, or with spaces or commas between them. */
export const splitLinks = (text: string) => [...new Set(text.split(/\s+/).map((l) => l.replace(/^[,;"'<(]+|[,;"'>)]+$/g, '')).filter(Boolean))]

export interface BulkItem {
  url: string
  screen: number
  /** Video pixels */
  width: number
  height: number
  state: JobState
  /** File name in the folder, once it's saved. */
  name?: string
  /** Seconds of video. */
  duration?: number
}

export interface BulkState {
  id: string
  folder: string
  running: boolean
  fps: number
  /** The item being made, or -1. */
  at: number
  /** Seconds, once there is something to go by. */
  secondsLeft?: number
  items: BulkItem[]
}

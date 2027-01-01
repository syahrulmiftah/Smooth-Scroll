import type { JobState } from './api'
import type { Settings } from './timeline'

export const MAX_QUEUE = 200

/** A video shape that suits the screen: tall for phones, portrait for tablets, wide for computers. */
export function fitScreen(screen: number): Pick<Settings, 'format'> & Partial<Pick<Settings, 'videoWidth' | 'videoHeight'>> {
  if (screen <= 500) return { format: '9x16' }
  if (screen <= 1000) return { format: 'custom', videoWidth: 1080, videoHeight: 1440 }
  return { format: '1080p' }
}

/** One set of settings, made to work for one of many pages and screens. */
export const settingsFor = (s: Settings, screen: number, fit: boolean): Settings => ({
  ...s, screen, ...(fit ? fitScreen(screen) : {}),
  // Own stops belong to a single page.
  pauseMode: s.pauseMode === 'own' ? 'sections' : s.pauseMode,
})

/** Links pasted in any shape: one per line, or with spaces or commas between them. */
export const splitLinks = (text: string) => [...new Set(text.split(/\s+/).map((l) => l.replace(/^[,;"'<(]+|[,;"'>)]+$/g, '')).filter(Boolean))]

export interface QueueItem {
  id: string
  url: string
  /** As they were when the video was put in the queue. Changing the settings later doesn't touch them. */
  settings: Settings
  /** Stops chosen by hand, for pauses "own". */
  own: number[]
  /** Video pixels */
  width: number
  height: number
  state: JobState
  /** Seconds of video. Not known yet for a page nobody has looked at. */
  duration?: number
  /** The name of its batch's folder. */
  batch?: string
  /** Once it's made: that folder and the video, with their whole path. New videos may go elsewhere by now. */
  folder?: string
  file?: string
  /** File name without ".mp4". */
  name?: string
  /** How many sections were saved on their own, or how many pictures were made without a video. */
  shots?: number
  /** Seconds it took to make, and how many of them went into its GIFs. */
  took?: number
  gifTook?: number
  /** Size of all its GIFs together. */
  gifBytes?: number
}

export interface QueueState {
  /** Where new batches are saved. */
  folder: string
  running: boolean
  /** The item being made. */
  at: string | null
  /** Seconds, once there is something to go by. */
  secondsLeft?: number
  items: QueueItem[]
}

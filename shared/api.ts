import type { Section, ViewKey } from './timeline'

export interface Scan {
  phase: 'waiting' | 'opening' | 'reading' | 'sections' | 'done'
  /** 0..1 within the phase */
  progress: number
  /** Sections looked at so far. */
  found: number
  /** Goes up with every new live picture. 0 means there is none yet. */
  live: number
}

export interface ViewState {
  status: 'opening' | 'recording' | 'ready' | 'error'
  /** 0..1, for recording the preview. */
  progress: number
  /** What the page is being put through right now. */
  scan?: Scan
  height?: number
  sections?: Section[]
  preview?: { frames: number; fps: number; step: number }
  /** The page map shows its final picture. */
  photo?: boolean
  error?: string
}

export interface PageState {
  id: string
  url: string
  title: string
  views: Partial<Record<ViewKey, ViewState>>
}

/** Pages of a site that look alike, or all that stand on their own. */
export interface FoundGroup {
  /** What their addresses have in common, like "/blog/". Empty for the ones on their own. */
  name: string
  urls: string[]
  /** The ones to begin with. */
  chosen: string[]
}
export interface FoundPages {
  site: string
  total: number
  /** There are even more, but that many are enough. */
  more: boolean
  groups: FoundGroup[]
}

export interface JobState {
  status: 'waiting' | 'opening' | 'recording' | 'finishing' | 'done' | 'error'
  progress: number
  secondsLeft?: number
  frame?: number
  frames?: number
  /** Goes up with every new live picture. */
  live?: number
  /** How high the live picture is for its width. */
  aspect?: number
  bytes?: number
  error?: string
}

/** Fetching Chrome and ffmpeg, the first time only. */
export interface SetupState {
  status: 'ready' | 'downloading' | 'unpacking' | 'error'
  /** Over everything that has to be fetched. */
  progress: number
  bytes: number
  total: number
  error?: string
}

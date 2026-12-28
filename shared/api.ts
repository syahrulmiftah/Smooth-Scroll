import type { Section } from './timeline'

export interface ViewState {
  status: 'opening' | 'recording' | 'ready' | 'error'
  /** 0..1, for recording the preview. */
  progress: number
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
  views: Partial<Record<'16x9' | '9x16' | '1x1', ViewState>>
}

export interface JobState {
  status: 'waiting' | 'opening' | 'recording' | 'finishing' | 'done' | 'cancelled' | 'error'
  progress: number
  secondsLeft?: number
  bytes?: number
  error?: string
}

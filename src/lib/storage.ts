import { useEffect, useState } from 'react'
import { DEFAULTS, FORMATS, LIMITS, type Settings } from '../../shared/timeline'

const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    // Private windows may refuse. Settings just won't be remembered.
  }
}

function load(): Settings {
  const s = { ...DEFAULTS }
  const saved = read('scroll.settings') as Partial<Settings> | null
  if (!saved || typeof saved !== 'object') return s
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const v = saved[k]
    if (typeof v === 'number' && v >= LIMITS[k].min && v <= LIMITS[k].max) s[k] = v
  }
  if (saved.motion && ['smooth', 'gentle', 'glide', 'steady'].includes(saved.motion)) s.motion = saved.motion
  // Own stops belong to one page, so that mode isn't carried over.
  if (saved.pauseMode && ['none', 'sections', 'even'].includes(saved.pauseMode)) s.pauseMode = saved.pauseMode
  if (typeof saved.clean === 'boolean') s.clean = saved.clean
  if (saved.format && (saved.format in FORMATS || saved.format === 'custom')) s.format = saved.format
  if (saved.fps === 30 || saved.fps === 60) s.fps = saved.fps
  return s
}

export function useSettings() {
  const [settings, setSettings] = useState(load)
  useEffect(() => write('scroll.settings', settings), [settings])
  return [settings, setSettings] as const
}

export interface BulkPrefs { links: string; screens: number[]; fit: boolean }
/** What the list of many websites was set to last time. */
export function useBulkPrefs() {
  const [prefs, setPrefs] = useState<BulkPrefs>(() => {
    const v = read('scroll.bulk') as Partial<BulkPrefs> | null
    const { min, max } = LIMITS.screen
    const screens = Array.isArray(v?.screens) ? v.screens.filter((n) => Number.isInteger(n) && n >= min && n <= max) : [390, 1440]
    return { links: typeof v?.links === 'string' ? v.links : '', screens, fit: v?.fit !== false }
  })
  useEffect(() => write('scroll.bulk', prefs), [prefs])
  return [prefs, setPrefs] as const
}

export const lastUrl = {
  get: () => (typeof read('scroll.url') === 'string' ? (read('scroll.url') as string) : ''),
  set: (u: string) => write('scroll.url', u),
}

/** How long frames take on this PC, learned from finished renders. */
type Speeds = Record<string, number>
const FIRST_GUESS: Speeds = { '1080p': 50, '4k': 170, '9x16': 75, '1x1': 45 }
const OPENING = 5
/** Pages take this long to load here, on average. */
export const loadTime = {
  get: () => { const v = read('scroll.load'); return typeof v === 'number' && v > 0 ? v : 35 },
  learn: (seconds: number) => write('scroll.load', loadTime.get() * 0.6 + seconds * 0.4),
}
export const speed = {
  estimate: (format: string, frames: number, pixels: number) => {
    const known = read('scroll.speed') as Speeds | null
    return OPENING + (frames * (known?.[format] ?? FIRST_GUESS[format] ?? 15 + pixels / 55_000)) / 1000
  },
  learn: (format: string, frames: number, seconds: number) => {
    const known = (read('scroll.speed') as Speeds | null) ?? {}
    write('scroll.speed', { ...known, [format]: Math.max(5, ((seconds - OPENING) * 1000) / frames) })
  },
}

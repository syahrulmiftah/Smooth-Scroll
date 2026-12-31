import { useEffect, useState } from 'react'
import { DEFAULTS, FORMATS, LIMITS, shapeOf, type Settings } from '../../shared/timeline'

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
  // Settings from before "every section" existed say "none" only because that was the default.
  const old = typeof saved.wholePage !== 'boolean'
  if (saved.pauseMode && ['none', 'sections', 'even'].includes(saved.pauseMode) && !(old && saved.pauseMode === 'none')) s.pauseMode = saved.pauseMode
  if (typeof saved.wholePage === 'boolean') s.wholePage = saved.wholePage
  if (typeof saved.clean === 'boolean') s.clean = saved.clean
  if (typeof saved.clips === 'boolean') s.clips = saved.clips
  if (saved.pictures && ['none', 'png', 'jpg'].includes(saved.pictures)) s.pictures = saved.pictures
  if (saved.format && (saved.format in FORMATS || saved.format === 'custom')) s.format = saved.format
  if (saved.fps === 30 || saved.fps === 60) s.fps = saved.fps
  return s
}

export function useSettings() {
  const [settings, setSettings] = useState(load)
  useEffect(() => write('scroll.settings', settings), [settings])
  return [settings, setSettings] as const
}

export interface ListPrefs { links: string; screens: number[]; fit: boolean }
/** What the list of many websites was set to last time. */
export function useListPrefs() {
  const [prefs, setPrefs] = useState<ListPrefs>(() => {
    const v = read('scroll.bulk') as Partial<ListPrefs> | null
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
/** Sizes that take equally long to make share one name. */
const kind = (s: Settings) => { const { width, height } = shapeOf(s); return s.format === 'custom' ? `${width}x${height}` : s.format }
export const speed = {
  /** Seconds it takes to make this many seconds of video. */
  estimate: (s: Settings, duration: number) => {
    const { width, height } = shapeOf(s)
    const known = read('scroll.speed') as Speeds | null
    return OPENING + (duration * s.fps * (known?.[kind(s)] ?? FIRST_GUESS[s.format] ?? 15 + (width * height) / 55_000)) / 1000
  },
  learn: (s: Settings, frames: number, seconds: number) => {
    const known = (read('scroll.speed') as Speeds | null) ?? {}
    write('scroll.speed', { ...known, [kind(s)]: Math.max(5, ((seconds - OPENING) * 1000) / frames) })
  },
}

export const savedLanguage = {
  get: () => { const v = read('scroll.language'); return v === 'en' || v === 'id' ? v : null },
  set: (l: 'en' | 'id') => write('scroll.language', l),
}

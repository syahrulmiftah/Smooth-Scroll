import { useEffect, useState } from 'react'
import { cleanCurve, type Bezier } from '../../shared/easing'
import { cleanSettings, cleanSizes } from '../../shared/settings'
import { DEFAULTS, LIMITS, shapeOf, type Settings, type ShotSize } from '../../shared/timeline'

export const read = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}
export const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v))
  } catch {
    // Private windows may refuse. Settings just won't be remembered.
  }
}

function load(): Settings {
  const saved = read('scroll.settings') as Partial<Settings> | null
  const s = cleanSettings(saved)
  // Own stops belong to one page, so that mode isn't carried over.
  // Settings from before "every section" existed say "none" only because that was the default.
  const old = typeof saved?.wholePage !== 'boolean'
  return { ...s, pauseMode: s.pauseMode === 'own' || (old && s.pauseMode === 'none') ? DEFAULTS.pauseMode : s.pauseMode }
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

export interface OwnCurve { name: string; curve: Bezier }
/** Curves that were saved with a name. */
export function useOwnCurves() {
  const [curves, setCurves] = useState<OwnCurve[]>(() => {
    const v = read('scroll.curves')
    return (Array.isArray(v) ? v : []).flatMap((c: Partial<OwnCurve> | null) => {
      const curve = cleanCurve(c?.curve)
      return curve && typeof c?.name === 'string' && c.name ? [{ name: c.name, curve }] : []
    })
  })
  useEffect(() => write('scroll.curves', curves), [curves])
  return [curves, setCurves] as const
}

/** As many own picture sizes as fit in the panel. */
export const MOST_SIZES = 6
/** Own picture sizes, whether they are chosen right now or not. */
export function useOwnSizes() {
  const [sizes, setSizes] = useState<ShotSize[]>(() => { const v = read('scroll.sizes'); return Array.isArray(v) ? cleanSizes(v).slice(-MOST_SIZES) : [] })
  useEffect(() => write('scroll.sizes', sizes), [sizes])
  return [sizes, setSizes] as const
}

export const lastUrl = {
  get: () => (typeof read('scroll.url') === 'string' ? (read('scroll.url') as string) : ''),
  set: (u: string) => write('scroll.url', u),
}

/** How long frames take on this PC, learned from finished renders. */
type Speeds = Record<string, number>
const FIRST_GUESS: Speeds = { '1080p': 50, '4k': 170, '9x16': 75, '1x1': 45 }
const OPENING = 5
/** A usual loading animation, in seconds, until it has been recorded. */
const PRELOADER = 4
/** Pages take this long to load here, on average. */
export const loadTime = {
  get: () => { const v = read('scroll.load'); return typeof v === 'number' && v > 0 ? v : 35 },
  learn: (seconds: number) => write('scroll.load', loadTime.get() * 0.6 + seconds * 0.4),
}
/** Sizes that take equally long to make share one name. */
const kind = (s: Settings) => { const { width, height } = shapeOf(s); return s.format === 'custom' ? `${width}x${height}` : s.format }
/** Seconds it takes to photograph a page in one size. */
const FIRST_SHOTS = { hero: 8, sections: 28 }
export const shotSpeed = {
  estimate: (s: Settings) => (s.output === 'video' ? 0 : s.shotSizes.length * ((read('scroll.shots') as Partial<typeof FIRST_SHOTS> | null)?.[s.output] ?? FIRST_SHOTS[s.output])),
  learn: (s: Settings, seconds: number) => {
    if (s.output === 'video') return
    write('scroll.shots', { ...(read('scroll.shots') as object | null), [s.output]: shotSpeed.estimate(s) / s.shotSizes.length * 0.5 + (seconds / s.shotSizes.length) * 0.5 })
  },
}
/** Seconds a GIF adds, on average, for every second of video in it. */
const GIF = 0.35
export const speed = {
  /** Seconds it takes to make this many seconds of video. */
  estimate: (s: Settings, duration: number): number => {
    if (s.gif !== 'none') return speed.estimate({ ...s, gif: 'none' }, duration) + duration * GIF * (s.gif === 'both' ? 2 : 1)
    const { width, height } = shapeOf(s)
    const known = read('scroll.speed') as Speeds | null
    return OPENING + ((duration + (s.preloader ? PRELOADER + s.preloaderHold : 0)) * s.fps * (known?.[kind(s)] ?? FIRST_GUESS[s.format] ?? 15 + (width * height) / 55_000)) / 1000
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

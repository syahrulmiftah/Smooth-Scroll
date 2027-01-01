import { cleanCurve } from './easing'
import { BACKGROUNDS, FRAMES, isColour, isPictureName } from './frame'
import { DEFAULTS, FORMATS, LIMITS, MAX_SHOT_SIZES, MOTIONS, sameSize, shotSize, type Settings, type ShotSize } from './timeline'

/** Settings that are one of a few words or numbers. */
const CHOICES: { [K in keyof Settings]?: readonly Settings[K][] } = {
  motion: MOTIONS,
  pauseMode: ['none', 'sections', 'even', 'own'],
  format: [...(Object.keys(FORMATS) as (keyof typeof FORMATS)[]), 'custom'],
  fps: [60, 30],
  pictures: ['none', 'png', 'jpg'],
  output: ['video', 'hero', 'sections'],
  shotFormat: ['png', 'jpg'],
  gif: ['none', 'clips', 'whole', 'both'],
  gifWidth: [480, 720, 1080],
  gifFps: [10, 15, 25],
  frame: FRAMES,
  background: BACKGROUNDS,
}
/** Settings with a shape of their own. They return null for anything that makes no sense. */
const OTHERS: { [K in keyof Settings]?: (v: unknown) => Settings[K] | null } = {
  curve: cleanCurve,
  shotSizes: (v) => (Array.isArray(v) ? cleanSizes(v) : null),
  colour: (v) => (isColour(v) ? v : null),
  colour2: (v) => (isColour(v) ? v : null),
  backgroundPicture: (v) => (isPictureName(v) ? v : null),
}
/** Picture sizes that can be made, each of them once. */
export function cleanSizes(list: unknown[]): ShotSize[] {
  const out: ShotSize[] = []
  for (const raw of list) {
    const r = (raw ?? {}) as Partial<Record<keyof ShotSize, unknown>>
    if (typeof r.width !== 'number' || typeof r.height !== 'number' || !Number.isFinite(r.width + r.height)) continue
    const size = shotSize(r.width, r.height)
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 30) : ''
    if (!out.some((x) => sameSize(x, size))) out.push(name ? { ...size, name } : size)
  }
  return out.slice(0, MAX_SHOT_SIZES)
}
const WHOLE = new Set(['evenCount', 'screen', 'videoWidth', 'videoHeight'])

/** Only settings the controls can produce get through. Whatever is missing or makes no sense is as it was at first. */
export function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const clean = (k: keyof Settings, d: unknown) => {
    const v = r[k]
    const choices = CHOICES[k] as readonly unknown[] | undefined
    if (choices) return choices.includes(v) ? v : d
    const other = OTHERS[k]
    if (other) return other(v) ?? d
    if (k in LIMITS) {
      const { min, max } = LIMITS[k as keyof typeof LIMITS]
      const n = v === null || typeof v === 'boolean' ? NaN : Number(v)
      return !Number.isFinite(n) ? d : Math.min(max, Math.max(min, WHOLE.has(k) ? Math.round(n) : n))
    }
    return typeof v === typeof d ? v : d
  }
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, clean(k as keyof Settings, d)])) as unknown as Settings
}

import { cleanCurve } from './easing'
import { DEFAULTS, FORMATS, LIMITS, MOTIONS, type Settings } from './timeline'

/** Settings that are one of a few words or numbers. */
const CHOICES: { [K in keyof Settings]?: readonly Settings[K][] } = {
  motion: MOTIONS,
  pauseMode: ['none', 'sections', 'even', 'own'],
  format: [...(Object.keys(FORMATS) as (keyof typeof FORMATS)[]), 'custom'],
  fps: [60, 30],
  pictures: ['none', 'png', 'jpg'],
}
const WHOLE = new Set(['evenCount', 'screen', 'videoWidth', 'videoHeight'])

/** Only settings the controls can produce get through. Whatever is missing or makes no sense is as it was at first. */
export function cleanSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const clean = (k: keyof Settings, d: unknown) => {
    const v = r[k]
    const choices = CHOICES[k] as readonly unknown[] | undefined
    if (choices) return choices.includes(v) ? v : d
    if (k === 'curve') return cleanCurve(v) ?? d
    if (k in LIMITS) {
      const { min, max } = LIMITS[k as keyof typeof LIMITS]
      const n = v === null || typeof v === 'boolean' ? NaN : Number(v)
      return !Number.isFinite(n) ? d : Math.min(max, Math.max(min, WHOLE.has(k) ? Math.round(n) : n))
    }
    return typeof v === typeof d ? v : d
  }
  return Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, clean(k as keyof Settings, d)])) as unknown as Settings
}

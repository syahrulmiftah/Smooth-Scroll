/**
 * How a move speeds up and slows down. The preview, the curve editor and the renderer all
 * use this file, so a curve looks the same everywhere.
 */

export const MOTIONS = ['smooth', 'gentle', 'glide', 'steady', 'custom', 'spring'] as const
export type Motion = (typeof MOTIONS)[number]
/** The two handles of a curve, as in CSS: x1, y1, x2, y2. */
export type Bezier = [number, number, number, number]

export interface Easing {
  motion: Motion
  /** Curve strength in percent. 100 is the standard curve, 0 is constant speed. */
  strength: number
  /** Used by "custom". */
  curve: Bezier
  /** Used by "spring", in percent. 0 never goes past its goal. */
  bounce: number
  /** Used by "spring": seconds to come to rest after it has arrived. */
  settle: number
}

/** How far the handles can go: never back in time, but a little past the start and the goal. */
export const HANDLE = { x: { min: 0, max: 1 }, y: { min: -0.5, max: 1.5 } } as const
const between = (v: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, v))
export const cleanCurve = (c: unknown): Bezier | null => {
  if (!Array.isArray(c) || c.length !== 4 || !c.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  const tidy = (n: number, i: number) => Math.round(between(n, i % 2 ? HANDLE.y : HANDLE.x) * 1000) / 1000
  return c.map(tidy) as Bezier
}

/* ------------------------------------------------------ the standard motions */

const LUT_SIZE = 2048
const gentleLuts = new Map<number, Float64Array>()

/** Position curve whose velocity is sin(pi t)^k. k = 1 is the classic sine ease. */
function gentleLut(k: number): Float64Array {
  let lut = gentleLuts.get(k)
  if (!lut) {
    lut = new Float64Array(LUT_SIZE + 1)
    for (let i = 0; i < LUT_SIZE; i++) {
      lut[i + 1] = lut[i] + Math.sin((Math.PI * (i + 0.5)) / LUT_SIZE) ** k
    }
    const total = lut[LUT_SIZE]
    for (let i = 0; i <= LUT_SIZE; i++) lut[i] /= total
    gentleLuts.set(k, lut)
  }
  return lut
}

/** Progress 0..1 at time 0..1 for one move, for the motions that only have a strength. */
export function ease(motion: Motion, t: number, strength = 100): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  const s = Math.max(0, strength) / 100
  if (motion === 'steady' || s === 0) return t
  const p = 1 + 2 * s
  if (motion === 'smooth') return t < 0.5 ? 0.5 * (2 * t) ** p : 1 - 0.5 * (2 - 2 * t) ** p
  if (motion === 'glide') return 1 - (1 - t) ** p
  const lut = gentleLut(s)
  const x = t * LUT_SIZE
  const i = Math.floor(x)
  return lut[i] + (lut[i + 1] - lut[i]) * (x - i)
}

/* ---------------------------------------------------------- your own curves */

/** One coordinate of the curve at `u`, which goes from 0 to 1 along it. */
const along = (u: number, a: number, b: number) => ((1 - 3 * b + 3 * a) * u + (3 * b - 6 * a)) * u * u + 3 * a * u

/** The same curve as cubic-bezier() in CSS. */
export function bezier([x1, y1, x2, y2]: Bezier, t: number): number {
  if (t <= 0) return 0
  if (t >= 1) return 1
  // Time never runs backwards along the curve, so halving always finds the spot.
  let low = 0
  let high = 1
  for (let i = 0; i < 40; i++) {
    const u = (low + high) / 2
    if (along(u, x1, x2) < t) low = u
    else high = u
  }
  return along((low + high) / 2, y1, y2)
}

/** What a move of a spring is made of: getting there, and coming to rest. */
export const settling = (e: Pick<Easing, 'settle'>, total: number) => Math.min(e.settle, total * 0.6)

/** A weight on a spring, let go at 0. It reaches its goal and then settles, `at` seconds into `total`. */
export function spring(bounce: number, settle: number, at: number, total: number): number {
  if (at <= 0) return 0
  if (at >= total) return 1
  const rest = settling({ settle }, total)
  const travel = total - rest
  const damping = 1 - bounce / 100
  const w = (2 * Math.PI) / (1.2 * travel)
  let left: number
  if (damping >= 1) left = Math.exp(-w * at) * (1 + w * at)
  else {
    const d = w * Math.sqrt(1 - damping * damping)
    left = Math.exp(-damping * w * at) * (Math.cos(d * at) + ((damping * w) / d) * Math.sin(d * at))
  }
  // A real spring never quite stops. This one is at rest when the pause begins.
  if (at > travel) left *= Math.cos((Math.PI / 2) * ((at - travel) / rest)) ** 2
  return 1 - left
}

/* --------------------------------------------------------------- all of them */

/** Without going past the start, the goal or both: for the top and the bottom of the page, where there is nothing more. */
export const calmed = (e: Easing, [start, goal]: [boolean, boolean]): Easing => {
  const y = (v: number) => between(v, { min: start ? 0 : -Infinity, max: goal ? 1 : Infinity })
  return { ...e, bounce: goal ? 0 : e.bounce, curve: [e.curve[0], y(e.curve[1]), e.curve[2], y(e.curve[3])] }
}

/** Progress at time 0..1 of a move that takes `seconds`. Can be a little below 0 or above 1 on the way. */
export function progressOf(e: Easing, t: number, seconds: number): number {
  if (e.motion === 'custom') return bezier(e.curve, t)
  if (e.motion === 'spring') return spring(e.bounce, e.settle, t * seconds, seconds)
  return ease(e.motion, t, e.strength)
}

/** The lowest and highest progress of a move. 0 and 1 if it never goes past its ends. */
export function reach(e: Easing, seconds: number): [number, number] {
  let low = 0
  let high = 1
  if ((e.motion === 'custom' && e.curve.some((v) => v < 0 || v > 1)) || (e.motion === 'spring' && e.bounce > 0)) {
    for (let i = 1; i < 200; i++) {
      const p = progressOf(e, i / 200, seconds)
      low = Math.min(low, p)
      high = Math.max(high, p)
    }
  }
  return [low, high]
}

/** The curve that comes closest to another motion, to begin with. */
export function closest(e: Easing, seconds = 1.5): Bezier {
  const marks = Array.from({ length: 24 }, (_, i) => (i + 0.5) / 24).map((t) => [t, progressOf(e, t, seconds)])
  const tame = e.motion === 'spring' ? HANDLE.y : HANDLE.x
  const miss = (c: Bezier) => marks.reduce((sum, [t, p]) => sum + (bezier(c, t) - p) ** 2, 0)
  let best: Bezier = [0.45, 0, 0.55, 1]
  let least = miss(best)
  for (let step = 0.2; step > 0.004; step /= 2) {
    for (let again = true; again;) {
      again = false
      for (let i = 0; i < 4; i++) for (const by of [step, -step]) {
        const c = best.map((v, k) => (k === i ? between(v + by, i % 2 ? tame : HANDLE.x) : v)) as Bezier
        const m = miss(c)
        if (m < least - 1e-9) { best = c; least = m; again = true }
      }
    }
  }
  return best.map((v) => Math.round(v * 100) / 100) as Bezier
}

/** "0.44, 0, 0.56, 1", with or without cubic-bezier() around it. */
export const writeCurve = (c: Bezier) => c.join(', ')
export function readCurve(text: string): Bezier | null {
  const inside = /^\s*(?:cubic-bezier)?\s*[([]?([^()[\]]*)[)\]]?\s*;?\s*$/i.exec(text)?.[1]
  const parts = inside?.split(/[\s,;]+/).filter(Boolean) ?? []
  return parts.length === 4 && parts.every((p) => /^-?(\d+\.?\d*|\.\d+)$/.test(p)) ? cleanCurve(parts.map(Number)) : null
}

/** Ready-made curves, with their names in English. */
export const CURVES = {
  Soft: [0.4, 0, 0.6, 1],
  Snappy: [0.3, 0, 0.1, 1],
  Cinematic: [0.76, 0, 0.24, 1],
  'Slow finish': [0.16, 0.8, 0.3, 1],
  'Slow start': [0.7, 0, 0.6, 1],
  Overshoot: [0.5, 0, 0.3, 1.25],
} satisfies Record<string, Bezier>

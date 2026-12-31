/**
 * All scroll timing lives here. The preview and the renderer both use this
 * file, so what you see is what gets recorded.
 *
 * Positions are CSS pixels on the page, laid out as wide as the chosen screen.
 */

export const PAGE_WIDTH = 1440

export type Motion = 'smooth' | 'gentle' | 'glide' | 'steady'
export type PauseMode = 'none' | 'sections' | 'even' | 'own'
export type FormatId = '1080p' | '4k' | '9x16' | '1x1'
export type Aspect = '16x9' | '9x16' | '1x1'

export interface Format {
  id: FormatId
  label: string
  aspect: Aspect
  width: number
  height: number
}

export const FORMATS: Record<FormatId, Format> = {
  '1080p': { id: '1080p', label: '16:9 · 1080p', aspect: '16x9', width: 1920, height: 1080 },
  '4k': { id: '4k', label: '16:9 · 4K', aspect: '16x9', width: 3840, height: 2160 },
  '9x16': { id: '9x16', label: '9:16 · Shorts', aspect: '9x16', width: 1080, height: 1920 },
  '1x1': { id: '1x1', label: '1:1', aspect: '1x1', width: 1080, height: 1080 },
}

/** Height of the browser window, in page pixels, for each shape of video. */
export const VIEW_HEIGHT: Record<Aspect, number> = { '16x9': 810, '9x16': 2560, '1x1': 1440 }

/** The look of the page for one kind of video: "16x9", "390x693" or either with "-clean". */
export type ViewKey = string

export interface View {
  /** Page pixels across and down the window. */
  width: number
  height: number
  /** Cookie banners and chat bubbles are hidden. */
  clean: boolean
}

export function viewOf(key: ViewKey): View | null {
  const m = /^(16x9|9x16|1x1|(\d{3,4})x(\d{3,4}))(-clean)?$/.exec(key)
  if (!m) return null
  const width = m[2] ? +m[2] : PAGE_WIDTH
  const height = m[3] ? +m[3] : VIEW_HEIGHT[m[1] as Aspect]
  if (width < LIMITS.screen.min || width > LIMITS.screen.max || height < 120 || height > 4800) return null
  return { width, height, clean: !!m[4] }
}

export interface Shape {
  /** Video pixels */
  width: number
  height: number
  view: ViewKey
}

const even = (n: number) => 2 * Math.round(n / 2)
/** As many pixels as 4K. More than that, and many players give up. */
export const MAX_PIXELS = 3840 * 2160

/** A video size that can really be made: even numbers, no extreme strips. */
export function videoSize(width: number, height: number) {
  const w = even(width)
  const tall = Math.min(w * 2.5, LIMITS.videoHeight.max, MAX_PIXELS / w)
  return { width: w, height: 2 * Math.floor(Math.min(tall, Math.max(w * 0.4, LIMITS.videoHeight.min, even(height))) / 2) }
}

/** The video size and page view that belong to these settings. */
export function shapeOf(s: Pick<Settings, 'format' | 'screen' | 'videoWidth' | 'videoHeight' | 'clean'>): Shape {
  const f = s.format === 'custom' ? null : FORMATS[s.format]
  const { width, height } = f ?? videoSize(s.videoWidth, s.videoHeight)
  const tall = Math.round((s.screen * height) / width)
  const known = (Object.keys(VIEW_HEIGHT) as Aspect[]).find((a) => s.screen === PAGE_WIDTH && VIEW_HEIGHT[a] === tall)
  return { width, height, view: (known ?? `${s.screen}x${tall}`) + (s.clean ? '-clean' : '') }
}

export interface Settings {
  motion: Motion
  /** Curve strength in percent. 100 is the standard curve, 0 is constant speed. */
  strength: number
  /** px per second */
  speed: number
  /** Seconds the frame stays still at the top, and again at the end. */
  still: number
  /** Longest clip in seconds, not counting the still moments. */
  maxClip: number
  /** With a pause on each section: long pages get a longer video, so that no section is left out. */
  wholePage: boolean
  pauseMode: PauseMode
  evenCount: number
  pauseLength: number
  format: FormatId | 'custom'
  fps: 60 | 30
  /** How wide the visitor's screen is, in page pixels. Decides between phone and computer layouts. */
  screen: number
  /** Used by the custom format. */
  videoWidth: number
  videoHeight: number
  /** Hide cookie banners and chat bubbles. */
  clean: boolean
  /** Also save each section as a short clip of its own. */
  clips: boolean
  /** Also save each section as a picture. */
  pictures: 'none' | 'png' | 'jpg'
}

export const DEFAULTS: Settings = {
  motion: 'smooth',
  strength: 100,
  speed: 700,
  still: 1,
  maxClip: 20,
  wholePage: true,
  pauseMode: 'sections',
  evenCount: 3,
  pauseLength: 0.8,
  format: '1080p',
  fps: 60,
  screen: PAGE_WIDTH,
  videoWidth: 1080,
  videoHeight: 1350,
  clean: true,
  clips: false,
  pictures: 'none',
}

export const LIMITS = {
  strength: { min: 0, max: 200, step: 5 },
  speed: { min: 250, max: 2000, step: 50 },
  still: { min: 0, max: 3, step: 0.1 },
  maxClip: { min: 5, max: 30, step: 1 },
  evenCount: { min: 1, max: 8, step: 1 },
  pauseLength: { min: 0.3, max: 3, step: 0.1 },
  screen: { min: 320, max: 1920, step: 1 },
  videoWidth: { min: 240, max: 3840, step: 2 },
  videoHeight: { min: 240, max: 3840, step: 2 },
} as const

export const MAX_OWN_STOPS = 12

/** No single move between two stops is shorter than this. */
const MIN_LEG = 0.6
/** A clip without stops scrolls for at least this long. */
const MIN_SCROLL_NO_STOPS = 4
/** When pauses fill the clip, the scrolling still gets this long in total. */
const MIN_SCROLL_SQUEEZED = 1

/* ------------------------------------------------------------------ easing */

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

/** Progress 0..1 at time 0..1 for one move. */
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

/* ---------------------------------------------------------------- timeline */

export interface Segment {
  kind: 'hold' | 'move'
  /** Seconds */
  start: number
  end: number
  from: number
  to: number
  /** For a pause or a move, the index in `stops` it sits on or travels to. -1 for the ends. */
  stop: number
}

export interface Timeline {
  segments: Segment[]
  duration: number
  /** Lowest scroll position reached. */
  end: number
  /** Lowest scroll position the page allows. */
  pageEnd: number
  /** Stops that made it into the video, sorted. */
  stops: number[]
  motion: Motion
  strength: number
}

type TimingSettings = Pick<Settings, 'motion' | 'strength' | 'speed' | 'still' | 'maxClip' | 'pauseLength'>

/** The longest clip doesn't count while every section has to be shown. */
export const showsAll = (s: Pick<Settings, 'pauseMode' | 'wholePage'>) => s.pauseMode === 'sections' && s.wholePage

export const pageEndFor = (pageHeight: number, viewHeight: number) => Math.max(0, pageHeight - viewHeight)

/** Where the video stops scrolling: the bottom of the page or the clip limit. */
export const scrollEnd = (pageEnd: number, s: Pick<Settings, 'speed' | 'maxClip'>) =>
  Math.min(pageEnd, s.speed * s.maxClip)

export function buildTimeline(s: TimingSettings, pageEnd: number, wanted: number[], endAt?: number): Timeline {
  const end = Math.min(scrollEnd(pageEnd, s), endAt ?? Infinity)
  const stops = [...new Set(wanted)].filter((y) => y > 0 && y < end).sort((a, b) => a - b)
  const points = [0, ...stops, end]

  let legs = end > 0 ? points.slice(1).map((y, i) => Math.max(MIN_LEG, (y - points[i]) / s.speed)) : []
  const pauses = stops.length * s.pauseLength
  const natural = legs.reduce((a, b) => a + b, 0)
  let scroll = natural
  if (legs.length && !stops.length) scroll = Math.max(MIN_SCROLL_NO_STOPS, scroll)
  // Pauses keep their length; the scrolling between them gives way.
  if (scroll + pauses > s.maxClip) scroll = Math.max(MIN_SCROLL_SQUEEZED, s.maxClip - pauses)
  if (natural > 0) legs = legs.map((d) => (d * scroll) / natural)

  const segments: Segment[] = []
  let t = 0
  const push = (kind: Segment['kind'], len: number, from: number, to: number, stop: number) => {
    if (len <= 0) return
    segments.push({ kind, start: t, end: t + len, from, to, stop })
    t += len
  }
  push('hold', s.still, 0, 0, -1)
  legs.forEach((len, i) => {
    const last = i === legs.length - 1
    push('move', len, points[i], points[i + 1], last ? -1 : i)
    if (!last) push('hold', s.pauseLength, points[i + 1], points[i + 1], i)
  })
  push('hold', s.still, end, end, -1)

  return { segments, duration: t, end, pageEnd, stops, motion: s.motion, strength: s.strength }
}

/** Scroll position at a moment in the video. */
export function positionAt(tl: Timeline, time: number): number {
  for (const seg of tl.segments) {
    if (time <= seg.end) {
      if (seg.kind === 'hold') return seg.from
      const p = ease(tl.motion, (time - seg.start) / (seg.end - seg.start), tl.strength)
      return seg.from + (seg.to - seg.from) * p
    }
  }
  return tl.end
}

export interface FramePlan {
  segment: Segment
  /** Eased progress through the segment, 0..1. Always 0 while holding. */
  progress: number
}

/**
 * One entry per video frame. Segment edges are rounded to whole frames first,
 * so a 0.8 s pause at 60 fps is exactly 48 frames in the same place.
 */
export function planFrames(tl: Timeline, fps: number): FramePlan[] {
  const out: FramePlan[] = []
  for (const segment of tl.segments) {
    const a = Math.round(segment.start * fps)
    const b = Math.round(segment.end * fps)
    for (let f = a; f < b; f++) {
      out.push({
        segment,
        progress: segment.kind === 'hold' ? 0 : ease(tl.motion, (f - a + 1) / (b - a + 1), tl.strength),
      })
    }
  }
  return out
}

export const framePosition = ({ segment: s, progress }: FramePlan) => s.from + (s.to - s.from) * progress

/* ------------------------------------------------------------------- stops */

export interface Section {
  /** Top edge of the section on the page. */
  top: number
  height: number
  /** Scroll position that shows the section best, clear of any sticky header. */
  stop: number
  label: string
  /** The page footer never gets its own stop: the still at the end shows it. */
  footer?: boolean
  /** Lets the renderer find the same element again. */
  path: string
}

/** Stops closer together than this would look like a stutter. */
export const MIN_SECTION_GAP = 280
/** A row of logos or numbers. The section right below it matters more. */
const STRIP = 200

/**
 * Which section stops to use, and where the clip should end.
 * A section is only skipped if it is already on screen in a neighbouring still.
 */
export function sectionStops(
  sections: Section[],
  viewHeight: number,
  pageEnd: number,
  s: Pick<Settings, 'speed' | 'maxClip'>,
): { stops: number[]; endAt?: number } {
  const end = scrollEnd(pageEnd, s)
  const cut = end < pageEnd
  const stops: number[] = []
  let previous = 0
  let strip = false
  for (const sec of [...sections].sort((a, b) => a.stop - b.stop)) {
    const y = Math.round(sec.stop)
    if (sec.footer) continue
    if (y >= end) break
    if (strip && sec.height >= STRIP && y - previous < MIN_SECTION_GAP) {
      stops.pop()
      previous = stops.at(-1) ?? 0
    }
    if (y - previous < MIN_SECTION_GAP) continue
    if (end - y < MIN_SECTION_GAP) {
      // Cut pages finish neatly on the section instead of just past its heading.
      if (cut) return { stops, endAt: y }
      const alreadySeen = sec.top + Math.min(sec.height, 160) <= previous + viewHeight
      if (alreadySeen) continue
    }
    stops.push(y)
    previous = y
    strip = sec.height < STRIP
  }
  return { stops }
}

export const evenStops = (count: number, end: number) =>
  Array.from({ length: count }, (_, i) => Math.round((end * (i + 1)) / (count + 1)))

export function timelineFor(
  s: Settings,
  page: { height: number; sections: Section[] },
  own: number[],
): Timeline {
  const viewHeight = viewOf(shapeOf(s).view)!.height
  const pageEnd = pageEndFor(page.height, viewHeight)
  if (s.pauseMode === 'sections') {
    const timing = showsAll(s) ? { ...s, maxClip: Infinity } : s
    const { stops, endAt } = sectionStops(page.sections, viewHeight, pageEnd, timing)
    return buildTimeline(timing, pageEnd, stops, endAt)
  }
  if (s.pauseMode === 'even') return buildTimeline(s, pageEnd, evenStops(s.evenCount, scrollEnd(pageEnd, s)))
  if (s.pauseMode === 'own') return buildTimeline(s, pageEnd, own.map(Math.round))
  return buildTimeline(s, pageEnd, [])
}

/* ------------------------------------------------------------------- shots */

/** The part of the video that belongs to one section, in frames. The picture of it is the last frame. */
export interface Shot {
  label: string
  from: number
  /** Not included. */
  to: number
}

/** A long way to a section would make a long clip. It starts this many seconds before the section at most. */
const LONGEST_APPROACH = 3

/** One for every place the video rests: the top, each pause and the end. Without pauses there are none. */
export function shotsOf(tl: Timeline, fps: number, sections: Section[]): Shot[] {
  if (!tl.stops.length) return []
  const at = (t: number) => Math.round(t * fps)
  const label = (y: number) =>
    (sections.find((x) => Math.abs(Math.round(x.stop) - y) <= 1) ?? sections.filter((x) => x.top <= y + 300).at(-1))?.label ?? ''
  const shots: Shot[] = []
  const top = tl.segments.find((g) => g.from === 0 && g.kind === 'hold')
  shots.push({ label: label(0), from: 0, to: top ? at(top.end) : 1 })
  for (const [i, g] of tl.segments.entries()) {
    if (g.kind !== 'move') continue
    const rest = tl.segments[i + 1]
    const end = !rest || g.stop < 0
    shots.push({
      label: end && tl.end >= tl.pageEnd - 1 ? sections.at(-1)?.label ?? '' : label(g.to),
      from: Math.max(at(g.start), at(g.end - LONGEST_APPROACH)), to: at((rest ?? g).end),
    })
  }
  return shots
}

/**
 * All scroll timing lives here. The preview and the renderer both use this
 * file, so what you see is what gets recorded.
 *
 * Positions are CSS pixels on the page, laid out as wide as the chosen screen.
 */
import { calmed, ease, progressOf, reach, type Easing } from './easing'
import { aspectIn, FRAME_DEFAULTS, FRAME_LIMITS, pageIn, type FrameLook, type Rect } from './frame'

export { ease, MOTIONS, type Bezier, type Easing, type Motion } from './easing'

export const PAGE_WIDTH = 1440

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
  if (width < LIMITS.screen.min || width > LIMITS.screen.max || height < VIEW_TALL.min || height > VIEW_TALL.max) return null
  return { width, height, clean: !!m[4] }
}

export interface Shape {
  /** Video pixels */
  width: number
  height: number
  view: ViewKey
  /** The part of the video that shows the page. All of it, unless there is a frame around it. */
  page: Rect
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

/** A video or picture of this size, and the page view that belongs to it. */
export function shapeFor(s: Pick<Settings, 'screen' | 'clean' | 'frame' | 'frameSpace'>, width: number, height: number): Shape {
  const tall = Math.min(VIEW_TALL.max, Math.max(VIEW_TALL.min, Math.round(s.screen * aspectIn(s.frame, width, height))))
  const known = (Object.keys(VIEW_HEIGHT) as Aspect[]).find((a) => s.screen === PAGE_WIDTH && VIEW_HEIGHT[a] === tall)
  return { width, height, view: (known ?? `${s.screen}x${tall}`) + (s.clean ? '-clean' : ''), page: pageIn(s, width, height) }
}
/** The size and page view that belong to these settings. Of several pictures, it's the first one. */
export function shapeOf(s: Pick<Settings, 'format' | 'videoWidth' | 'videoHeight' | 'output' | 'shotSizes'> & Parameters<typeof shapeFor>[0]): Shape {
  const shot = s.output === 'video' ? null : s.shotSizes[0] ?? SHOT_SIZES[0]
  const { width, height } = shot ?? (s.format === 'custom' ? videoSize(s.videoWidth, s.videoHeight) : FORMATS[s.format])
  return shapeFor(s, width, height)
}

/** Pictures of a page, without a video. */
export interface ShotSize { width: number; height: number; /** Of an own size. */ name?: string }
/** The sizes everybody can choose from. The part before the dot is in the file names. */
export const SHOT_SIZES: (ShotSize & { label: string })[] = [
  { width: 1920, height: 1080, label: '16:9' }, { width: 1600, height: 1200, label: '4:3' }, { width: 1080, height: 1080, label: '1:1' },
  { width: 1080, height: 1350, label: '4:5' }, { width: 1080, height: 1920, label: '9:16' }, { width: 1200, height: 630, label: '' },
]
export const sameSize = (a: ShotSize, b: ShotSize) => a.width === b.width && a.height === b.height
export const MAX_SHOT_SIZES = 12
/** A picture size that can really be made. */
export function shotSize(width: number, height: number): ShotSize {
  const { min, max } = LIMITS.shotSide
  const w = Math.min(max, Math.max(min, Math.round(width)))
  return { width: w, height: Math.round(Math.min(max, w * 2.5, Math.max(min, w * 0.2, height))) }
}

export interface Settings extends Easing, FrameLook {
  /** A video, or only pictures: of the top of the page, or of every section. */
  output: 'video' | 'hero' | 'sections'
  shotSizes: ShotSize[]
  shotFormat: 'png' | 'jpg'
  /** Twice as many pixels both ways. */
  shotSharp: boolean
  /** px per second */
  speed: number
  /** Every move between two stops takes `moveTime` seconds, whatever the distance. */
  sameTime: boolean
  moveTime: number
  /** Seconds the frame stays still at the top, and again at the end. */
  still: number
  /** Start with a fresh visit: the loading animation and the page's opening, then this many seconds of rest. */
  preloader: boolean
  preloaderHold: number
  /** Scroll back to the top at the end, in `loopTime` seconds, so that the video can repeat without a jump. */
  loop: boolean
  loopTime: number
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
  /** Also save GIFs: of each section, of the whole video, or both. */
  gif: 'none' | 'clips' | 'whole' | 'both'
  gifWidth: 480 | 720 | 1080
  gifFps: 10 | 15 | 25
}

export const DEFAULTS: Settings = {
  output: 'video',
  shotSizes: [{ width: 1920, height: 1080 }],
  shotFormat: 'png',
  shotSharp: false,
  motion: 'smooth',
  strength: 100,
  curve: [0.44, 0, 0.56, 1],
  bounce: 20,
  settle: 0.6,
  speed: 700,
  sameTime: false,
  moveTime: 1.2,
  still: 1,
  preloader: false,
  preloaderHold: 1,
  loop: false,
  loopTime: 1.5,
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
  gif: 'none',
  gifWidth: 720,
  gifFps: 15,
  ...FRAME_DEFAULTS,
}

export const LIMITS = {
  strength: { min: 0, max: 200, step: 5 },
  bounce: { min: 0, max: 60, step: 5 },
  settle: { min: 0.2, max: 2, step: 0.1 },
  speed: { min: 50, max: 6000, step: 10 },
  moveTime: { min: 0.3, max: 5, step: 0.1 },
  preloaderHold: { min: 0, max: 5, step: 0.1 },
  still: { min: 0, max: 3, step: 0.1 },
  loopTime: { min: 0.5, max: 5, step: 0.1 },
  maxClip: { min: 5, max: 30, step: 1 },
  evenCount: { min: 1, max: 8, step: 1 },
  pauseLength: { min: 0.3, max: 3, step: 0.1 },
  screen: { min: 320, max: 1920, step: 1 },
  videoWidth: { min: 240, max: 3840, step: 2 },
  videoHeight: { min: 240, max: 3840, step: 2 },
  shotSide: { min: 200, max: 4000, step: 1 },
  ...FRAME_LIMITS,
} as const
/** How high the browser window can be, in page pixels. */
const VIEW_TALL = { min: 120, max: 4800 }

export const MAX_OWN_STOPS = 12

/** From this speed on, short moves may be quicker than usual. */
const FAST = 2000
/** No single move between two stops is shorter than this. */
const minLeg = (speed: number) => 0.6 * Math.min(1, FAST / speed)
/** A clip without stops scrolls for at least this long. */
const minScrollNoStops = (speed: number) => 4 * Math.min(1, FAST / speed)
/** When pauses fill the clip, the scrolling still gets this long in total. */
const MIN_SCROLL_SQUEEZED = 1
/** Back at the top, the last picture turns into the first one during this time. */
const LOOP_REST = 0.4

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
  /** Going past the start, or past the goal, would run into the top or the bottom of the page. */
  calm?: [boolean, boolean]
  /** The way back to the top, for a video that repeats. */
  back?: boolean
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
  easing: Easing
}

type TimingSettings = Easing & Pick<Settings, 'speed' | 'sameTime' | 'moveTime' | 'still' | 'maxClip' | 'pauseLength' | 'loop' | 'loopTime'>

/** The longest clip doesn't count while every section has to be shown. */
export const showsAll = (s: Pick<Settings, 'pauseMode' | 'wholePage'>) => s.pauseMode === 'sections' && s.wholePage

export const pageEndFor = (pageHeight: number, viewHeight: number) => Math.max(0, pageHeight - viewHeight)

/** Where the video stops scrolling: the bottom of the page or the clip limit. */
export const scrollEnd = (pageEnd: number, s: Pick<Settings, 'speed' | 'maxClip'> & { sameTime?: boolean }) =>
  s.sameTime ? pageEnd : Math.min(pageEnd, s.speed * s.maxClip)

export function buildTimeline(s: TimingSettings, pageEnd: number, wanted: number[], endAt?: number): Timeline {
  const end = Math.min(scrollEnd(pageEnd, s), endAt ?? Infinity)
  const stops = [...new Set(wanted)].filter((y) => y > 0 && y < end).sort((a, b) => a - b)
  const points = [0, ...stops, end]

  let legs = end > 0 ? points.slice(1).map((y, i) => (s.sameTime ? s.moveTime : Math.max(minLeg(s.speed), (y - points[i]) / s.speed))) : []
  // A spring needs some time to come to rest. Like the pauses, that isn't scrolling.
  const rest = s.motion === 'spring' ? s.settle : 0
  const pauses = stops.length * s.pauseLength + legs.length * rest
  const natural = legs.reduce((a, b) => a + b, 0)
  let scroll = natural
  if (legs.length && !stops.length) scroll = Math.max(minScrollNoStops(s.speed), scroll)
  // Pauses keep their length; the scrolling between them gives way.
  if (scroll + pauses > s.maxClip) scroll = Math.max(MIN_SCROLL_SQUEEZED, s.maxClip - pauses)
  if (natural > 0) legs = legs.map((d) => (d * scroll) / natural)

  const easing: Easing = { motion: s.motion, strength: s.strength, curve: s.curve, bounce: s.bounce, settle: s.settle }
  const segments: Segment[] = []
  let t = 0
  const push = (kind: Segment['kind'], len: number, from: number, to: number, stop: number) => {
    if (len <= 0) return
    const [low, high] = kind === 'move' ? reach(easing, len) : [0, 1]
    const at = (p: number) => from + (to - from) * p
    const calm = [at(low), at(high)].map((y) => y < 0 || y > pageEnd) as [boolean, boolean]
    segments.push({ kind, start: t, end: t + len, from, to, stop, ...(calm.some(Boolean) && { calm }) })
    t += len
  }
  push('hold', s.still, 0, 0, -1)
  legs.forEach((len, i) => {
    const last = i === legs.length - 1
    push('move', len + rest, points[i], points[i + 1], last ? -1 : i)
    if (!last) push('hold', s.pauseLength, points[i + 1], points[i + 1], i)
  })
  push('hold', s.still, end, end, -1)
  if (s.loop && end > 0) {
    segments.push({ kind: 'move', start: t, end: t + s.loopTime, from: end, to: 0, stop: -1, back: true })
    t += s.loopTime
    push('hold', LOOP_REST, 0, 0, -1)
  }

  return { segments, duration: t, end, pageEnd, stops, easing }
}

const progressIn = (tl: Timeline, seg: Segment, t: number, seconds: number) => seg.back ? ease('smooth', t, 100) : progressOf(seg.calm ? calmed(tl.easing, seg.calm) : tl.easing, t, seconds)

/** Scroll position at a moment in the video. */
export function positionAt(tl: Timeline, time: number): number {
  for (const seg of tl.segments) {
    if (time <= seg.end) {
      if (seg.kind === 'hold') return seg.from
      const p = progressIn(tl, seg, (time - seg.start) / (seg.end - seg.start), seg.end - seg.start)
      return seg.from + (seg.to - seg.from) * p
    }
  }
  return tl.segments.at(-1)?.to ?? tl.end
}

export interface FramePlan {
  segment: Segment
  /** Eased progress through the segment, from 0 to 1 and sometimes a little past it. Always 0 while holding. */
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
        progress: segment.kind === 'hold' ? 0 : progressIn(tl, segment, (f - a + 1) / (b - a + 1), segment.end - segment.start),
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
  s: Pick<Settings, 'speed' | 'maxClip'> & { sameTime?: boolean },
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
  view: ViewKey = shapeOf(s).view,
): Timeline {
  const viewHeight = viewOf(view)!.height
  const pageEnd = pageEndFor(page.height, viewHeight)
  if (s.pauseMode === 'sections') {
    const timing = showsAll(s) ? { ...s, maxClip: Infinity } : s
    const { stops, endAt } = sectionStops(page.sections, viewHeight, pageEnd, timing)
    if (!stops.length) return buildTimeline({ ...timing, sameTime: false }, pageEnd, stops, endAt)
    // Moves of a fixed length can't be hurried, so a clip that gets too long ends at an earlier section.
    const each = s.moveTime + (s.motion === 'spring' ? s.settle : 0) + s.pauseLength
    const moves = s.sameTime ? Math.max(1, Math.floor((timing.maxClip + s.pauseLength) / each)) : Infinity
    if (stops.length >= moves) return buildTimeline(timing, pageEnd, stops.slice(0, moves - 1), stops[moves - 1])
    return buildTimeline(timing, pageEnd, stops, endAt)
  }
  if (s.pauseMode === 'even') return buildTimeline(s, pageEnd, evenStops(s.evenCount, scrollEnd(pageEnd, s)))
  if (s.pauseMode === 'own' && own.length) return buildTimeline(s, pageEnd, own.map(Math.round))
  // Without stops there is a single move, and that takes as long as the page is.
  return buildTimeline({ ...s, sameTime: false }, pageEnd, [])
}

/* ------------------------------------------------------------------- shots */

/** The part of the video that belongs to one section, in frames. The picture of it is the last frame. */
export interface Shot {
  label: string
  /** Scroll position it rests at. */
  y: number
  from: number
  /** Not included. */
  to: number
}

/** A long way to a section would make a long clip. It starts this many seconds before the section at most. */
const LONGEST_APPROACH = 3

/** One for every place the video rests: the top, each pause and the end. */
export function shotsOf(tl: Timeline, fps: number, sections: Section[]): Shot[] {
  const at = (t: number) => Math.round(t * fps)
  const label = (y: number) =>
    (sections.find((x) => Math.abs(Math.round(x.stop) - y) <= 1) ?? sections.filter((x) => x.top <= y + 300).at(-1))?.label ?? ''
  const shots: Shot[] = []
  const top = tl.segments[0]?.kind === 'hold' ? tl.segments[0] : undefined
  shots.push({ label: label(0), y: 0, from: 0, to: top ? at(top.end) : 1 })
  for (const [i, g] of tl.segments.entries()) {
    if (g.kind !== 'move' || g.back) continue
    const next = tl.segments[i + 1]
    const rest = next?.kind === 'hold' ? next : undefined
    const end = !rest || g.stop < 0
    shots.push({
      label: end && tl.end >= tl.pageEnd - 1 ? sections.at(-1)?.label ?? '' : label(g.to),
      y: g.to,
      from: Math.max(at(g.start), at(g.end - LONGEST_APPROACH)), to: at((rest ?? g).end),
    })
  }
  return shots
}

/** Every place on the page that is worth a picture: the top, each section and the end. */
export const placesOf = (s: Settings, page: { height: number; sections: Section[] }, view: ViewKey) =>
  shotsOf(timelineFor({ ...DEFAULTS, output: s.output, shotSizes: s.shotSizes }, page, [], view), 30, page.sections).map(({ label, y }) => ({ label, y }))

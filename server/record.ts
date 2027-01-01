import { rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  FORMATS, planFrames, viewOf,
  type FormatId, type Section, type Shape, type Timeline, type View, type ViewKey,
} from '../shared/timeline'
import type { Scan } from '../shared/api'
import { LostFrame, PageError, Tab } from './chrome'
import { Encoder, ffmpeg, type EncoderOptions } from './encode'

export interface Scouted {
  title: string
  height: number
  sections: Section[]
  /** Done when page.png and map.jpg have been replaced by the good version. */
  photo: Promise<void>
}

const view = (key: ViewKey): View => {
  const v = viewOf(key)
  if (!v) throw new Error(`Unknown view: ${key}`)
  return v
}
/** Phone pages are photographed sharper, because they are so narrow. */
const sharpness = (v: View) => (v.width <= 500 ? 2 : 1)

/** Reports what the page is going through, with a small picture of it now and then. */
function follow(tab: Tab, tell: (s: Omit<Scan, 'live'>, live?: Buffer) => void) {
  let on = true
  let shot = 0
  const loop = (async () => {
    while (on) {
      const at = await tab.run<Omit<Scan, 'live'> | null>('window.__ws && __ws.progress').catch(() => null)
      if (!on) break
      let live: Buffer | undefined
      if (at && performance.now() - shot > 600) {
        shot = performance.now()
        const r = await tab.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60, optimizeForSpeed: true }).catch(() => null)
        if (r) live = Buffer.from(r.data, 'base64')
      }
      if (on && at) tell(at, live)
      await new Promise((r) => setTimeout(r, 250))
    }
  })()
  return async () => { on = false; await loop }
}

/** Open the page like a visitor, find its sections and photograph all of it. */
export async function scout(
  url: string, key: ViewKey, dir: string, signal?: AbortSignal, careful = true, tell?: (s: Omit<Scan, 'live'>, live?: Buffer) => void,
): Promise<Scouted> {
  const v = view(key)
  tell?.({ phase: 'opening', progress: 0, found: 0 })
  const tab = await Tab.open({ url, viewWidth: v.width, viewHeight: v.height, clean: v.clean, scale: sharpness(v), stepped: false, signal })
  try {
    const done = tell && follow(tab, tell)
    const found = await tab.run<Omit<Scouted, 'photo'>>('__ws.scout()').finally(() => done?.())
    tell?.({ phase: 'done', progress: 1, found: found.sections.length })
    if (found.height > 60000) throw new PageError('This page keeps growing as it scrolls, so it can’t be measured.')
    await quickPhoto(tab, v, found.height, dir)
    // The quick picture will do if this doesn't work out.
    const photo = (careful ? carefulPhoto(tab, v, dir) : Promise.resolve()).catch(() => {}).finally(() => tab.close())
    return { ...found, photo }
  } catch (e) {
    await tab.close()
    throw e
  }
}

/** The whole page at once. Fast, but sites often blank out what isn't in the window. */
async function quickPhoto(tab: Tab, v: View, height: number, dir: string) {
  const SLICE = 4000
  const full = path.join(dir, 'page.png')
  const parts: string[] = []
  for (let y = 0; y < height; y += SLICE) {
    const shot = await tab.cdp.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, optimizeForSpeed: true,
      clip: { x: 0, y, width: v.width, height: Math.min(SLICE, height - y), scale: 1 },
    })
    const f = path.join(dir, `slice-${parts.length}.png`)
    await writeFile(f, Buffer.from(shot.data, 'base64'))
    parts.push(f)
  }
  const stack = parts.length > 1 ? ['-filter_complex', `vstack=inputs=${parts.length}`] : []
  await ffmpeg(['-loglevel', 'error', ...parts.flatMap((p) => ['-i', p]), ...stack, '-frames:v', '1', full])
  await makeMap(full, dir, v, height)
  await Promise.all(parts.map((p) => unlink(p)))
}

async function makeMap(full: string, dir: string, v: View, height: number) {
  // A JPEG can't be taller than 65535 pixels.
  const width = 2 * Math.floor(Math.min(960, v.width * 1.5, (60000 * v.width) / height) / 2)
  await ffmpeg(['-loglevel', 'error', '-i', full, '-vf', `scale=${width}:-2`, '-q:v', '4', '-frames:v', '1', path.join(dir, 'map-new.jpg')])
  await rename(path.join(dir, 'map-new.jpg'), path.join(dir, 'map.jpg'))
}

/**
 * The page as a visitor sees it: scroll down, and keep only the middle of each
 * view, where everything has faded in.
 */
async function carefulPhoto(tab: Tab, v: View, dir: string) {
  const viewHeight = v.height
  const k = sharpness(v)
  const max = Math.floor(await tab.run<number>('__ws.max()'))
  const step = Math.round(viewHeight * 0.6)
  const parts: { file: string; from: number; height: number }[] = []
  let done = 0
  for (let i = 0; ; i++) {
    const y = Math.min(max, i * step)
    await tab.run(`__ws.scrollTo(${y})`)
    await new Promise((r) => setTimeout(r, i ? 250 : 600))
    await tab.run(`__ws.hideFloating(${i === 0})`)
    await new Promise((r) => setTimeout(r, 200))
    const last = y >= max
    const end = last ? max + viewHeight : y + Math.round(viewHeight * 0.8)
    const file = path.join(dir, `view-${i}.png`)
    const shot = await tab.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
    await writeFile(file, Buffer.from(shot.data, 'base64'))
    parts.push({ file, from: done - y, height: end - done })
    done = end
    if (last) break
  }
  const cut = parts.map((p, i) => `[${i}]crop=${v.width * k}:${p.height * k}:0:${p.from * k}[p${i}]`).join(';')
  const join = parts.length > 1 ? `${parts.map((_, i) => `[p${i}]`).join('')}vstack=inputs=${parts.length}[all]` : '[p0]null[all]'
  const full = path.join(dir, 'page-new.png')
  await ffmpeg(['-loglevel', 'error', ...parts.flatMap((p) => ['-i', p.file]), '-filter_complex', `${cut};${join}`, '-map', '[all]', '-frames:v', '1', full])
  await makeMap(full, dir, v, max + viewHeight)
  await rename(full, path.join(dir, 'page.png'))
  await Promise.all(parts.map((p) => unlink(p.file)))
}

export interface PreviewInfo {
  frames: number
  fps: number
  /** Page pixels between two frames. */
  step: number
}

const PREVIEW_SIZE: Record<string, [number, number]> = { '16x9': [1080, 608], '9x16': [720, 1280], '1x1': [720, 720] }
function previewSize(key: ViewKey, v: View): [number, number] {
  const known = PREVIEW_SIZE[key.replace('-clean', '')]
  if (known) return known
  const width = 2 * Math.round(Math.min(1080, Math.sqrt((650_000 * v.width) / v.height)) / 2)
  return [width, 2 * Math.round((width * v.height) / v.width / 2)]
}

async function openStepped(url: string, v: View, scale: number, signal?: AbortSignal) {
  for (let again = true; ; again = false) {
    const tab = await Tab.open({ url, viewWidth: v.width, viewHeight: v.height, clean: v.clean, scale, stepped: true, signal })
    try {
      await tab.quiet(1500)
      // The video opens on the page itself, not on its loading animation.
      await tab.run('__ws.intro()').catch(() => {})
      await tab.stopPump()
      await tab.run('__ws.tame(); __ws.findScroller(); __ws.scrollTo(0)')
      await tab.freeze()
      return tab
    } catch (e) {
      await tab.close()
      signal?.throwIfAborted()
      if (!(e instanceof LostFrame) || !again) throw e
    }
  }
}

/** The intro is given up on after this long, in seconds. */
const LONGEST_INTRO = 12
/** Without a loading animation by now, in seconds, there won't be one. */
const NO_INTRO = 1.3

/** Refreshes the page and records how it opens, until `hold` seconds after its loading animation. */
async function recordIntro(tab: Tab, url: string, o: Pick<EncoderOptions, 'file' | 'fps' | 'width' | 'height' | 'cover'> & { hold: number; signal?: AbortSignal; onFrame?: (jpeg: Buffer) => void }) {
  const dt = 1000 / o.fps
  const enc = new Encoder(o)
  let frames = 0
  try {
    await tab.refresh(url)
    await tab.run('__ws.tame()')
    let last: Buffer | null = null
    let seen = false
    let calm = 0
    let painted = false
    for (let i = 0; i < (LONGEST_INTRO + o.hold) * o.fps; i++) {
      o.signal?.throwIfAborted()
      await tab.tick(dt, '__ws.sweep(); __clk.videos()')
      last = (await settledFrame(tab, dt)) ?? last
      // Nobody wants to look at an empty window first.
      painted ||= i > 2 * o.fps || await tab.run<boolean>('performance.getEntriesByType("paint").length > 0')
      if (!painted || !last) continue
      await enc.write(last)
      frames++
      o.onFrame?.(last)
      if (i % 3 === 0) {
        const busy = frames < LONGEST_INTRO * o.fps && await tab.run<boolean>('__ws.busy()')
        seen ||= busy
        if (busy) calm = frames
      }
      if (frames - calm >= o.fps * (seen ? o.hold : Math.max(o.hold, NO_INTRO))) break
    }
    await enc.finish()
    await tab.run('__ws.sweepNow(); __ws.scroller = null; __ws.findScroller(); __ws.scrollTo(0)')
    return { frames, seen, over: calm / o.fps }
  } catch (e) {
    await enc.kill()
    throw e
  }
}

/** Draw the frame; if that made the page fetch something, wait for it and draw again. */
async function settledFrame(tab: Tab, dt: number): Promise<Buffer | null> {
  const shot = { format: 'jpeg' as const, quality: 95 }
  let img = await tab.frame(dt, shot)
  if (tab.pending()) {
    const until = performance.now() + 2500
    while (tab.pending() && performance.now() < until) await new Promise((r) => setTimeout(r, 10))
    await new Promise((r) => setTimeout(r, 25))
    img = (await tab.frame(0.01, shot)) ?? img
  }
  return img
}

/** The whole page at an even pace. The UI jumps around in it to show any scroll. */
export async function recordPreview(
  url: string, key: ViewKey, file: string, onProgress: (p: number) => void, signal?: AbortSignal,
): Promise<PreviewInfo> {
  const v = view(key)
  const [width, height] = previewSize(key, v)
  const fps = 30
  const tab = await openStepped(url, v, width / v.width, signal)
  const enc = new Encoder({ file, fps, width, height, seekable: true })
  try {
    const max = await tab.run<number>('__ws.max()')
    const step = Math.max(6, max / 1000)
    const frames = Math.ceil(max / step) + 1
    let last: Buffer | null = null
    for (let i = 0; i < frames; i++) {
      signal?.throwIfAborted()
      await tab.tick(1000 / fps, `__ws.scrollTo(${Math.min(max, i * step)}); __clk.videos()`)
      last = (await settledFrame(tab, 1000 / fps)) ?? last
      if (!last) throw new Error('Chrome returned no picture.')
      await enc.write(last)
      if (i % 5 === 0) onProgress(i / frames)
    }
    await enc.finish()
    return { frames, fps, step }
  } catch (e) {
    await enc.kill()
    signal?.throwIfAborted()
    throw e
  } finally {
    await tab.close()
  }
}

export interface RenderOptions {
  url: string
  format: FormatId | Shape
  fps: number
  timeline: Timeline
  /** Sections measured earlier, to notice if the layout has moved since. */
  sections: Section[]
  file: string
  /** Frames where the video can be cut without encoding it again. */
  cuts?: number[]
  /** Also record how the page opens, into a file of its own, and let it rest for `hold` seconds after that. */
  intro?: { file: string; hold: number }
  /** Frames to save as pictures, as PNG. They still have to get their frame and their format. */
  pictures?: Map<number, string>
  /** Goes over the page: a window or a phone, and the background. */
  cover?: string
  onProgress: (phase: 'opening' | 'recording' | 'finishing', done: number, total: number) => void
  /** Gets every frame that was drawn, to show how it's going. */
  onFrame?: (jpeg: Buffer) => void
  signal?: AbortSignal
}

export async function renderVideo(o: RenderOptions): Promise<{ scroll: number[]; frames: number; introFrames: number }> {
  const f = typeof o.format === 'string' ? { ...FORMATS[o.format], view: FORMATS[o.format].aspect, page: { x: 0, y: 0, width: FORMATS[o.format].width, height: FORMATS[o.format].height } } : o.format
  const v = view(f.view)
  const plan = planFrames(o.timeline, o.fps)
  const dt = 1000 / o.fps
  o.onProgress('opening', 0, plan.length)
  const tab = await openStepped(o.url, v, f.page.width / v.width, o.signal)
  const size = { fps: o.fps, width: f.width, height: f.height, cover: o.cover ? { file: o.cover, page: f.page } : undefined }
  // A video that repeats ends on exactly the picture it begins with. After a preloader it can't.
  const turn = o.timeline.segments.at(-2)?.back && !o.intro ? plan.filter((x) => x.segment === o.timeline.segments.at(-1)).length : 0
  const scroll: number[] = []
  let introFrames = 0
  let enc: Encoder | undefined
  try {
    if (o.intro) introFrames = (await recordIntro(tab, o.url, { ...size, ...o.intro, signal: o.signal, onFrame: o.onFrame })).frames
    enc = new Encoder({ file: o.file, ...size, cuts: o.cuts, fade: turn ? { from: plan.length - turn, frames: turn } : undefined })
    // Each stop belongs to the section it shows. If that section moves, so does the stop.
    const anchorFor = (y: number) => {
      if (y <= 0) return -1
      if (y >= o.timeline.pageEnd - 1) return -2
      let best = -1
      o.sections.forEach((s, i) => { if (s.path && s.stop <= y + 2) best = i })
      return best
    }
    await tab.run(`(() => {
      const S = ${JSON.stringify(o.sections.map((s) => ({ top: s.top, path: s.path })))}, END = ${o.timeline.pageEnd}
      const drift = (i) => { const d = i === -2 ? __ws.max() - END : i < 0 ? 0 : __ws.drift(S[i]); return Math.abs(d) < 3000 ? d : 0 }
      window.__step = async (from, to, p, a, b) => {
        const y0 = from + drift(a), y1 = to + drift(b)
        __ws.scrollTo(Math.max(0, y0 + (y1 - y0) * p))
        await __clk.videos()
        return __ws.y()
      }
    })()`)
    let last: Buffer | null = null
    for (const [i, fr] of plan.entries()) {
      o.signal?.throwIfAborted()
      const { from, to } = fr.segment
      scroll.push(await tab.tick<number>(dt, `__step(${from},${to},${fr.progress},${anchorFor(from)},${anchorFor(to)})`))
      last = (await settledFrame(tab, dt)) ?? last
      if (!last) throw new Error('Chrome returned no picture.')
      await enc.write(last)
      const picture = o.pictures?.get(i)
      if (picture) {
        // The same moment once more, but sharper than a frame of a video has to be.
        const sharp = await tab.frame(0.01, { format: 'png' })
        if (sharp) await writeFile(picture, sharp)
      }
      o.onFrame?.(last)
      o.onProgress('recording', i + 1, plan.length)
    }
    o.onProgress('finishing', plan.length, plan.length)
    await enc.finish()
    return { scroll, frames: plan.length, introFrames }
  } catch (e) {
    await enc?.kill()
    o.signal?.throwIfAborted()
    throw e
  } finally {
    await tab.close()
  }
}

import { rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  FORMATS, PAGE_WIDTH, VIEW_HEIGHT, planFrames,
  type Aspect, type FormatId, type Section, type Timeline,
} from '../shared/timeline'
import { LostFrame, PageError, Tab } from './chrome'
import { Encoder, ffmpeg } from './encode'

export interface Scouted {
  title: string
  height: number
  sections: Section[]
  /** Done when page.png and map.jpg have been replaced by the good version. */
  photo: Promise<void>
}

/** Open the page like a visitor, find its sections and photograph all of it. */
export async function scout(url: string, aspect: Aspect, dir: string, signal?: AbortSignal, careful = true): Promise<Scouted> {
  const tab = await Tab.open({ url, viewHeight: VIEW_HEIGHT[aspect], scale: 1, stepped: false, signal })
  try {
    const found = await tab.run<Omit<Scouted, 'photo'>>('__ws.scout()')
    if (found.height > 60000) throw new PageError('This page keeps growing as it scrolls, so it can’t be measured.')
    await quickPhoto(tab, found.height, dir)
    // The quick picture will do if this doesn't work out.
    const photo = (careful ? carefulPhoto(tab, VIEW_HEIGHT[aspect], dir) : Promise.resolve()).catch(() => {}).finally(() => tab.close())
    return { ...found, photo }
  } catch (e) {
    await tab.close()
    throw e
  }
}

/** The whole page at once. Fast, but sites often blank out what isn't in the window. */
async function quickPhoto(tab: Tab, height: number, dir: string) {
  const SLICE = 4000
  const full = path.join(dir, 'page.png')
  const parts: string[] = []
  for (let y = 0; y < height; y += SLICE) {
    const shot = await tab.cdp.send('Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true, optimizeForSpeed: true,
      clip: { x: 0, y, width: PAGE_WIDTH, height: Math.min(SLICE, height - y), scale: 1 },
    })
    const f = path.join(dir, `slice-${parts.length}.png`)
    await writeFile(f, Buffer.from(shot.data, 'base64'))
    parts.push(f)
  }
  const stack = parts.length > 1 ? ['-filter_complex', `vstack=inputs=${parts.length}`] : []
  await ffmpeg(['-loglevel', 'error', ...parts.flatMap((p) => ['-i', p]), ...stack, '-frames:v', '1', full])
  await makeMap(full, dir)
  await Promise.all(parts.map((p) => unlink(p)))
}

async function makeMap(full: string, dir: string) {
  await ffmpeg(['-loglevel', 'error', '-i', full, '-vf', 'scale=960:-2', '-q:v', '4', '-frames:v', '1', path.join(dir, 'map-new.jpg')])
  await rename(path.join(dir, 'map-new.jpg'), path.join(dir, 'map.jpg'))
}

/**
 * The page as a visitor sees it: scroll down, and keep only the middle of each
 * view, where everything has faded in.
 */
async function carefulPhoto(tab: Tab, viewHeight: number, dir: string) {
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
  const cut = parts.map((p, i) => `[${i}]crop=${PAGE_WIDTH}:${p.height}:0:${p.from}[p${i}]`).join(';')
  const join = parts.length > 1 ? `${parts.map((_, i) => `[p${i}]`).join('')}vstack=inputs=${parts.length}[all]` : '[p0]null[all]'
  const full = path.join(dir, 'page-new.png')
  await ffmpeg(['-loglevel', 'error', ...parts.flatMap((p) => ['-i', p.file]), '-filter_complex', `${cut};${join}`, '-map', '[all]', '-frames:v', '1', full])
  await makeMap(full, dir)
  await rename(full, path.join(dir, 'page.png'))
  await Promise.all(parts.map((p) => unlink(p.file)))
}

export interface PreviewInfo {
  frames: number
  fps: number
  /** Page pixels between two frames. */
  step: number
}

const PREVIEW_SIZE: Record<Aspect, [number, number]> = { '16x9': [1080, 608], '9x16': [720, 1280], '1x1': [720, 720] }

async function openStepped(url: string, viewHeight: number, scale: number, signal?: AbortSignal) {
  for (let again = true; ; again = false) {
    const tab = await Tab.open({ url, viewHeight, scale, stepped: true, signal })
    try {
      await tab.quiet(1500)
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
  url: string, aspect: Aspect, file: string, onProgress: (p: number) => void, signal?: AbortSignal,
): Promise<PreviewInfo> {
  const [width, height] = PREVIEW_SIZE[aspect]
  const fps = 30
  const tab = await openStepped(url, VIEW_HEIGHT[aspect], width / PAGE_WIDTH, signal)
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
  format: FormatId
  fps: number
  timeline: Timeline
  /** Sections measured earlier, to notice if the layout has moved since. */
  sections: Section[]
  file: string
  onProgress: (phase: 'opening' | 'recording' | 'finishing', done: number, total: number) => void
  signal?: AbortSignal
}

export async function renderVideo(o: RenderOptions): Promise<{ scroll: number[]; frames: number }> {
  const f = FORMATS[o.format]
  const plan = planFrames(o.timeline, o.fps)
  const dt = 1000 / o.fps
  o.onProgress('opening', 0, plan.length)
  const tab = await openStepped(o.url, VIEW_HEIGHT[f.aspect], f.width / PAGE_WIDTH, o.signal)
  const enc = new Encoder({ file: o.file, fps: o.fps, width: f.width, height: f.height })
  const scroll: number[] = []
  try {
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
      o.onProgress('recording', i + 1, plan.length)
    }
    o.onProgress('finishing', plan.length, plan.length)
    await enc.finish()
    return { scroll, frames: plan.length }
  } catch (e) {
    await enc.kill()
    o.signal?.throwIfAborted()
    throw e
  } finally {
    await tab.close()
  }
}

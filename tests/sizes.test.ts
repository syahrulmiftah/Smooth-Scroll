import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanSettings } from '../shared/settings'
import { FFMPEG, ffmpeg } from '../server/encode'
import { recordPreview, renderVideo, scout } from '../server/record'
import { DEFAULTS, FORMATS, MAX_PIXELS, VIEW_HEIGHT, shapeOf, timelineFor, viewOf, type FormatId, type Settings } from '../shared/timeline'
import type { Scan } from '../shared/api'
import { servePages } from './serve'

const dir = path.resolve('.work/sizes')
let site: Awaited<ReturnType<typeof servePages>>
beforeAll(async () => {
  rmSync(dir, { recursive: true, force: true })
  site = await servePages()
})
afterAll(() => site.close())
const folder = (n: string) => { const d = path.join(dir, n); mkdirSync(d, { recursive: true }); return d }
/** Every pixel as red, green, blue. */
const pixels = (f: string) => spawnSync(FFMPEG, ['-loglevel', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2 ** 31 - 1 }).stdout

async function make(page: string, over: Partial<Settings>, name: string) {
  const s: Settings = { ...DEFAULTS, fps: 30, speed: 2000, still: 0.2, maxClip: 5, ...over }
  const url = `${site.base}/${page}.html`
  const work = folder(name)
  const shape = shapeOf(s)
  const heard: Omit<Scan, 'live'>[] = []
  let pictures = 0
  const found = await scout(url, shape.view, work, undefined, true, (a, live) => { heard.push(a); if (live) pictures++ })
  await found.photo
  const file = path.join(work, 'out.mp4')
  const timeline = timelineFor(s, found, [])
  await renderVideo({ url, format: shape, fps: s.fps, timeline, sections: found.sections, file, onProgress: () => {} })
  return { found, shape, timeline, file, photo: path.join(work, 'page.png'), map: path.join(work, 'map.jpg'), heard, pictures, work, url }
}

describe('sizes', () => {
  it('keeps the four standard formats exactly as they were', () => {
    for (const id of Object.keys(FORMATS) as FormatId[]) {
      const f = FORMATS[id]
      expect(shapeOf({ ...DEFAULTS, format: id, clean: false })).toMatchObject({ width: f.width, height: f.height, view: f.aspect })
      expect(viewOf(f.aspect)).toEqual({ width: 1440, height: VIEW_HEIGHT[f.aspect], clean: false })
    }
  })

  it('only ever makes sizes that work', () => {
    for (const screen of [320, 390, 821, 1440, 1920]) for (const videoWidth of [240, 241, 1080, 2561, 3840]) for (const videoHeight of [240, 999, 1350, 2160, 3840]) {
      const s = shapeOf(cleanSettings({ format: 'custom', screen, videoWidth, videoHeight }))
      expect(s.width % 2 + s.height % 2, JSON.stringify(s)).toBe(0)
      expect(s.width * s.height).toBeLessThanOrEqual(MAX_PIXELS)
      expect(viewOf(s.view), s.view).not.toBeNull()
    }
    for (const bad of ['', '16x10', '100x900', '390x9999', '16x9-x', '../16x9', '9999x810']) expect(viewOf(bad), bad).toBeNull()
  })

  it.concurrent('records the phone layout in a custom size', async () => {
    const v = await make('phone', { format: 'custom', screen: 390, videoWidth: 1080, videoHeight: 1350, pauseMode: 'sections' }, 'phone')
    expect(v.found.height).toBe(3600)
    expect(v.found.sections.length).toBe(4)
    expect(v.timeline.stops.length).toBeGreaterThan(1)
    expect(await ffmpeg(['-i', v.file, '-f', 'null', '-'])).toMatch(/h264.*1080x1350.*30 fps/)
    const rgb = pixels(v.file)
    for (const [r, g, b] of [0, 1080 * 1350 * 40 - 1].map((p) => [...rgb.subarray(p * 3, p * 3 + 3)])) {
      expect(g).toBeGreaterThan(140); expect(r).toBeLessThan(40); expect(b).toBeLessThan(40)
    }
    expect(await ffmpeg(['-i', v.photo, '-f', 'null', '-'])).toMatch(/780x7200/)
    const p = await recordPreview(v.url, v.shape.view, path.join(v.work, 'preview.mp4'), () => {})
    expect(p.frames).toBeGreaterThan(100)
    // The loading screen hears about every step, in order, with pictures.
    const phases = v.heard.map((h) => h.phase)
    expect([...new Set(phases)]).toEqual(['opening', 'reading', 'sections', 'done'])
    expect(v.pictures).toBeGreaterThan(1)
    expect(v.heard.at(-1)!.found).toBe(4)
  }, 90000)
})

describe('cookie banners and chat bubbles', () => {
  const at = (rgb: Buffer, w: number, x: number, y: number) => [...rgb.subarray((y * w + x) * 3, (y * w + x) * 3 + 3)]
  const dark = (c: number[]) => Math.max(...c) < 60
  const blue = (c: number[]) => c[2] > 150 && c[0] < 60

  it.concurrent('are gone from the video and the picture, and the site’s own parts stay', async () => {
    const v = await make('banners', { clean: true }, 'clean')
    expect(v.found.height).toBe(3600)
    expect(v.timeline.end).toBeGreaterThan(2000)
    const rgb = pixels(v.file)
    const frames = rgb.length / (1920 * 1080 * 3)
    expect(frames).toBeGreaterThan(50)
    for (let f = 0; f < frames; f++) {
      const one = rgb.subarray(f * 1920 * 1080 * 3, (f + 1) * 1920 * 1080 * 3)
      expect(blue(at(one, 1920, 960, 20)), `header in frame ${f}`).toBe(true)
      expect(blue(at(one, 1920, 100, 1030)), `own button in frame ${f}`).toBe(true)
      expect(Math.min(...at(one, 1920, 1860, 1020)), `chat in frame ${f}`).toBeGreaterThan(200)
      expect(Math.min(...at(one, 1920, 1700, 1010)), `late banner in frame ${f}`).toBeGreaterThan(200)
      expect(dark(at(one, 1920, 1500, 700)), `cookie wall in frame ${f}`).toBe(false)
      expect(Math.min(...at(one, 1920, 1900, 540)), `dimming in frame ${f}`).toBeGreaterThan(200)
    }
    expect(v.found.sections.some((s) => /baked daily/.test(s.label))).toBe(true)
  }, 90000)

  it.concurrent('are recorded when the switch is off', async () => {
    const s = { ...DEFAULTS, clean: false, fps: 30 as const, speed: 2000, maxClip: 5 }
    const work = folder('dirty')
    const found = await scout(`${site.base}/banners.html`, shapeOf(s).view, work, undefined, false)
    expect(found.sections.length).toBeGreaterThan(2)
    expect(dark(at(pixels(path.join(work, 'page.png')), 1440, 720, 460))).toBe(true)
  }, 60000)
})

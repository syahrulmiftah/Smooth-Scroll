import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { keepBackground } from '../server/cover'
import { FFMPEG } from '../server/encode'
import { Queue } from '../server/queue'
import { aspectIn, coverSvg, pageIn } from '../shared/frame'
import { cleanSettings } from '../shared/settings'
import { buildTimeline, DEFAULTS, framePosition, planFrames, positionAt, shapeOf, shotsOf, viewOf, type Settings } from '../shared/timeline'
import { servePages } from './serve'

let site: Awaited<ReturnType<typeof servePages>>
let root = ''
beforeAll(async () => { site = await servePages(); root = mkdtempSync(path.join(os.tmpdir(), 'output-')); process.env.SCROLL_SAVE = root })
afterAll(() => { site.close(); rmSync(root, { recursive: true, force: true }); delete process.env.SCROLL_SAVE })

/** Every frame of a video or GIF, as RGB. */
function frames(file: string, width: number, height: number) {
  const raw = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 2e9 })
  const size = width * height * 3
  return Array.from({ length: raw.length / size }, (_, i) => raw.subarray(i * size, (i + 1) * size))
}
const at = (f: Buffer, width: number, x: number, y: number) => [...f.subarray((y * width + x) * 3, (y * width + x) * 3 + 3)]
const near = (a: number[], b: number[], by = 12) => a.every((v, i) => Math.abs(v - b[i]) <= by)
const apart = (a: Buffer, b: Buffer) => { let s = 0; for (let i = 0; i < a.length; i += 7) s += Math.abs(a[i] - b[i]); return s / (a.length / 7) }
const SMALL: Partial<Settings> = { format: 'custom', videoWidth: 640, videoHeight: 360, fps: 30, still: 0.5, pauseLength: 0.3, speed: 3000 }

async function make(page: string, over: Partial<Settings>) {
  const q = new Queue()
  q.add([{ url: `${site.base}/${page}.html`, settings: { ...DEFAULTS, ...SMALL, ...over } }])
  q.start()
  await q.wait(100_000)
  expect(q.items[0].state.error).toBeUndefined()
  return q.items[0]
}

describe('a frame around the page', () => {
  it('fits in every size, keeps the shape of the page, and leaves the view alone', () => {
    for (const frame of ['plain', 'browser', 'phone'] as const) for (const [w, h] of [[1920, 1080], [1080, 1920], [1080, 1080], [1200, 630], [3840, 2160]]) for (const frameSpace of [0, 8, 25]) {
      const p = pageIn({ frame, frameSpace }, w, h)
      expect(Math.abs(p.height / p.width - aspectIn(frame, w, h)), `${frame} ${w}×${h}`).toBeLessThan(0.02)
      expect([p.x % 2, p.y % 2, p.width % 2, p.height % 2]).toEqual([0, 0, 0, 0])
      const margin = (Math.min(w, h) * frameSpace) / 100
      for (const room of [p.x, p.y, w - p.x - p.width, h - p.y - p.height]) expect(room).toBeGreaterThanOrEqual(Math.floor(margin) - 2)
    }
    // So the page doesn't have to be measured again for a window around it.
    expect(shapeOf({ ...DEFAULTS, frame: 'browser' }).view).toBe(shapeOf(DEFAULTS).view)
    expect(viewOf(shapeOf({ ...DEFAULTS, frame: 'phone', screen: 390 }).view)).toMatchObject({ width: 390, height: 844 })
  })
  it('can’t be used to slip something into the drawing', () => {
    expect(coverSvg({ ...DEFAULTS, frame: 'browser' }, 1920, 1080, '"><script>alert(1)</script>')).not.toContain('<script')
    expect(cleanSettings({ colour: 'red"/><script>', backgroundPicture: '../../secret', shotSizes: [{ width: 5, height: 1e9 }, 'x', null, { width: 1000, height: 1000, name: '  a  ' }] }))
      .toMatchObject({ colour: DEFAULTS.colour, backgroundPicture: '', shotSizes: [{ width: 200, height: 500 }, { width: 1000, height: 1000, name: 'a' }] })
  })
  it('is in the video, with its background around the page', async () => {
    const item = await make('ruler', { frame: 'browser', background: 'colour', colour: '#2255cc', frameShadow: 0, pauseMode: 'none' })
    const all = frames(item.file!, 640, 360)
    expect(all.length).toBe(item.state.frames)
    const p = pageIn({ frame: 'browser', frameSpace: 8 }, 640, 360)
    for (const f of [all[0], all[Math.floor(all.length / 2)], all.at(-1)!]) {
      for (const [x, y] of [[4, 4], [635, 355], [4, 180], [320, 4]]) expect(near(at(f, 640, x, y), [0x22, 0x55, 0xcc]), `${x},${y}: ${at(f, 640, x, y)}`).toBe(true)
      // The bar of the window, right above the page.
      expect(near(at(f, 640, p.x + 60, p.y - 4), [0xf4, 0xf4, 0xf5])).toBe(true)
    }
    // The page moves inside it.
    expect(apart(all[0], all.at(-1)!)).toBeGreaterThan(1)
  }, 110_000)
  it('is around clips, pictures and an own background, too', async () => {
    const photo = path.join(root, 'photo.png')
    execFileSync(FFMPEG, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=#aa3311:s=900x700', '-frames:v', '1', photo])
    const name = await keepBackground(readFileSync(photo))
    expect(await keepBackground(readFileSync(photo))).toBe(name)
    writeFileSync(path.join(root, 'no.txt'), 'hello')
    await expect(keepBackground(readFileSync(path.join(root, 'no.txt')))).rejects.toThrow('couldn’t be read')
    const item = await make('semantic', { frame: 'phone', screen: 390, background: 'picture', backgroundPicture: name, clips: true, pictures: 'png', wholePage: false, maxClip: 5 })
    const home = path.dirname(item.file!)
    for (const sub of ['clips', 'pictures']) {
      const [first] = readdirSync(path.join(home, sub))
      const [f] = frames(path.join(home, sub, first), 640, 360)
      expect(near(at(f, 640, 20, 180), [0xaa, 0x33, 0x11]), `${sub}: ${at(f, 640, 20, 180)}`).toBe(true)
      // The phone is tall and narrow, in the middle.
      expect(near(at(f, 640, 320, 180), [0xaa, 0x33, 0x11])).toBe(false)
    }
  }, 110_000)
})

describe('a video that repeats', () => {
  it('goes back to the top, and that isn’t one more section', () => {
    const s = { ...DEFAULTS, loop: true, loopTime: 2 }
    const plain = buildTimeline(DEFAULTS, 3000, [1000, 2000])
    const tl = buildTimeline(s, 3000, [1000, 2000])
    expect(tl.duration).toBeCloseTo(plain.duration + 2.4, 5)
    expect(positionAt(tl, tl.duration)).toBe(0)
    expect(positionAt(tl, plain.duration)).toBe(3000)
    const ys = planFrames(tl, 60).slice(-60).map(framePosition)
    for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeLessThanOrEqual(ys[i - 1])
    expect(shotsOf(tl, 60, [])).toEqual(shotsOf(plain, 60, []))
    // Also without a rest at the end.
    expect(shotsOf(buildTimeline({ ...s, still: 0 }, 3000, [1000]), 60, [])).toEqual(shotsOf(buildTimeline({ ...DEFAULTS, still: 0 }, 3000, [1000]), 60, []))
    expect(buildTimeline(s, 0, []).segments.some((g) => g.back)).toBe(false)
  })
  it('ends on the picture it begins with, even while things move on the page', async () => {
    const item = await make('ruler', { loop: true, loopTime: 1, pauseMode: 'none' })
    const all = frames(item.file!, 640, 360)
    expect(all.length).toBe(item.state.frames)
    expect(apart(all[0], all.at(-1)!)).toBeLessThan(1.5)
    // Before the way back it was somewhere else.
    expect(apart(all[0], all[all.length - 45])).toBeGreaterThan(2)
  }, 110_000)
})

describe('GIFs', () => {
  it('are made of each section and the whole video, and repeat forever', async () => {
    const item = await make('semantic', { gif: 'both', gifWidth: 480, gifFps: 10 })
    const dir = path.join(path.dirname(item.file!), 'gifs')
    const names = readdirSync(dir)
    expect(names.length).toBe(item.shots! + 1)
    const whole = names.find((n) => !/^\d\d-/.test(n))!
    const bytes = readFileSync(path.join(dir, whole))
    expect(bytes.subarray(0, 6).toString()).toBe('GIF89a')
    expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([480, 270])
    // Zero times means forever.
    const loop = bytes.indexOf('NETSCAPE2.0')
    expect(bytes.readUInt16LE(loop + 13)).toBe(0)
    expect(Math.abs(frames(path.join(dir, whole), 480, 270).length - item.duration! * 10)).toBeLessThan(3)
    expect(item.gifBytes).toBe(names.reduce((n, f) => n + readFileSync(path.join(dir, f)).length, 0))
  }, 110_000)
})

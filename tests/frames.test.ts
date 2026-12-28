import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FFMPEG } from '../server/encode'
import { renderVideo, scout } from '../server/record'
import { DEFAULTS, FORMATS, framePosition, planFrames, timelineFor, type FormatId, type Settings } from '../shared/timeline'
import { servePages } from './serve'

/**
 * Reads the numbers printed in ruler.html back out of the finished MP4. This is
 * the strictest check there is: every frame must show the right scroll position,
 * the page's script must have run exactly once per frame, and CSS animations
 * must have moved by exactly one frame's worth of time.
 */
let site: Awaited<ReturnType<typeof servePages>>
const dir = path.resolve('.work/frames')
beforeAll(async () => {
  mkdirSync(dir, { recursive: true })
  site = await servePages()
})
afterAll(() => site.close())

function readBack(file: string, format: FormatId) {
  const { width: W, height: H } = FORMATS[format]
  const k = W / 1440
  const raw = spawnSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 2 ** 31 - 1 }).stdout
  const frames = []
  for (let f = 0; f < raw.length / (W * H); f++) {
    const px = (x: number, y: number) => raw[f * W * H + Math.round(y * k) * W + Math.round(x * k)]
    const bits = (x0: number, y: number) => {
      let n = 0
      for (let b = 0; b < 12; b++) if (px(x0 + b * 32 + 15, y) < 128) n |= 1 << b
      return n
    }
    // The gap between cells is white except where a row's 4 px line crosses it.
    // Its centre of darkness gives the position to a fraction of a pixel.
    let from = Math.ceil(8 * k)
    const dark = (row: number) => 255 - raw[f * W * H + row * W + Math.round(31 * k)]
    while (dark(from) > 60) from++
    while (dark(from) < 60) from++
    let sum = 0
    let weight = 0
    for (let r = from - 4; r < from + 10; r++) { const d = Math.max(0, dark(r) - 20); sum += d * (r + 0.5); weight += d }
    const top = sum / weight / k - 2
    let bar = 800
    while (px(bar, 130) > 128) bar += 0.5
    frames.push({ y: bits(0, top + 34) * 64 - top, count: bits(800, 30), bar })
  }
  return frames
}

describe('the Framer badge', () => {
  it.concurrent('is left out of the video and the picture, and nothing else is', async () => {
    const work = path.join(dir, 'badge')
    mkdirSync(work, { recursive: true })
    const url = `${site.base}/badge.html`
    const found = await scout(url, '16x9', work)
    await found.photo
    const file = path.join(work, 'out.mp4')
    const timeline = timelineFor({ ...DEFAULTS, fps: 30, speed: 2000, still: 0.2, maxClip: 5 }, found, [])
    await renderVideo({ url, format: '1080p', fps: 30, timeline, sections: found.sections, file, onProgress: () => {} })
    const gray = (f: string) => spawnSync(FFMPEG, ['-loglevel', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 2 ** 31 - 1 }).stdout
    const video = gray(file)
    const size = 1920 * 1080
    expect(video.length / size).toBeGreaterThan(60)
    for (let f = 0; f < video.length / size; f++) {
      // The badge would be a black box in the bottom right corner, the site's own button in the bottom left.
      expect(video[f * size + 1020 * 1920 + 1800], `badge in frame ${f}`).toBeGreaterThan(200)
      expect(video[f * size + 1020 * 1920 + 100], `button in frame ${f}`).toBeLessThan(60)
    }
    const picture = gray(path.join(work, 'page.png'))
    for (let y = 700; y < found.height; y += 10) expect(picture[y * 1440 + 1350], `badge in picture at ${y}`).toBeGreaterThan(200)
  }, 60000)
})

describe('the full-page picture', () => {
  it.concurrent('joins its slices without a gap, repeat or leftover bar', async () => {
    const work = path.join(dir, 'photo')
    mkdirSync(work, { recursive: true })
    const found = await scout(`${site.base}/ruler.html`, '16x9', work)
    await found.photo
    const raw = spawnSync(FFMPEG, ['-loglevel', 'error', '-i', path.join(work, 'page.png'), '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 2 ** 30 }).stdout
    expect(raw.length).toBe(1440 * found.height)
    const dark = (x: number, y: number) => raw[y * 1440 + x] < 128
    for (let n = 0; n * 64 < found.height; n++) {
      let read = 0
      for (let b = 0; b < 12; b++) if (dark(b * 32 + 15, n * 64 + 34)) read |= 1 << b
      expect(read, `row ${n}`).toBe(n)
      expect(dark(31, n * 64 + 1) && !dark(31, n * 64 + 6), `line of row ${n}`).toBe(true)
      // The floating strip belongs in the first view only.
      if (n > 4) for (let x = 800; x < 1400; x += 9) expect(dark(x, n * 64 + 34), `strip at row ${n}`).toBe(false)
    }
  }, 60000)
})

describe('every frame of the finished video', () => {
  it.concurrent('keeps background workers in time', async () => {
    const s: Settings = { ...DEFAULTS, fps: 30, speed: 2000, still: 0, maxClip: 5 }
    const timeline = timelineFor(s, { height: 4000, sections: [] }, [])
    const file = path.join(dir, 'worker.mp4')
    await renderVideo({ url: `${site.base}/worker.html`, format: '1080p', fps: 30, timeline, sections: [], file, onProgress: () => {} })
    const W = 1920
    const raw = spawnSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 2 ** 31 - 1 }).stdout
    // Where the bar is, in page pixels, in frame f at height y.
    const bar = (f: number, y: number) => {
      const row = f * W * 1080 + Math.round(y * (W / 1440)) * W
      let x = 0
      while (x < W && raw[row + x] > 128) x++
      return x / (W / 1440)
    }
    for (const y of [150, 350]) {
      const steps: number[] = []
      for (let f = 1; f < raw.length / (W * 1080); f++) steps.push((bar(f, y) - bar(f - 1, y) + 1100) % 1100)
      expect(steps.length).toBeGreaterThan(80)
      // 1/30 s is 3.33 px of bar movement, every single frame.
      expect(steps.filter((d) => Math.abs(d - 10 / 3) > 1.6), `canvas at ${y}`).toEqual([])
    }
  }, 60000)

  const cases: [string, FormatId, 60 | 30, Partial<Settings>][] = [
    ['ruler', '1080p', 60, { motion: 'smooth', strength: 100 }],
    ['redirect', '1080p', 30, { motion: 'glide', strength: 200 }],
  ]
  it.concurrent.each(cases)('%s in %s at %i fps shows the right moment', async (page, format, fps, over) => {
    const s: Settings = { ...DEFAULTS, format, fps, speed: 2000, still: 0.2, maxClip: 5, pauseMode: 'even', evenCount: 1, pauseLength: 0.3, ...over }
    const timeline = timelineFor(s, { height: 4500, sections: [] }, [])
    const file = path.join(dir, `${page}.mp4`)
    await renderVideo({ url: `${site.base}/${page}.html`, format, fps, timeline, sections: [], file, onProgress: () => {} })
    const want = planFrames(timeline, fps).map(framePosition)
    const got = readBack(file, format)
    expect(got.length).toBe(want.length)
    const wrong: string[] = []
    got.forEach((g, i) => {
      if (Math.abs(g.y - want[i]) > 1) wrong.push(`frame ${i}: at ${g.y.toFixed(1)}, expected ${want[i].toFixed(1)}`)
      if (i && ((g.count - got[i - 1].count + 4096) & 4095) !== 1) wrong.push(`frame ${i}: script ran ${g.count - got[i - 1].count} times`)
      const moved = (g.bar - got[0].bar + 600) % 600
      if (Math.abs(moved - (i * 60) / fps) > 1.5) wrong.push(`frame ${i}: animation at ${moved}, expected ${(i * 60) / fps}`)
    })
    console.log(`${page}: ${got.length} frames, largest position error ${Math.max(...got.map((g, i) => Math.abs(g.y - want[i]))).toFixed(2)} px`)
    expect(wrong).toEqual([])
  }, 60000)
})

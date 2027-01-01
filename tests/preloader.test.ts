import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { FFMPEG } from '../server/encode'
import { DEFAULTS } from '../shared/timeline'
import { openQueue } from './queue-kit'

const { site, folder, ask, links, start, finish } = await openQueue('preloader videos')
const W = 192
const H = 108
/** Every frame, small and in grey. */
function read(file: string) {
  const raw = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1e9 })
  return Array.from({ length: raw.length / (W * H) }, (_, i) => raw.subarray(i * W * H, (i + 1) * W * H))
}
/** How much of this row is white, from 0 to 1. */
const white = (frame: Buffer, y: number) => { let n = 0; for (let x = 0; x < W; x++) n += frame[y * W + x]; return n / W / 255 }

it('records the loading animation evenly, rests, and then scrolls', async () => {
  const settings = { ...DEFAULTS, fps: 30, speed: 2000, still: 0.4, pauseLength: 0.3, preloader: true, preloaderHold: 0.5, clips: true }
  await links({ links: `${site.base}/preloader.html`, screens: [1440], settings })
  await start()
  const { items: [v] } = await finish()
  expect(v.state.error).toBeUndefined()
  const frames = read(v.file!)
  expect(frames.length).toBe(v.state.frames)
  expect(v.duration! * 30).toBeCloseTo(frames.length, 0)

  // Both bars, one moved by a script and one by a style, grow by the same bit in every frame.
  for (const y of [20, 80]) {
    const grow = frames.slice(0, 62).map((f) => white(f, y))
    const from = grow.findIndex((p) => p > 0.05)
    const to = grow.findIndex((p) => p > 0.95)
    expect(to - from, `row ${y}`).toBeGreaterThan(50)
    for (let i = from + 1; i < to; i++) expect(Math.abs(grow[i] - grow[i - 1] - 1 / 60), `row ${y}, frame ${i}`).toBeLessThan(0.008)
  }
  // Then the page itself, green, at rest for the hold and for the still at the top.
  const page = frames.findIndex((f) => f[100 * W + 180] > 60 && f[100 * W + 180] < 140)
  expect(page).toBeGreaterThan(58)
  expect(page).toBeLessThan(75)
  const heading = (f: Buffer) => f.subarray(0, W * 20)
  const moves = frames.findIndex((f, i) => i > page + 2 && heading(f).some((v2, k) => Math.abs(v2 - heading(frames[page + 2])[k]) > 40))
  expect(Math.abs(moves - page - 0.9 * 30), 'the rest before it scrolls').toBeLessThanOrEqual(5)

  // The clips come from the scrolling part alone.
  const inside = path.join(folder, v.batch!, '127.0.0.1-preloader')
  const clips = readdirSync(path.join(inside, 'clips'))
  const total = clips.reduce((n, c) => n + read(path.join(inside, 'clips', c)).length, 0)
  expect(total).toBeLessThan(frames.length - 60)
  await ask('/api/queue?what=all', 'DELETE')
}, 120000)

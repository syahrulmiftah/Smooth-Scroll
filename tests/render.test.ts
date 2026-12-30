import { mkdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ffmpeg } from '../server/encode'
import { recordPreview, renderVideo, scout } from '../server/record'
import { DEFAULTS, FORMATS, timelineFor, type FormatId, type Settings } from '../shared/timeline'
import { servePages } from './serve'

const dir = path.resolve('.work/render')
let site: Awaited<ReturnType<typeof servePages>>
beforeAll(async () => {
  mkdirSync(dir, { recursive: true })
  site = await servePages()
})
afterAll(() => site.close())

async function make(page: string, over: Partial<Settings> & { format?: FormatId }, name: string) {
  const s = { ...DEFAULTS, format: '1080p' as FormatId, ...over }
  const url = `${site.base}/${page}.html`
  const work = path.join(dir, name)
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
  const found = await scout(url, FORMATS[s.format].aspect, work, undefined, false)
  const timeline = timelineFor(s, found, [])
  const file = path.join(work, 'out.mp4')
  const t0 = performance.now()
  const r = await renderVideo({ url, format: s.format, fps: s.fps, timeline, sections: found.sections, file, onProgress: () => {} })
  const ms = (performance.now() - t0) / r.frames
  return { s, found, timeline, file, ...r, ms }
}

describe('finished videos', () => {
  const cases: [FormatId, 60 | 30, string][] = [['1080p', 60, 'semantic'], ['1080p', 30, 'headings'], ['1x1', 30, 'semantic'], ['9x16', 30, 'inner'], ['4k', 30, 'snap']]
  it.concurrent.each(cases)('%s at %i fps (%s): size, length and pauses are exact', async (format, fps, page) => {
    const v = await make(page, { format, fps, motion: 'steady', pauseMode: 'sections', pauseLength: 0.5, speed: 2000, still: 0.5 }, `${format}-${fps}`)
    expect(v.timeline.stops.length).toBeGreaterThan(0)

    // Every pause: the exact number of frames, in exactly one place, on the section.
    for (const y of v.timeline.stops) {
      const at = v.scroll.filter((p) => Math.abs(p - y) < 1)
      expect(at.length, `frames held at ${y}`).toBeGreaterThanOrEqual(0.5 * fps)
      expect(new Set(at.slice(1, -1)).size).toBe(1)
    }
    // Read the file back and look for stillness in the picture itself.
    const log = await ffmpeg(['-i', v.file, '-vf', `freezedetect=n=0.0003:d=${0.5 - 2.5 / fps}`, '-f', 'null', '-'])
    const { width, height } = FORMATS[format]
    expect(log).toMatch(new RegExp(`h264.*${width}x${height}.*\\b${fps} fps`))
    expect(log).toContain('bt709')
    expect(+log.match(/frame=\s*(\d+)(?!.*frame=)/s)![1]).toBe(v.frames)
    expect(v.frames).toBe(Math.round(v.timeline.duration * fps))
    const stills = [...log.matchAll(/freeze_start: ([\d.]+)/g)].map((m) => +m[1])
    const holds = v.timeline.segments.filter((g) => g.kind === 'hold').map((g) => g.start)
    expect(stills.length, `still moments ${stills} expected ${holds}`).toBe(holds.length)
    stills.forEach((t, i) => expect(Math.abs(t - holds[i]), `still ${i} at ${t}`).toBeLessThan(2.5 / fps))
    console.log(`${format}@${fps} ${page}: ${v.frames} frames, ${v.ms.toFixed(0)} ms each, stops ${v.timeline.stops}`)
  }, 90000)

  it.concurrent('follows a section that moved after it was measured', async () => {
    const s = { ...DEFAULTS, fps: 30 as const, pauseMode: 'sections' as const, speed: 2000, still: 0 }
    const url = `${site.base}/semantic.html`
    const work = path.join(dir, 'moved')
    mkdirSync(work, { recursive: true })
    const found = await scout(url, '16x9', work, undefined, false)
    const timeline = timelineFor(s, found, [])
    // Pretend everything below the hero was measured 90 px too high.
    const wrong = found.sections.map((x, i) => (i ? { ...x, top: x.top - 90, stop: x.stop - 90 } : x))
    const off = { ...timeline, segments: timeline.segments.map((g) => ({ ...g, from: g.from && g.from < timeline.end ? g.from - 90 : g.from, to: g.to && g.to < timeline.end ? g.to - 90 : g.to })) }
    const r = await renderVideo({ url, format: '1080p', fps: 30, timeline: off, sections: wrong, file: path.join(work, 'o.mp4'), onProgress: () => {} })
    for (const y of timeline.stops) expect(r.scroll.filter((p) => Math.abs(p - y) < 1).length).toBeGreaterThanOrEqual(24)
  }, 60000)

  it.concurrent('can be cancelled halfway', async () => {
    const work = path.join(dir, 'cancel')
    mkdirSync(work, { recursive: true })
    const stop = new AbortController()
    const found = { height: 3432, sections: [] }
    const run = renderVideo({
      url: `${site.base}/semantic.html`, format: '1080p', fps: 60, timeline: timelineFor(DEFAULTS, found, []), sections: [],
      file: path.join(work, 'o.mp4'), signal: stop.signal,
      onProgress: (_p, done) => { if (done === 20) stop.abort() },
    })
    await expect(run).rejects.toThrow(/abort/i)
  }, 40000)

  it.concurrent('records a preview that covers the whole page', async () => {
    const work = path.join(dir, 'preview')
    mkdirSync(work, { recursive: true })
    const f = path.join(work, 'p.mp4')
    const p = await recordPreview(`${site.base}/reveal.html`, '16x9', f, () => {})
    const log = await ffmpeg(['-i', f, '-f', 'null', '-'])
    expect(+log.match(/frame=\s*(\d+)(?!.*frame=)/s)![1]).toBe(p.frames)
    expect(log).toMatch(/1080x608/)
  }, 60000)
})

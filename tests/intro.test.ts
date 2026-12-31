import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'
import { FFMPEG } from '../server/encode'
import { renderVideo, scout } from '../server/record'
import { DEFAULTS, timelineFor } from '../shared/timeline'
import { servePages } from './serve'

it('starts after the loading animation', async () => {
  const site = await servePages()
  const dir = mkdtempSync(path.join(os.tmpdir(), 'intro-'))
  try {
    const url = `${site.base}/intro.html`
    const page = await scout(url, '16x9', dir, undefined, false)
    await page.photo
    expect(page.sections.map((s) => s.top)).toEqual([0, 1100, 2200])
    const file = path.join(dir, 'v.mp4')
    await renderVideo({
      url, format: '1080p', fps: 30, sections: page.sections, file, onProgress: () => {},
      timeline: timelineFor({ ...DEFAULTS, fps: 30, speed: 2000, still: 0.2 }, page, []),
    })
    const [r, g] = execFileSync(FFMPEG, ['-loglevel', 'error', '-i', file, '-frames:v', '1', '-vf', 'crop=8:8:1800:900,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])
    expect(r).toBeLessThan(40)
    expect(g).toBeGreaterThan(120)
  } finally {
    await site.close()
    rmSync(dir, { recursive: true, force: true })
  }
}, 90000)

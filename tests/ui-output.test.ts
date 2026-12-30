import { readFileSync } from 'node:fs'
import path from 'node:path'
import { ffmpeg } from '../server/encode'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
beforeAll(async () => { ui = await openUi(4392) })
afterAll(() => ui.close())

describe('making files', () => {
  it('loads a page', () => ui.load('semantic'), 60000)

  it('makes a video that can be cancelled, then a finished one', async () => {
    await ui.click('1:1')
    await ui.click('30 fps')
    await ui.click('No pauses')
    await ui.until(/1080×1080, 30 fps/)
    await ui.page.waitForFunction(() => !(document.querySelector('main button svg.lucide-download')!.closest('button')!.disabled), { timeout: 30000 })
    await ui.press('Download video')
    await ui.until('Opening the page|Recording frame')
    await ui.click('Cancel')
    await ui.page.waitForSelector('button::-p-text(Download video)', { timeout: 10000 })
    await ui.press('Download video')
    await ui.until('Your video is ready', 60000)
    const [name] = await ui.saved(1, 8000)
    expect(name).toBe('127.0.0.1-scroll-1x1-30fps.mp4')
    const log = await ffmpeg(['-i', path.join(ui.downloads, name), '-f', 'null', '-'])
    expect(log).toMatch(/1080x1080.*30 fps/)
    const length = +(await ui.text()).match(/Video\s*([\d.]+) s/)![1]
    expect(+log.match(/frame=\s*(\d+)(?!.*frame=)/s)![1] / 30).toBeCloseTo(length, 1)
    await ui.click('Back to options')
    await ui.page.waitForSelector('button::-p-text(Download video)')
  }, 90000)

  it('saves the whole page as a picture', async () => {
    await ui.press('Full-page screenshot')
    const all = await ui.saved(2, 20000)
    const png = all.find((f) => f.endsWith('.png'))!
    const buf = readFileSync(path.join(ui.downloads, png))
    expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1440, 3432])
  }, 30000)

  it('remembers settings after a reload and can reset them', async () => {
    await ui.page.reload()
    await ui.page.waitForSelector('[aria-label="1:1"]').catch(() => {})
    const on = () => ui.page.$$eval('[role=radio][data-state=on]', (l) => l.map((x) => x.textContent))
    expect(await on()).toEqual(['Smooth', 'No pauses', 'Computer', '1:1', '30 fps'])
    await ui.click('Reset to defaults')
    expect(await on()).toEqual(['Smooth', 'No pauses', 'Computer', '16:9 · 1080p', '60 fps'])
    expect(ui.problems.filter((p) => !/400|favicon/.test(p))).toEqual([])
  })
})

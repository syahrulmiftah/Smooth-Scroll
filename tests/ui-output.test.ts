import { readdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ffmpeg } from '../server/encode'
import { openUi, type Ui } from './ui-kit'

const folder = path.resolve('.work/ui videos')
process.env.SCROLL_SAVE = folder
let ui: Ui
beforeAll(async () => { rmSync(folder, { recursive: true, force: true }); ui = await openUi(4392) })
afterAll(() => ui.close())
const on = () => ui.page.$$eval('main [role=radio][data-state=on]', (l) => l.map((x) => x.textContent))

describe('making files', () => {
  it('loads a page', () => ui.load('semantic'), 60000)

  it('saves the whole page as a picture', async () => {
    await ui.tab('Extras')
    await ui.until('1440 × 3,432')
    await ui.click('Save one long picture now')
    const [png] = await ui.saved(1, 20000)
    const buf = readFileSync(path.join(ui.downloads, png))
    expect([buf.readUInt32BE(16), buf.readUInt32BE(20)]).toEqual([1440, 3432])
  }, 30000)

  it('renders from the queue only, with a stop and a second start', async () => {
    await ui.click('A short clip of each section')
    await ui.click('JPG')
    await ui.tab('Format')
    await ui.click('1:1')
    await ui.click('30 fps')
    await ui.until('1080×1080, 30 fps')
    await ui.page.waitForSelector('button:not([disabled])::-p-text(Add to the queue)', { timeout: 40000 })
    const length = +(await ui.text()).match(/Length\s*([\d.]+) s/)![1]
    await ui.press('Add to the queue')
    await ui.press('Open the queue')
    await ui.until('video waiting')
    expect(readdirSync(path.resolve('.work')).includes('ui videos') && readdirSync(folder).length > 0, 'nothing is made yet').toBe(false)
    await ui.press('Render')
    await ui.until('Recording frame by frame', 40000)
    // The row and the panel say the same.
    await ui.page.waitForFunction(() => {
      const said = [...document.querySelector('main:not(.hidden)')!.textContent!.matchAll(/(\d+)%/g)].map((m) => +m[1])
      return said.length === 2 && said[0] > 6 && Math.abs(said[0] - said[1]) < 4
    }, { timeout: 15000, polling: 50 })
    await ui.press('Stop')
    await ui.until('video waiting')
    await ui.press('Render')
    await ui.until('All videos are ready', 90000)
    const [batch] = readdirSync(folder)
    const name = '127.0.0.1-semantic-scroll-1x1-30fps'
    expect(readdirSync(path.join(folder, batch))).toEqual(['127.0.0.1-semantic'])
    const inside = path.join(folder, batch, '127.0.0.1-semantic')
    const log = await ffmpeg(['-i', path.join(inside, `${name}.mp4`), '-f', 'null', '-'])
    expect(log).toMatch(/1080x1080.*30 fps/)
    expect(+log.match(/frame=\s*(\d+)(?!.*frame=)/s)![1] / 30).toBeCloseTo(length, 1)
    const [clips, pictures] = ['clips', 'pictures'].map((d) => readdirSync(path.join(inside, d)))
    expect(clips.length).toBeGreaterThan(2)
    expect(pictures).toEqual(clips.map((c) => c.replace('.mp4', '.jpg')))
    await ui.press('Clear finished')
    await ui.until('The queue is empty')
  }, 170000)

  it('remembers settings after a reload and can reset them', async () => {
    await ui.page.reload()
    await ui.tab('Format')
    expect(await on()).toEqual(['Smooth', 'Computer', '1:1', '30 fps'])
    await ui.tab('Extras')
    expect(await on()).toEqual(['Smooth', 'JPG', 'Off'])
    await ui.click('Reset to defaults')
    expect(await on()).toEqual(['Smooth', 'Off', 'Off'])
    await ui.tab('Format')
    expect(await on()).toEqual(['Smooth', 'Computer', '16:9 · 1080p', '60 fps'])
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  })
})

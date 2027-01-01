import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { FFMPEG } from '../server/encode'
import { queue } from '../server/queue'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
let root = ''
beforeAll(async () => {
  root = mkdtempSync(path.join(os.tmpdir(), 'ui-shots-'))
  process.env.SCROLL_SAVE = root
  queue.clear('all')
  ui = await openUi(4397)
})
afterAll(async () => { queue.stop(); queue.clear('all'); await ui.close(); rmSync(root, { recursive: true, force: true }); delete process.env.SCROLL_SAVE })

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const count = (sel: string) => ui.page.$$eval(sel, (l) => l.length)

describe('pictures and frames in the interface', () => {
  it('shows the page in its frame, in the same place as in the video', async () => {
    await ui.load('semantic')
    expect(await count('[data-testid=cover]')).toBe(0)
    await ui.tab('Frame')
    await ui.click('Browser')
    await ui.page.waitForSelector('[data-testid=cover] svg')
    const { stage, page } = await ui.page.evaluate(() => {
      const box = (e: Element) => { const { width, height } = e.getBoundingClientRect(); return { width, height } }
      return { stage: box(document.querySelector('[data-testid=stage]')!), page: box(document.querySelector('[data-testid=stage] video')!) }
    })
    expect(page.width / stage.width).toBeGreaterThan(0.7)
    expect(page.width / stage.width).toBeLessThan(0.9)
    expect(Math.abs(page.height / page.width - 810 / 1440)).toBeLessThan(0.01)
    // A phone around a computer's layout makes no sense, so the screen goes along.
    await ui.click('Phone')
    await ui.tab('Format')
    await ui.until('390 px wide')
  }, 60000)

  it('takes an own picture as the background, and refuses what isn’t one', async () => {
    const photo = path.join(root, 'photo.png')
    execFileSync(FFMPEG, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=#aa3311:s=300x200', '-frames:v', '1', photo])
    await ui.tab('Frame')
    await ui.click('Rounded')
    const input = (await ui.page.$('input[type=file]'))!
    await input.uploadFile(path.resolve('package.json'))
    await ui.until('couldn’t be read as a picture')
    await input.uploadFile(photo)
    await ui.page.waitForSelector('[data-testid=cover] image')
    const src = await ui.page.$eval('[data-testid=cover] image', (e) => e.getAttribute('href')!)
    expect(src).toMatch(/^\/api\/backgrounds\/[0-9a-f]{20}$/)
    expect(await ui.page.evaluate(async (s) => (await fetch(s)).headers.get('content-type'), src)).toBe('image/jpeg')
    await ui.click('No frame')
  }, 30000)

  it('takes pictures of every section in two sizes, out of the queue', async () => {
    await ui.tab('Format')
    await ui.click('Computer')
    await ui.tab('Screenshots')
    // No pauses and no clock for pictures.
    expect(await count('[aria-label^=Playhead]')).toBe(0)
    expect(await ui.text()).not.toContain('Start & end')
    await ui.click('Every section')
    await ui.click('1:1')
    await ui.until('2 chosen')
    await ui.page.waitForSelector('[role=group][aria-label=Picture] button:nth-child(4)', { timeout: 30000 })
    await ui.page.click('[role=group][aria-label=Picture] button:nth-child(4)')
    await wait(300)
    const shown = await ui.page.$eval('[role=group][aria-label=Picture] + p', (e) => e.textContent)
    expect(shown).toBeTruthy()
    await ui.press('Add to the queue')
    await ui.until('Added to the queue')
    await ui.tab('Queue')
    await ui.until('Every section · 16:9, 1:1 · PNG')
    await ui.press('Render')
    await ui.until('Taking the pictures|Opening the page')
    await ui.until('Everything is ready', 90000)
    const made = queue.items[0]
    await ui.until(`${made.shots} pictures`)
    expect(existsSync(made.file!)).toBe(true)
    const home = path.join(made.folder!, readdirSync(made.folder!)[0])
    expect(readdirSync(home).sort()).toEqual(['16x9-1920x1080', '1x1-1080x1080'])
    const type = await ui.page.evaluate(async (id) => (await fetch(`/api/queue/${id}/file`)).headers.get('content-type'), made.id)
    expect(type).toBe('image/png')
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  }, 130000)

  it('needs at least one size, and puts many websites in the queue at once', async () => {
    await ui.tab('Many websites')
    await ui.page.locator('textarea').fill(`${ui.site.base}/semantic.html ${ui.site.base}/framer.html`)
    await ui.click('Hero only')
    await ui.click('16:9')
    await ui.click('1:1')
    await ui.until('Choose at least one size')
    await ui.click('4:5')
    await ui.until('2 links × 2 screens × 1 size')
    await ui.press('Add 4 pages to the queue')
    await ui.until('Added to the queue')
    expect(queue.items.slice(-4).map((i) => [i.settings.output, i.settings.screen, i.settings.shotSizes])).toEqual(
      [390, 1440, 390, 1440].map((w) => ['hero', w, [{ width: 1080, height: 1350 }]]),
    )
  }, 30000)
})

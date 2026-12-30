import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ffmpeg } from '../server/encode'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
beforeAll(async () => { ui = await openUi(4393) })
afterAll(() => ui.close())
const on = () => ui.page.$$eval('[role=radio][data-state=on]', (l) => l.map((x) => x.textContent))
const type = async (label: string, text: string) => {
  await ui.page.locator(`input[aria-label="${label}"]`).fill(text)
  await ui.page.keyboard.press('Enter')
}

describe('choosing a screen and a size', () => {
  it('switches to a tall video for the phone layout, and shows every loading step', async () => {
    await ui.click('Phone')
    expect(await on()).toEqual(['Smooth', 'No pauses', 'Phone', '9:16 · Shorts', '60 fps'])
    // Collects everything the loading screen says.
    await ui.page.evaluate(() => {
      const w = window as unknown as { said: Set<string>; pct: number[] }
      w.said = new Set(); w.pct = []
      setInterval(() => {
        const bar = document.querySelector('[role=progressbar][aria-label="Loading the page"]')
        if (!bar) return
        w.pct.push(+bar.getAttribute('aria-valuenow')!)
        w.said.add(document.querySelector('[role=status][aria-label]')!.getAttribute('aria-label')!)
      }, 30)
    })
    await ui.load('phone')
    const { said, pct } = await ui.page.evaluate(() => { const w = window as unknown as { said: Set<string>; pct: number[] }; return { said: [...w.said].join(' | '), pct: w.pct } })
    for (const s of ['Opening the site', 'Scrolling through the page', 'section', 'Recording the live preview']) expect(said).toContain(s)
    expect(pct.every((v, i) => !i || v >= pct[i - 1]), 'the bar never goes back').toBe(true)
    expect(Math.max(...pct)).toBeLessThanOrEqual(100)
  }, 60000)

  it('makes a video in a custom size', async () => {
    await ui.click('Custom size')
    await type('Video width', '601')
    await type('Video height', '9999')
    await ui.until('Will be made as 602×1504')
    await type('Video height', '700')
    await ui.click('30 fps')
    await ui.until('602×700, 30 fps')
    await ui.page.waitForSelector('video', { timeout: 40000 })
    await ui.press('Download video')
    await ui.until('Recording frame by frame', 30000)
    await ui.until('Recording this frame', 30000)
    await ui.until('Your video is ready', 60000)
    const [name] = await ui.saved(1, 8000)
    expect(name).toBe('127.0.0.1-scroll-602x700-screen390-30fps.mp4')
    expect(await ffmpeg(['-i', path.join(ui.downloads, name), '-f', 'null', '-'])).toMatch(/602x700.*30 fps/)
    await ui.click('Back to options')
  }, 120000)

  it('remembers a custom screen width and the switch', async () => {
    await ui.click('Custom width')
    await type('Screen width (px)', '5000')
    expect(await ui.page.$eval('input[aria-label="Screen width (px)"]', (e) => (e as HTMLInputElement).value)).toBe('1920')
    await ui.click('Hide cookie banners and chat')
    await ui.page.reload()
    await ui.page.waitForSelector('[role=switch]')
    expect(await on()).toEqual(['Smooth', 'No pauses', 'Custom width', 'Custom size', '30 fps'])
    expect(await ui.page.$eval('[role=switch]', (e) => e.getAttribute('aria-checked'))).toBe('false')
    await ui.click('Reset to defaults')
    expect(await on()).toEqual(['Smooth', 'No pauses', 'Computer', '16:9 · 1080p', '60 fps'])
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  }, 30000)
})

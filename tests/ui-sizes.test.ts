import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
beforeAll(async () => { ui = await openUi(4393) })
afterAll(() => ui.close())
const on = () => ui.page.$$eval('main [role=radio][data-state=on]', (l) => l.map((x) => x.textContent))
const on3 = async () => { await ui.tab('Pauses'); const a = await on(); await ui.tab('Format'); return [...a, ...(await on()).slice(1)] }
const type = async (label: string, text: string) => {
  await ui.page.locator(`input[aria-label="${label}"]`).fill(text)
  await ui.page.keyboard.press('Enter')
}

describe('choosing a screen and a size', () => {
  it('switches to a tall video for the phone layout, and shows every loading step', async () => {
    await ui.tab('Format')
    await ui.click('Phone')
    expect(await on3()).toEqual(['Smooth', 'Each section', 'Phone', '9:16 · Shorts', '60 fps'])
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

  it('takes a custom size, and freezes it in the queue', async () => {
    await ui.click('Custom size')
    await type('Width', '601')
    await type('Height', '9999')
    await ui.until('Will be made as 602×1504')
    await type('Height', '700')
    await ui.click('30 fps')
    await ui.until('602×700, 30 fps')
    await ui.page.waitForSelector('video', { timeout: 40000 })
    await ui.press('Add to the queue')
    await ui.until('Added to the queue')
    // What is in the queue stays as it was, whatever happens on this screen.
    await ui.click('Computer')
    await ui.click('16:9 · 1080p')
    await ui.until('1920×1080, 30 fps')
    await ui.tab('Queue')
    await ui.until('Phone, 390 px → 602×700 · 30 fps')
    await ui.click('Change number 1')
    await ui.until('602×700, 30 fps')
    await ui.tab('Format')
    expect((await on()).slice(1)).toEqual(['Phone', 'Custom size', '30 fps'])
    await ui.click('60 fps')
    await ui.page.waitForSelector('button:not([disabled])::-p-text(Save in the queue)', { timeout: 40000 })
    await ui.press('Save in the queue')
    await ui.until('Saved in the queue')
    await ui.tab('Queue')
    await ui.until('602×700 · 60 fps')
    await ui.until('1 video')
    await ui.click('Remove number 1')
    await ui.until('The queue is empty')
    await ui.tab('One website')
  }, 120000)

  it('remembers a custom screen width and the switch', async () => {
    await ui.tab('Format')
    await ui.click('Custom width')
    await type('Screen width (px)', '5000')
    expect(await ui.page.$eval('input[aria-label="Screen width (px)"]', (e) => (e as HTMLInputElement).value)).toBe('1920')
    await ui.tab('Extras')
    await ui.click('Hide cookie banners and chat')
    await ui.page.reload()
    await ui.page.waitForSelector('[role=switch]')
    expect(await on3()).toEqual(['Smooth', 'Each section', 'Custom width', 'Custom size', '60 fps'])
    await ui.tab('Extras')
    expect(await ui.page.$eval('[role=switch][aria-label^="Hide cookie"]', (e) => e.getAttribute('aria-checked'))).toBe('false')
    await ui.click('Reset to defaults')
    expect(await on3()).toEqual(['Smooth', 'Each section', 'Computer', '16:9 · 1080p', '60 fps'])
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  }, 30000)
})

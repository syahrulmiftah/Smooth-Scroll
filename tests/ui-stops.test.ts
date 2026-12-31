import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
beforeAll(async () => { ui = await openUi(4391) })
afterAll(() => ui.close())

describe('choosing where the video stops', () => {
  it('explains a wrong address', async () => {
    await ui.page.locator('input[aria-label="Website link"]').fill('not a site')
    await ui.click('Load')
    await ui.until('look like a web address')
  })

  it('loads a page and plays it smoothly', async () => {
    // A pause would count as a picture that doesn't change.
    await ui.click('No pauses')
    await ui.load('semantic')
    await ui.page.waitForFunction(() => +document.querySelector('[aria-label^=Playhead]')!.getAttribute('aria-valuenow')! > 1.3, { polling: 50 })
    const shown = await ui.page.evaluate(() => new Promise<number>((ok) => {
      const seen = new Set<number>()
      const v = document.querySelector('video')!
      const t = performance.now()
      v.addEventListener('seeked', () => seen.add(v.currentTime))
      setTimeout(() => ok(seen.size / ((performance.now() - t) / 1000)), 1500)
    }))
    console.log('preview pictures per second while scrolling:', shown.toFixed(0))
    expect(shown).toBeGreaterThan(20)
    expect(await ui.text()).toMatch(/1920×1080, 60 fps/)
  }, 60000)

  it('stops at each section, and lets you take the stops over', async () => {
    await ui.click('Each section')
    await ui.until('s, 4 pauses')
    const pin = (await ui.page.$('[data-pin="-2"]'))!
    const b = (await pin.boundingBox())!
    await ui.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await ui.page.mouse.down()
    await ui.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 20, { steps: 4 })
    await ui.page.mouse.up()
    await ui.until('Where the frame stops')
    const mine = await ui.stops()
    expect(mine).toHaveLength(4)
    expect(mine[0]).toBe(696)
    expect(mine[1]).toBeGreaterThan(1260)
    // The playhead went along to the stop that was moved.
    const when = await ui.page.$eval('ol li:nth-child(2) button', (b) => (b as HTMLButtonElement).title)
    expect(await ui.playhead()).toBeCloseTo(+when.match(/at ([\d.]+) s/)![1], 0)
  }, 20000)

  it('moves a stop with the keyboard and by dragging the page', async () => {
    const before = (await ui.stops())[1]
    await ui.page.locator('ol li:nth-child(2) button').click()
    await ui.page.keyboard.press('ArrowDown')
    expect((await ui.stops())[1]).toBe(before + 5)
    const s = (await (await ui.page.$('[data-testid=stage]'))!.boundingBox())!
    await ui.page.mouse.move(s.x + 200, s.y + 200)
    await ui.page.mouse.down()
    await ui.page.mouse.move(s.x + 200, s.y + 160, { steps: 3 })
    await ui.page.mouse.up()
    expect((await ui.stops())[1]).toBeGreaterThan(before + 60)
  })

  it('adds and removes stops', async () => {
    await ui.click('New frame stop')
    expect(await ui.stops()).toHaveLength(5)
    await ui.click('Remove stop 1')
    expect(await ui.stops()).toHaveLength(4)
    await ui.click('Remove all')
    await ui.until('No stops yet')
    await ui.page.focus('[aria-label^=Playhead]')
    await ui.page.keyboard.press('Home')
    for (let i = 0; i < 3; i++) await ui.page.keyboard.press('Shift+ArrowRight' as never).catch(async () => {
      await ui.page.keyboard.down('Shift'); await ui.page.keyboard.press('ArrowRight'); await ui.page.keyboard.up('Shift')
    })
    expect(await ui.playhead()).toBeCloseTo(3, 1)
    await ui.click('Stop on this frame')
    expect(await ui.stops()).toHaveLength(1)
    await ui.click('Start from the section tops')
    expect(await ui.stops()).toEqual([696, 1246, 1647, 2269])
  })

  it('bends the curve with the strength slider', async () => {
    const base = await ui.curve()
    await ui.page.focus('[role=slider][aria-label="Curve strength"]')
    await ui.page.keyboard.press('End')
    await ui.until('200%')
    const strong = await ui.curve()
    expect(strong).not.toBe(base)
    await ui.page.keyboard.press('Home')
    const flat = await ui.curve()
    await ui.click('Steady')
    // No strength at all is the same as a steady scroll.
    expect(await ui.curve()).toBe(flat)
    expect(await ui.page.$eval('[role=slider][aria-label="Curve strength"]', (e) => e.hasAttribute('data-disabled'))).toBe(true)
    await ui.click('Smooth')
  })
})

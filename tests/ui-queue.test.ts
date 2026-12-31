import { readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openUi, type Ui } from './ui-kit'

const folder = path.resolve('.work/ui queue videos')
process.env.SCROLL_SAVE = folder
let ui: Ui
beforeAll(async () => { rmSync(folder, { recursive: true, force: true }); ui = await openUi(4394) })
afterAll(() => ui.close())
const rows = () => ui.page.$$eval('ol[aria-label=Videos] li', (l) => l.map((x) => (x as HTMLElement).innerText.replace(/\n+/g, ' | ')))

describe('many websites', () => {
  it('counts links times screens', async () => {
    await ui.tab('Many websites')
    await ui.page.locator('textarea[aria-label="Website links"]').fill(`${ui.site.base}/phone.html\n${ui.site.base}/missing.html`)
    await ui.until('Add 4 videos to the queue')
    await ui.tab('Format')
    await ui.click('Computer')
    await ui.page.locator('input[aria-label="Other widths"]').fill('600, 99')
    await ui.page.keyboard.press('Enter')
    await ui.until('600 px')
    // 99 is too narrow, so it becomes the narrowest there is.
    await ui.until('320 px')
    await ui.click('Remove 320 px')
    await ui.until('Add 4 videos')
    await ui.until('2 links × 2 screens')
  }, 30000)

  it('puts them in the queue, and makes them while another screen is open', async () => {
    await ui.click('30 fps')
    await ui.click('Custom size')
    for (const [label, v] of [['Width', '400'], ['Height', '600']]) {
      await ui.page.locator(`input[aria-label="${label}"]`).fill(v)
      await ui.page.keyboard.press('Enter')
    }
    await ui.press('Add 4 videos to the queue')
    await ui.until('4 videos added to the queue')
    await ui.tab('Queue')
    await ui.until('videos waiting')
    await ui.press('Render all 4')
    await ui.until('Recording frame by frame', 40000)
    await ui.tab('One website')
    await ui.until('Queue\\s*\\d+%')
    await ui.tab('Queue')
    await ui.until('2 of 4 videos are ready.\\s*2 couldn’t be made.', 90000)
    const list = await rows()
    expect(list.length).toBe(4)
    expect(list[0]).toContain('Phone, 390 px → 400×600')
    expect(list[1]).toContain('600 px → 400×600')
    expect(list[2]).toMatch(/404|found|open/i)
    const batches = readdirSync(folder)
    expect(batches.length, 'one folder for the whole batch').toBe(1)
    expect(readdirSync(path.join(folder, batches[0])).length).toBe(2)
    // The list is still there after a reload.
    await ui.page.reload()
    await ui.tab('Queue')
    await ui.until('2 of 4 videos are ready')
    await ui.press('Try the failed ones again')
    await ui.until('1 of 4|2 of 4|3 of 4')
    await ui.until('2 couldn’t be made', 60000)
    await ui.press('Remove all')
    await ui.until('The queue is empty')
  }, 170000)

  it('explains how to connect an AI', async () => {
    await ui.press('Use with an AI')
    await ui.tab('Claude Code')
    await ui.until('claude mcp add .*website-scroll-video')
    await ui.tab('Other AI apps')
    await ui.until('mcpServers')
    const c = JSON.parse(await ui.page.$eval('pre', (e) => e.textContent!)).mcpServers['website-scroll-video']
    expect(c.args.at(-1)).toMatch(/mcp\.(ts|mjs)$/)
    await ui.page.keyboard.press('Escape')
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  })
})

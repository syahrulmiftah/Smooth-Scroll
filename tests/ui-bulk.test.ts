import { readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openUi, type Ui } from './ui-kit'

const folder = path.resolve('.work/ui bulk videos')
process.env.SCROLL_SAVE = folder
let ui: Ui
beforeAll(async () => { rmSync(folder, { recursive: true, force: true }); ui = await openUi(4394) })
afterAll(() => ui.close())
const tab = (name: string) => ui.page.locator(`[role=tab]::-p-text(${name})`).click()
const rows = () => ui.page.$$eval('ol[aria-label=Videos] li', (l) => l.map((x) => (x as HTMLElement).innerText.replace(/\n+/g, ' | ')))

describe('many websites', () => {
  it('counts links times screens', async () => {
    await tab('Many websites')
    await ui.page.locator('textarea[aria-label="Website links"]').fill(`${ui.site.base}/phone.html\n${ui.site.base}/missing.html`)
    await ui.until('Make 4 videos')
    await ui.click('Computer')
    await ui.page.locator('input[aria-label="Other widths"]').fill('600, 99')
    await ui.page.keyboard.press('Enter')
    await ui.until('600 px')
    // 99 is too narrow, so it becomes the narrowest there is.
    await ui.until('320 px')
    await ui.click('Remove 320 px')
    await ui.until('Make 4 videos')
    await ui.until('2 links × 2 screens')
  }, 30000)

  it('makes them all, also while another tab is open, and says what went wrong', async () => {
    await ui.click('30 fps')
    await ui.click('Custom size')
    for (const [label, v] of [['Video width', '400'], ['Video height', '600']]) {
      await ui.page.locator(`input[aria-label="${label}"]`).fill(v)
      await ui.page.keyboard.press('Enter')
    }
    await ui.press('Make 4 videos')
    await ui.until('Making video 1 of 4')
    await ui.until('Recording frame by frame', 40000)
    await tab('One website')
    await ui.until('Many websites · \\d of 4')
    await tab('Many websites')
    await ui.until('2 of 4 videos are ready. 2 couldn’t be made.', 90000)
    const list = await rows()
    expect(list.length).toBe(4)
    expect(list[0]).toContain('Phone, 390 px → 400×600')
    expect(list[1]).toContain('600 px → 400×600')
    expect(list[2]).toMatch(/404|found|open/i)
    expect(readdirSync(folder).length).toBe(2)
    // The finished list is still there after a reload.
    await ui.page.reload()
    await tab('Many websites')
    await ui.until('2 of 4 videos are ready')
    await ui.press('New list')
    await ui.until('Make 4 videos')
  }, 150000)

  it('explains how to connect an AI', async () => {
    await ui.press('Use with an AI')
    await ui.until('claude mcp add .*website-scroll-video')
    const json = await ui.page.$$eval('pre', (l) => l[2].textContent!)
    const c = JSON.parse(json).mcpServers['website-scroll-video']
    expect(c.args.at(-1)).toMatch(/mcp\.(ts|mjs)$/)
    await ui.page.keyboard.press('Escape')
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  })
})

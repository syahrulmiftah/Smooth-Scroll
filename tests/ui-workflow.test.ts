import { readFileSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { queue } from '../server/queue'
import { DEFAULTS, type Settings } from '../shared/timeline'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
beforeAll(async () => { ui = await openUi(4399); ui.page.setDefaultTimeout(8000) })
afterAll(() => { queue.stop(); queue.clear('all'); return ui.close() })
const saved = <T>(key: string) => ui.page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, key) as Promise<T>
const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))
const ticked = () => ui.page.$$eval('[role=dialog] input[type=checkbox]', (l) => l.filter((x) => (x as HTMLInputElement).checked).map((x) => x.getAttribute('aria-label')))

describe('finding all pages of a site', () => {
  it('adds the ticked ones to the list, without repeating any', async () => {
    await ui.tab('Many websites')
    await ui.page.locator('textarea').fill(`${ui.site.base}/links.html\nother.com`)
    await ui.press('Find all pages of a site')
    expect(await ui.page.$eval('[role=dialog] input[inputmode=url]', (e) => (e as HTMLInputElement).value)).toBe(`${ui.site.base}/links.html`)
    await ui.press('Find pages')
    await ui.until('10 pages on')
    expect(await ticked()).toEqual(['/links.html', '/about', '/contact', '/work'])
    await ui.until('1 of 6 similar pages')
    await ui.click('/contact')
    await ui.press('of 6 similar pages')
    await ui.click('/work/3')
    await ui.click('All of /work/')
    expect((await ticked()).filter((x) => x!.startsWith('/work/'))).toHaveLength(6)
    await ui.press('Add 9 links to the list')
    await ui.page.waitForSelector('[role=dialog]', { hidden: true })
    const links = (await saved<{ links: string }>('scroll.bulk')).links.split('\n')
    expect(links.map((l) => l.replace(ui.site.base, ''))).toEqual(['/links.html', 'other.com', '/about', '/work', ...[1, 2, 3, 4, 5, 6].map((n) => `/work/${n}`)])
  }, 60000)

  it('explains what is wrong', async () => {
    await ui.press('Find all pages of a site')
    await ui.page.locator('[role=dialog] input[inputmode=url]').fill('nonsense')
    await ui.press('Find pages')
    await ui.until('look like a web address')
    await ui.page.keyboard.press('Escape')
    await ui.page.waitForSelector('[role=dialog]', { hidden: true })
  }, 30000)
})

describe('setups', () => {
  const settings = () => saved<Settings>('scroll.settings')
  const open = () => ui.press('Setups')
  const shut = async () => { await ui.page.keyboard.press('Escape'); await ui.page.waitForSelector('[role=dialog]', { hidden: true }) }

  it('brings every setting back in one click', async () => {
    await ui.tab('Many websites')
    await ui.tab('Frame')
    await ui.click('Browser')
    await ui.tab('Format')
    await ui.click('Phone')
    const before = await settings()
    const screens = (await saved<{ screens: number[] }>('scroll.bulk')).screens
    expect(before.frame).toBe('browser')
    await open()
    await ui.page.locator('input[aria-label="Name for these settings"]').fill('Client videos')
    await ui.page.keyboard.press('Enter')
    await ui.page.waitForSelector('::-p-aria(Use Client videos)')
    await shut()
    await ui.click('Phone')
    await ui.tab('Frame')
    await ui.click('No frame')
    expect((await settings()).frame).toBe('none')
    await open()
    await ui.click('Use Client videos')
    await ui.until('Now using “Client videos”')
    expect(await settings()).toEqual(before)
    expect((await saved<{ screens: number[] }>('scroll.bulk')).screens).toEqual(screens)
    await ui.press('Undo')
    await rest(200)
    expect((await settings()).frame).toBe('none')
  }, 60000)

  it('can be replaced, renamed and removed, with a way back', async () => {
    const list = () => saved<{ name: string; settings: Settings }[]>('scroll.setups')
    await open()
    await ui.click('Replace Client videos')
    await rest(150)
    expect((await list())[0].settings.frame).toBe('none')
    await ui.click('Rename Client videos')
    await ui.page.locator('input[aria-label="New name for Client videos"]').fill('Shorts')
    await ui.page.keyboard.press('Enter')
    await ui.page.waitForSelector('::-p-aria(Use Shorts)')
    await ui.click('Remove Shorts')
    await ui.until('Nothing saved yet')
    expect(await list()).toEqual([])
    await ui.press('Undo')
    await ui.page.waitForSelector('::-p-aria(Use Shorts)')
  }, 60000)

  it('travel to another computer as a file', async () => {
    await ui.click('Save Shorts as a file')
    const [name] = await ui.saved(1, 10000)
    expect(name).toBe('Shorts.setup.json')
    const file = path.join(ui.downloads, name)
    for (const end = Date.now() + 5000; Date.now() < end && !statSync(file).size;) await rest(50)
    const input = (await ui.page.$('input[aria-label="Open a setup file"]')) as unknown as { uploadFile: (...f: string[]) => Promise<void> }
    await input.uploadFile(file)
    await ui.page.waitForSelector('::-p-aria(Use Shorts \\(2\\))')
    const [a, b] = await saved<{ settings: Settings }[]>('scroll.setups')
    expect(a.settings).toEqual(b.settings)
    // Nothing odd gets through, and something else entirely is refused.
    const raw = JSON.parse(readFileSync(file, 'utf8')) as { settings: Record<string, unknown> }
    writeFileSync(file, JSON.stringify({ ...raw, name: 'Odd', settings: { ...raw.settings, fps: 7, still: -5, more: 1, background: 'picture', backgroundPicture: 'gone.jpg' } }))
    await input.uploadFile(file)
    await ui.page.waitForSelector('::-p-aria(Use Odd)')
    const odd = (await saved<{ settings: Settings }[]>('scroll.setups'))[0].settings
    expect([odd.fps, odd.still, odd.background, 'more' in odd]).toEqual([DEFAULTS.fps, 0, 'gradient', false])
    writeFileSync(file, '{"hello": 1}')
    await input.uploadFile(file)
    await ui.until('isn’t a setup from this app')
    await shut()
  }, 60000)
})

describe('sleep when finished', () => {
  const asked = () => ui.page.evaluate(() => (window as unknown as { slept: number }).slept)
  const run = async () => {
    queue.clear('all')
    queue.add([{ url: `${ui.site.base}/semantic.html`, settings: { ...DEFAULTS, output: 'hero', shotSizes: [{ width: 800, height: 600 }] } }])
    await ui.page.reload()
    await ui.tab('Queue')
    await ui.page.waitForSelector('::-p-aria(Sleep when finished)')
  }

  it('counts down for a minute, and can be stopped', async () => {
    await ui.page.evaluateOnNewDocument(() => {
      const w = window as unknown as { slept: number; desktop: object }
      w.slept = 0
      const nothing = () => {}
      w.desktop = { onSaved: () => nothing, open: nothing, show: nothing, folder: nothing, language: nothing, notify: nothing, busy: nothing, chooseFolder: async () => ({}), sleep: async () => { w.slept++; return false } }
    })
    await run()
    await ui.click('Sleep when finished')
    await ui.press('Render')
    await ui.page.waitForSelector('[role=timer]', { timeout: 60000 })
    const left = () => ui.page.$eval('[role=timer]', (e) => +e.textContent!)
    expect(await left()).toBeGreaterThan(55)
    await rest(2200)
    expect(await left()).toBeLessThan(59)
    await ui.press('Stay awake')
    await ui.page.waitForSelector('[role=dialog]', { hidden: true })
    expect(await asked()).toBe(0)
  }, 90000)

  it('is off again afterwards, and sleeps when told to', async () => {
    await run()
    expect(await ui.page.$eval('::-p-aria(Sleep when finished)', (e) => e.getAttribute('aria-checked'))).toBe('false')
    await ui.click('Sleep when finished')
    await ui.press('Render')
    await ui.page.waitForSelector('[role=timer]', { timeout: 60000 })
    await ui.press('Sleep now')
    await ui.until('couldn’t put this computer to sleep')
    expect(await asked()).toBe(1)
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  }, 90000)
})

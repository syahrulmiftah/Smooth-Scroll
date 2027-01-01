import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { queue } from '../server/queue'
import { DEFAULTS } from '../shared/timeline'
import { openUi, type Ui } from './ui-kit'

let ui: Ui
beforeAll(async () => { ui = await openUi(4395) })
afterAll(() => ui.close())

/** What is left of a laptop's screen in a window, a small laptop at 125%, and a large screen. */
const SIZES = [[1280, 640], [1366, 680], [1024, 560], [1536, 785], [1920, 945]]
/** Nothing may scroll or be cut off, in any size and either language. */
const fits = async (screen: string) => {
  const wrong: string[] = []
  for (const lang of ['English', 'Bahasa Indonesia']) {
    await ui.page.$eval(`[role=radio][aria-label="${lang}"]`, (b) => (b as HTMLElement).click())
    for (const [width, height] of SIZES) {
      await ui.page.setViewport({ width, height })
      await new Promise((r) => setTimeout(r, 120))
      wrong.push(...(await ui.misfits()).map((x) => `${screen}, ${width}×${height}, ${lang}: ${x}`))
    }
  }
  await ui.page.$eval('[role=radio][aria-label="English"]', (b) => (b as HTMLElement).click())
  await ui.page.setViewport({ width: 1366, height: 680 })
  expect(wrong).toEqual([])
}

/** A window on top of the rest has to fit, too. */
const insideWindow = async () => {
  for (const [width, height] of SIZES) {
    await ui.page.setViewport({ width, height })
    // It glides to its new size.
    await new Promise((r) => setTimeout(r, 200))
    const box = await ui.page.$eval('[role=dialog]', (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1 })
    expect(box, `${width}×${height}`).toBe(true)
  }
  await ui.page.setViewport({ width: 1366, height: 680 })
}

describe('everything fits without scrolling', () => {
  it('before a page is loaded, and with an error', async () => {
    await fits('empty')
    await ui.page.locator('input[aria-label="Website link"]').fill('not a site')
    await ui.click('Load')
    await ui.until('look like a web address')
    await fits('error')
  }, 60000)

  it('with a page and as many stops as there can be', async () => {
    await ui.load('semantic')
    await fits('sections')
    await ui.click('Evenly')
    await fits('evenly')
    await ui.click('Your own spots')
    await fits('no stops yet')
    await ui.click('Start from the section tops')
    for (let i = 0; i < 8; i++) await ui.click('New frame stop')
    expect(await ui.stops()).toHaveLength(12)
    await fits('12 stops')
    await ui.tab('Extras')
    await ui.click('A short clip of each section')
    await ui.click('Both')
    await fits('extras')
    await ui.tab('Frame')
    await ui.click('Browser')
    await fits('frame')
    await ui.click('Colour')
    await fits('frame, one colour')
    await ui.click('Phone')
    await fits('phone')
    await ui.click('No frame')
  }, 90000)

  it('with every field of the format open', async () => {
    await ui.tab('Format')
    await ui.click('Custom width')
    await ui.click('Custom size')
    await ui.page.locator('input[aria-label="Height"]').fill('9999')
    await ui.page.keyboard.press('Enter')
    await ui.until('Will be made as')
    await fits('format')
  }, 60000)

  it('with screenshots and as many own sizes as there can be', async () => {
    await ui.tab('Screenshots')
    await fits('hero')
    await ui.click('Every section')
    for (const [i, w] of [1601, 2400, 3333, 800, 1501, 4000].entries()) {
      for (const [label, value] of [['Width', w], ['Height', 1000 + i], ['Name for this size', `A name that is long ${i}`]]) {
        await ui.page.locator(`section[aria-label=Screenshots] input[aria-label="${label}"]`).fill(String(value))
        await ui.page.keyboard.press('Tab')
      }
      await ui.press('Add size')
    }
    await ui.click('Double sharpness')
    for (const size of ['4:3', '1:1', '4:5', '9:16', '1200×630']) await ui.click(size)
    await ui.until('12 chosen')
    await fits('sections, 12 sizes')
    await ui.tab('Screen')
    await fits('screen')
    await ui.tab('Extras')
    await fits('extras of pictures')
    await ui.tab('Many websites')
    await fits('pictures of many websites')
    await ui.tab('One website')
    await ui.press('Video')
  }, 90000)

  it('with the motions that have more to set, and the curve window', async () => {
    await ui.tab('Start')
    await ui.click('Record the preloader')
    await ui.click('Perfect loop')
    await ui.click('Spring')
    await fits('spring, preloader')
    await ui.click('Same time per move')
    await fits('same time')
    await ui.click('Custom')
    await ui.press('Edit the curve')
    for (let i = 1; i <= 10; i++) {
      await ui.page.locator('input[aria-label="Name for this curve"]').fill(`A curve with a long name ${i}`)
      await ui.page.keyboard.press('Enter')
    }
    await ui.page.locator('input[aria-label="Curve as text"]').fill('not a curve')
    await ui.until('needs four numbers')
    await insideWindow()
    await ui.page.keyboard.press('Escape')
    await ui.click('Smooth')
    await ui.click('Record the preloader')
    await ui.click('Same time per move')
  }, 90000)

  it('with a list of links', async () => {
    await ui.tab('Many websites')
    await ui.page.locator('textarea').fill(Array.from({ length: 60 }, (_, i) => `site-${i}.com`).join('\n'))
    await fits('links')
    await ui.tab('Format')
    await ui.page.locator('input[aria-label="Other widths"]').fill('360 1024 1280')
    await ui.page.keyboard.press('Enter')
    await ui.until('1280 px')
    await fits('links, format')
    await ui.tab('Extras')
    await fits('links, extras')
  }, 60000)

  it('with all pages of a big site, and many setups', async () => {
    await ui.page.evaluate(() => {
      const real = window.fetch
      const some = (p: string, n: number) => Array.from({ length: n }, (_, i) => `https://example.com${p}a-long-address-${'that-goes-on-'.repeat(i % 9)}${i}`)
      const groups = [{ name: '', urls: some('/', 40), chosen: some('/', 20) }, ...['/blog/', `/${'long-'.repeat(30)}/`].map((name) => ({ name, urls: some(name, 1200), chosen: some(name, 1) }))]
      window.fetch = (a, b) => (a === '/api/site-pages' ? Promise.resolve(new Response(JSON.stringify({ site: 'a-site-with-a-very-long-name.framer.website', total: 2440, groups }))) : real(a, b))
    })
    await ui.press('Find all pages of a site')
    await fits('pages, nothing yet')
    await insideWindow()
    await ui.press('Find pages')
    await ui.until('2,440 pages on')
    await ui.press('of 1200 similar pages')
    await ui.click('Next page')
    await ui.press('Tick all')
    await ui.until('Add 2440 links')
    await fits('pages')
    await insideWindow()
    await ui.page.keyboard.press('Escape')
    await ui.press('Setups')
    await fits('no setups')
    for (let i = 1; i <= 12; i++) {
      await ui.page.locator('input[aria-label="Name for these settings"]').fill(`A setup with a name that is long ${i}`)
      await ui.page.keyboard.press('Enter')
    }
    await ui.page.waitForSelector('::-p-aria(Next page)')
    await fits('setups')
    await insideWindow()
    await ui.page.keyboard.press('Escape')
  }, 90000)

  it('with a long queue, which turns into pages', async () => {
    // The desktop app has a few more buttons.
    await ui.page.evaluateOnNewDocument(() => {
      const w = window as unknown as { asked: unknown[]; desktop: object }
      w.asked = []
      const hear = (name: string) => (x: unknown) => { w.asked.push([name, x]) }
      w.desktop = {
        onSaved: () => () => {}, open: hear('open'), show: hear('show'), folder: hear('folder'), language: () => {}, notify: () => {}, busy: () => {},
        chooseFolder: async () => (w.asked.push(['choose']) === 1 ? { folder: 'D:\\New' } : { error: 'Nothing can be saved in E:\\. Check that its drive is connected, or choose another folder.' }),
      }
    })
    queue.add(Array.from({ length: 30 }, (_, i) => ({ url: `https://site-${i + 1}.framer.website/a/very/long/address/that/goes/on/${'and-on-'.repeat(12)}`, settings: { ...DEFAULTS, clips: true, pictures: 'png' as const } })))
    queue.items[1].state = { status: 'error', progress: 0, error: 'The site refused to show this page (error 403). It may need a login or block automated browsers.' }
    queue.items[2] = Object.assign(queue.items[2], { batch: '2026-12-31 10.42', folder: 'C:\\Videos\\2026-12-31 10.42', file: 'C:\\Videos\\2026-12-31 10.42\\site.mp4', name: 'site', duration: 12, state: { status: 'done', progress: 1, bytes: 5e6 } })
    await ui.page.reload()
    await ui.tab('Queue')
    await ui.click('Sleep when finished')
    await fits('queue')
    await ui.press('Change folder')
    await ui.until('New videos will go to D:')
    await ui.press('Change folder')
    await ui.until('Nothing can be saved in E:')
    await ui.press('Open folder')
    await ui.click('Open site')
    await ui.click('Show site in its folder')
    expect(await ui.page.evaluate(() => (window as unknown as { asked: unknown[] }).asked)).toEqual([
      ['choose'], ['choose'], ['folder', 'C:\\Videos\\2026-12-31 10.42'], ['open', 'C:\\Videos\\2026-12-31 10.42\\site.mp4'], ['show', 'C:\\Videos\\2026-12-31 10.42\\site.mp4'],
    ])
    const first = await ui.page.$eval('ol[aria-label=Videos] li p', (e) => e.textContent)
    await ui.click('Next page')
    expect(await ui.page.$eval('ol[aria-label=Videos] li p', (e) => e.textContent)).not.toBe(first)
    queue.clear('all')
    await ui.page.reload()
    await ui.tab('Queue')
    await fits('empty queue')
    await ui.press('Use with an AI')
    await ui.page.waitForSelector('pre')
    await insideWindow()
    expect(ui.problems.filter((p) => !/400|404|favicon/.test(p))).toEqual([])
  }, 90000)
})

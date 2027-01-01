import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Tab } from '../server/chrome'
import { DEFAULTS, VIEW_HEIGHT, sectionStops, type Aspect, type Section } from '../shared/timeline'
import { servePages } from './serve'

let site: Awaited<ReturnType<typeof servePages>>
beforeAll(async () => void (site = await servePages()))
afterAll(() => site.close())

const PAGES = ['semantic', 'divs', 'headings', 'lazy', 'pinned', 'inner', 'snap', 'reveal', 'nested', 'layers', 'opening', 'framer']
const ASPECTS: Aspect[] = ['16x9', '1x1', '9x16']

// The answer key: elements labelled by hand, measured without using the detector.
const TRUTH = `(() => {
  const st = document.createElement('style'); st.id = 'still'
  st.textContent = '*{transform:none!important;transition:none!important;animation:none!important}[data-sticky]{position:relative!important;inset:auto!important}'
  document.head.append(st)
  const box = __ws.scroller === document.scrollingElement ? 0 : __ws.scroller.getBoundingClientRect().top
  const out = [...document.querySelectorAll('[data-s]')].map(e => Math.round(e.getBoundingClientRect().top - box + __ws.scroller.scrollTop))
  st.remove(); return out })()`

// Is the heading really what you would see at that spot, not hidden by a header?
const VISIBLE = (i: number) => `(async () => {
  await new Promise(r => setTimeout(r, 900))
  const s = document.querySelectorAll('[data-s]')[${i}], h = s.matches('[data-h]') ? s : s.querySelector('[data-h]')
  const range = document.createRange(); range.selectNodeContents(h); const r = range.getBoundingClientRect()
  const hit = document.elementFromPoint(r.left + 6, r.top + 8)
  return { top: Math.round(r.top), clear: !!hit && (hit === h || h.contains(hit)) } })()`

it.concurrent('names a section after words, not after a big number', async () => {
  const tab = await Tab.open({ url: `${site.base}/numbers.html`, viewHeight: 810, scale: 1, stepped: false })
  try {
    const r = await tab.run<{ sections: Section[] }>('__ws.scout()')
    expect(r.sections.map((s) => s.label)).toEqual(['Studio', 'Days to finish a project', 'Coffee first', '404'])
  } finally {
    await tab.close()
  }
}, 60000)

describe.each(ASPECTS)('%s', (aspect) => {
  it.concurrent.each(PAGES)('%s', async (name) => {
    const viewHeight = VIEW_HEIGHT[aspect]
    const tab = await Tab.open({ url: `${site.base}/${name}.html`, viewHeight, scale: 1, stepped: false })
    try {
      const r = await tab.run<{ height: number; sections: (Section & { header: number })[] }>('__ws.scout()')
      const truth = await tab.run<number[]>(TRUTH)
      const found = r.sections.map((s) => s.top)
      const near = found.length === truth.length && truth.every((t, i) => Math.abs(t - found[i]) <= 2)
      expect(near, `found ${found} expected ${truth} (${r.sections.map((s) => s.label)})`).toBe(true)

      const max = r.height - viewHeight
      const { stops } = sectionStops(r.sections, viewHeight, max, { ...DEFAULTS, maxClip: 30, speed: 2000 })
      // What the video opens on doesn't get a second stop.
      expect(r.sections.filter((s) => s.top < 280 && stops.includes(Math.round(s.stop)))).toEqual([])
      for (const y of stops) {
        const i = r.sections.findIndex((s) => Math.round(s.stop) === y)
        await tab.run(`__ws.scrollTo(${y})`)
        const v = await tab.run<{ top: number; clear: boolean }>(VISIBLE(i))
        const where = `stop ${y} on "${r.sections[i].label}": heading ${v.top}px from the top, header ${r.sections[i].header}px`
        expect(v.clear, `${where}, covered`).toBe(true)
        expect(v.top, where).toBeLessThan(viewHeight * 0.55)
        expect(await tab.run<number>('Math.round(__ws.y())')).toBe(y)
        // A scene that builds up is far enough along for its text to stand out.
        if (await tab.run(`document.querySelectorAll('[data-s]')[${i}].matches('[data-scene]')`)) expect(await tab.run<number>('window.grown'), where).toBeGreaterThan(0.7)
      }
      console.log(`${aspect} ${name}: sections ${found.join(' ')} | stops ${stops.join(' ')} | end ${max}`)
    } finally {
      await tab.close()
    }
  }, 60000)
})

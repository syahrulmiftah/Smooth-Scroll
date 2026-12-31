import { describe, expect, it } from 'vitest'
import {
  DEFAULTS, buildTimeline, ease, evenStops, framePosition, planFrames, positionAt, scrollEnd, sectionStops, timelineFor,
  type Motion, type Section, type Settings,
} from '../shared/timeline'

const END = { '16x9': 2939, '1x1': 2308, '9x16': 1190 }
const SEC = [630, 1673]
const make = (over: Partial<Settings> = {}, stops: number[] | number = [], end = END['16x9']) => {
  const s = { ...DEFAULTS, ...over }
  return buildTimeline(s, end, typeof stops === 'number' ? evenStops(stops, scrollEnd(end, s)) : stops)
}

describe('clip length matches values read off the original', () => {
  const cases: [string, Partial<Settings>, number[] | number, number, number?][] = [
    ['no pauses', {}, [], 6.2],
    ['sections', {}, SEC, 7.8],
    ['sections, 0.3 s', { pauseLength: 0.3 }, SEC, 6.8],
    ['sections, 3 s', { pauseLength: 3 }, SEC, 12.2],
    ['sections, 250 px/s', { speed: 250 }, SEC, 15.4],
    ['sections, 2000 px/s', { speed: 2000 }, SEC, 5.4],
    ['sections, 250 px/s, max 10', { speed: 250, maxClip: 10 }, SEC, 12],
    ['sections, 250 px/s, max 5', { speed: 250, maxClip: 5 }, SEC, 7],
    ['sections, max 5', { maxClip: 5 }, SEC, 7],
    ['sections, max 5, 3 s', { maxClip: 5, pauseLength: 3 }, SEC, 9],
    ['no pauses, 250 px/s, max 10', { speed: 250, maxClip: 10 }, [], 12],
    ['evenly 1', {}, 1, 7],
    ['evenly 2', {}, 2, 7.8],
    ['evenly 3', {}, 3, 8.6],
    ['evenly 8', {}, 8, 13.8],
    ['evenly 8, 3 s, max 10', { pauseLength: 3, maxClip: 10 }, 8, 27],
    ['evenly 8, 3 s, max 20', { pauseLength: 3 }, 8, 27],
    ['evenly 8, 3 s, max 30', { pauseLength: 3, maxClip: 30 }, 8, 31.4],
    ['own stops', {}, [0, 368, 735, 1469, 2204], 9.5],
    ['9:16 own stops', {}, [368, 735], 5.4, END['9x16']],
    ['1:1 no pauses', {}, [], 6, END['1x1']],
    ['9:16 no pauses', {}, [], 6, END['9x16']],
  ]
  it.each(cases)('%s', (_n, s, stops, want, end) => {
    expect(Math.abs(make(s, stops, end).duration - want)).toBeLessThanOrEqual(0.0501)
  })
})

describe('curves', () => {
  const measured: [Motion, [number, number][]][] = [
    ['smooth', [[0.1, 0.0041], [0.25, 0.0622], [0.4, 0.2559], [0.5, 0.5], [0.75, 0.9378], [0.9, 0.9959]]],
    ['gentle', [[0.1, 0.0245], [0.25, 0.1469], [0.4, 0.3458], [0.5, 0.5], [0.75, 0.8531], [0.9, 0.9755]]],
    ['glide', [[0.1, 0.2716], [0.25, 0.5786], [0.4, 0.7836], [0.5, 0.8755], [0.75, 0.9847], [0.9, 0.999]]],
    ['steady', [[0.25, 0.25], [0.75, 0.75]]],
  ]
  it.each(measured)('%s at 100%% matches the original', (m, pts) => {
    for (const [t, y] of pts) expect(Math.abs(ease(m, t) - y)).toBeLessThan(0.001)
  })
  it('is constant speed at 0% and steeper at 200%, for every motion', () => {
    for (const m of ['smooth', 'gentle', 'glide'] as Motion[]) {
      for (const t of [0.1, 0.3, 0.7]) expect(ease(m, t, 0)).toBeCloseTo(t, 6)
      const mid = (k: number) => ease(m, 0.51, k) - ease(m, 0.49, k)
      if (m !== 'glide') expect(mid(200)).toBeGreaterThan(mid(100))
      else expect(ease(m, 0.2, 200)).toBeGreaterThan(ease(m, 0.2, 100))
    }
  })
  it('never moves backwards and always lands exactly', () => {
    for (const m of ['smooth', 'gentle', 'glide', 'steady'] as Motion[])
      for (const k of [0, 5, 50, 100, 150, 200]) {
        let last = 0
        for (let i = 0; i <= 500; i++) {
          const y = ease(m, i / 500, k)
          expect(y).toBeGreaterThanOrEqual(last - 1e-12)
          last = y
        }
        expect(last).toBe(1)
      }
  })
  it('strength changes neither the length nor the stops', () => {
    const a = make({ strength: 0 }, SEC)
    const b = make({ strength: 200 }, SEC)
    expect(a.duration).toBe(b.duration)
    expect(a.segments.filter((s) => s.kind === 'hold')).toEqual(b.segments.filter((s) => s.kind === 'hold'))
  })
})

describe('frames', () => {
  it('holds every pause for the exact number of identical frames', () => {
    for (const fps of [60, 30])
      for (const pauseLength of [0.3, 0.8, 1.7, 3])
        for (const motion of ['smooth', 'gentle', 'glide', 'steady'] as Motion[])
          for (const speed of [250, 700, 1950]) {
            const tl = make({ pauseLength, motion, speed }, SEC)
            const frames = planFrames(tl, fps)
            for (const y of SEC) {
              const held = frames.filter((f) => f.segment.kind === 'hold' && f.segment.from === y)
              expect(held.length).toBe(Math.round(pauseLength * fps))
              expect(new Set(held.map(framePosition))).toEqual(new Set([y]))
            }
            expect(frames.length).toBe(Math.round(tl.duration * fps))
          }
  })
  it('preview and renderer agree', () => {
    const tl = make({}, SEC)
    planFrames(tl, 60).forEach((f, i) => {
      expect(Math.abs(framePosition(f) - positionAt(tl, (i + 0.5) / 60))).toBeLessThan(25)
    })
  })
})

describe('section stops', () => {
  const sec = (top: number, height = 700): Section => ({ top, height, stop: top - 40, label: '', path: '' })
  const demo = [sec(671, 1042), sec(1713, 719), sec(2432, 353), sec(2785, 258), sec(3043, 330), sec(3373, 376)]
  const s = DEFAULTS
  it('16:9 stops at every reachable section of the demo page', () => {
    expect(sectionStops(demo, 810, 2939, s).stops).toEqual([631, 1673, 2392])
  })
  it('1:1 and 9:16 stop too, where the original finds nothing', () => {
    expect(sectionStops(demo, 1440, 2308, s).stops).toEqual([631, 1673])
    expect(sectionStops(demo, 2560, 1190, s).stops).toEqual([631])
  })
  it('keeps a stop near the bottom when that section was not on screen yet', () => {
    expect(sectionStops([sec(640), sec(2040, 900)], 810, 2150, s).stops).toEqual([600, 2000])
  })
  it('leaves the footer to the final still', () => {
    expect(sectionStops([sec(1040), { ...sec(2040), footer: true }], 810, 3000, s).stops).toEqual([1000])
  })
  it('ends a cut page on a section, not just past its heading', () => {
    const r = sectionStops([sec(1040), sec(3440), sec(6040)], 810, 9000, { speed: 700, maxClip: 5 })
    expect(r).toEqual({ stops: [1000], endAt: 3400 })
  })
  it('prefers a real section over a row of logos right above it', () => {
    expect(sectionStops([sec(772, 115), sec(975, 1182), sec(2200)], 810, 9000, s).stops).toEqual([935, 2160])
    expect(sectionStops([sec(772, 115), sec(1400, 1182)], 810, 9000, s).stops).toEqual([732, 1360])
  })
  it('makes a longer video of a long page, unless that is turned off', () => {
    const page = { height: 20810, sections: [sec(1040), sec(9040), sec(18040)] }
    const all = timelineFor(DEFAULTS, page, [])
    expect(all.stops).toEqual([1000, 9000, 18000])
    expect(all.end).toBe(20000)
    expect(all.duration).toBeCloseTo(20000 / 700 + 3 * 0.8 + 2, 5)
    const cut = timelineFor({ ...DEFAULTS, wholePage: false }, page, [])
    expect(cut.stops).toEqual([1000, 9000])
    expect(cut.duration).toBeLessThanOrEqual(22.001)
    // Only a pause on each section needs all of the page.
    expect(timelineFor({ ...DEFAULTS, pauseMode: 'none' }, page, []).end).toBe(14000)
  })
})

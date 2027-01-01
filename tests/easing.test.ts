import { describe, expect, it } from 'vitest'
import { bezier, calmed, cleanCurve, closest, CURVES, ease, progressOf, reach, readCurve, writeCurve, type Bezier, type Easing } from '../shared/easing'
import { cleanSettings } from '../shared/settings'
import { buildTimeline, DEFAULTS, framePosition, planFrames, positionAt, timelineFor, type Settings } from '../shared/timeline'

const e = (over: Partial<Easing>): Easing => ({ ...DEFAULTS, ...over })
const make = (over: Partial<Settings>, stops: number[], end = 3000) => buildTimeline({ ...DEFAULTS, ...over }, end, stops)
const sec = (top: number, height = 700) => ({ top, height, stop: top, label: '', path: '' })

describe('a curve of your own', () => {
  it('is the same curve as in CSS', () => {
    // Read from Chrome: an animation with this easing, stopped at these moments.
    const known: [Bezier, number, number][] = [
      [[0.42, 0, 0.58, 1], 0.25, 0.129162], [[0.25, 0.1, 0.25, 1], 0.5, 0.802403], [[0, 0, 1, 1], 0.3, 0.3], [[0.34, 1.5, 0.64, 1], 0.7, 1.06506],
      [[0.7, -0.4, 0.2, 1.3], 0.2, -0.060758], [[0.7, -0.4, 0.2, 1.3], 0.85, 1.03502],
    ]
    for (const [c, t, p] of known) expect(bezier(c, t), `${c} at ${t}`).toBeCloseTo(p, 3)
  })
  it('starts at 0 and lands exactly on 1, whatever the handles', () => {
    for (const c of [...Object.values(CURVES) as Bezier[], [0, 1.5, 0, -0.5], [1, -0.5, 1, 1.5]] as Bezier[]) {
      expect(bezier(c, 0)).toBe(0)
      expect(bezier(c, 1)).toBe(1)
      expect(bezier(c, 0.999999)).toBeCloseTo(1, 1)
    }
  })
  it('can be pasted in any common way, and nothing else gets through', () => {
    const want = [0.44, 0, 0.56, 1]
    for (const s of ['0.44, 0, 0.56, 1', 'cubic-bezier(0.44, 0, 0.56, 1)', 'cubic-bezier(.44,0,.56,1);', '[0.44, 0, 0.56, 1]', ' 0.44 0 0.56 1 ']) expect(readCurve(s), s).toEqual(want)
    for (const s of ['', '1, 2, 3', '0.1, 0.2, x, 1', 'ease-in-out', '1,2,3,4,5', 'alert(0,0,0,0)']) expect(readCurve(s), s).toBeNull()
    expect(readCurve('-3, 9, 2, -9')).toEqual([0, 1.5, 1, -0.5])
    expect(readCurve(writeCurve([0.16, 1, 0.3, 1]))).toEqual([0.16, 1, 0.3, 1])
    expect(cleanCurve([0, 0, NaN, 1])).toBeNull()
    expect(cleanSettings({ curve: [0.1, 0.2, 0.3] }).curve).toEqual(DEFAULTS.curve)
    expect(cleanSettings({ motion: 'custom', curve: [0.1, 0.2, 0.3, 0.4], sameTime: true, preloader: 'yes', bounce: 999 })).toEqual({ ...DEFAULTS, motion: 'custom', curve: [0.1, 0.2, 0.3, 0.4], sameTime: true, bounce: 60 })
  })
  it('begins close to the motion it replaces', () => {
    for (const from of [e({ motion: 'smooth' }), e({ motion: 'smooth', strength: 50 }), e({ motion: 'gentle' }), e({ motion: 'glide' }), e({ motion: 'steady' })]) {
      const c = closest(from)
      for (let t = 0; t <= 1; t += 0.05) expect(Math.abs(bezier(c, t) - ease(from.motion, t, from.strength)), `${from.motion} at ${t.toFixed(2)}`).toBeLessThan(0.05)
    }
  })
})

describe('a spring', () => {
  it('goes past its goal only with a bounce, more with more', () => {
    const top = (bounce: number) => reach(e({ motion: 'spring', bounce }), 2)[1]
    expect(top(0)).toBe(1)
    expect(top(20)).toBeGreaterThan(1.005)
    expect(top(20)).toBeLessThan(1.05)
    expect(top(60)).toBeGreaterThan(top(20))
  })
  it('moves without a jump and is at rest when it ends', () => {
    for (const bounce of [0, 20, 60]) for (const settle of [0.2, 0.6, 2]) {
      const at = (i: number) => progressOf(e({ motion: 'spring', bounce, settle }), i / 600, 2)
      let most = 0
      for (let i = 1; i <= 600; i++) most = Math.max(most, Math.abs(at(i) - at(i - 1)))
      expect(most, `${bounce}%, ${settle} s`).toBeLessThan(0.02)
      expect(at(600)).toBe(1)
      expect(Math.abs(at(600) - at(597))).toBeLessThan(0.0005)
    }
  })
  it('adds its settle time to every move, and the pause begins after it', () => {
    const a = make({ motion: 'smooth' }, [1000, 2000])
    const b = make({ motion: 'spring', settle: 0.5 }, [1000, 2000])
    expect(b.duration - a.duration).toBeCloseTo(3 * 0.5, 5)
    for (const fps of [30, 60]) for (const f of planFrames(b, fps).filter((x) => x.segment.kind === 'hold')) expect([0, 1000, 2000, 3000]).toContain(framePosition(f))
  })
  it('never runs into the top or the bottom of the page', () => {
    for (const over of [{ motion: 'spring', bounce: 60 }, { motion: 'custom', curve: [0.5, -0.5, 0.5, 1.5] }] as Partial<Settings>[]) {
      const frames = planFrames(make(over, [1000, 2950]), 60).map(framePosition)
      expect(Math.min(...frames)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...frames)).toBeLessThanOrEqual(3000)
      // In the middle of the page it does go past.
      expect(Math.max(...planFrames(make(over, [1000]), 60).filter((f) => f.segment.to === 1000 && f.segment.kind === 'move').map(framePosition))).toBeGreaterThan(1020)
    }
    expect(calmed(e({ motion: 'custom', curve: [0.5, -0.5, 0.5, 1.5] }), [true, false]).curve).toEqual([0.5, 0, 0.5, 1.5])
  })
  it('looks the same in the preview as in the video', () => {
    for (const over of [{ motion: 'spring' }, { motion: 'custom', curve: CURVES.Snappy }] as Partial<Settings>[]) {
      const tl = make(over, [1000, 2000])
      planFrames(tl, 60).forEach((f, i) => expect(Math.abs(framePosition(f) - positionAt(tl, (i + 0.5) / 60))).toBeLessThan(60))
    }
  })
})

describe('the length of moves', () => {
  const lengths = (tl: ReturnType<typeof make>) => tl.segments.filter((g) => g.kind === 'move').map((g) => +(g.end - g.start).toFixed(4))
  it('is the same for every move if asked', () => {
    expect(lengths(make({ sameTime: true, moveTime: 1.2 }, [300, 2000]))).toEqual([1.2, 1.2, 1.2])
    // Even far apart, and however slow the speed is.
    expect(make({ sameTime: true, moveTime: 1.2, speed: 50 }, [300, 2000]).end).toBe(3000)
  })
  it('ends a limited clip at an earlier section instead of hurrying', () => {
    const page = { height: 20810, sections: Array.from({ length: 12 }, (_, i) => sec(1000 + i * 1500)) }
    const s: Settings = { ...DEFAULTS, sameTime: true, moveTime: 1.2, wholePage: false, maxClip: 10 }
    const tl = timelineFor(s, page, [])
    expect(new Set(lengths(tl))).toEqual(new Set([1.2]))
    expect(tl.duration).toBeLessThanOrEqual(12)
    expect(tl.stops.length).toBe(4)
    expect(tl.end).toBe(1000 + 4 * 1500)
    expect(timelineFor({ ...s, wholePage: true }, page, []).stops.length).toBe(12)
    // Without pauses there is nothing to compare, so the speed counts.
    expect(timelineFor({ ...s, pauseMode: 'none' }, page, []).duration).toBeCloseTo(12, 5)
  })
  it('gets shorter for high speeds, and stays as it was up to 2,000', () => {
    expect(lengths(make({ speed: 2000 }, [500, 1000]))).toEqual([0.6, 0.6, 1])
    expect(lengths(make({ speed: 6000 }, [500, 1000]))).toEqual([0.2, 0.2, 0.3333])
    expect(make({ speed: 6000 }, []).duration).toBeCloseTo(2 + 4 / 3, 3)
    // Even then it takes a dozen pictures from one section to the next.
    expect(planFrames(make({ speed: 6000 }, [500]), 60).filter((f) => f.segment.to === 500 && f.segment.kind === 'move').length).toBe(12)
  })
  it('is long when it is slow', () => {
    const page = { height: 3810, sections: [sec(1000)] }
    expect(timelineFor({ ...DEFAULTS, speed: 50 }, page, []).duration).toBeCloseTo(3000 / 50 + 0.8 + 2, 5)
  })
})

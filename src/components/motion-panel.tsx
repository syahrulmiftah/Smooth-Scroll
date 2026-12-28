import { useMemo } from 'react'
import { ease, LIMITS, type Motion, type Settings } from '../../shared/timeline'
import { Choice, SliderField } from './field'
import { secs } from '@/lib/utils-format'

const HELP: Record<Motion, string> = {
  smooth: 'Eases in and out of every move.',
  gentle: 'A softer start and stop, with more time in the middle.',
  glide: 'Starts at full speed and settles at the end.',
  steady: 'Constant speed, like a screen recording.',
}

/** Small drawing of the curve, bent by the current strength. */
function Curve({ motion, strength }: { motion: Motion; strength: number }) {
  const d = useMemo(() => {
    const pts = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24
      return `${(2 + t * 16).toFixed(1)} ${(14 - ease(motion, t, strength) * 12).toFixed(1)}`
    })
    return `M${pts.join('L')}`
  }, [motion, strength])
  return <svg viewBox="0 0 20 16" className="h-4 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d={d} /></svg>
}

export function MotionPanel({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const opt = (value: Motion, label: string) => ({ value, label, icon: <Curve motion={value} strength={s.strength} /> })
  return (
    <div className="space-y-6">
      <Choice
        label="Motion" value={s.motion} onChange={(motion) => set({ motion })} help={HELP[s.motion]}
        options={[opt('smooth', 'Smooth'), opt('gentle', 'Gentle'), opt('glide', 'Glide in'), opt('steady', 'Steady')]}
      />
      <SliderField
        label="Curve strength" value={s.strength} shown={s.motion === 'steady' ? 'Off' : `${s.strength}%`} limits={LIMITS.strength}
        onChange={(strength) => set({ strength })} disabled={s.motion === 'steady'}
        help={s.motion === 'steady' ? 'Steady has no curve to adjust.' : '100% is the standard curve. Higher starts and stops softer, with a faster middle.'}
      />
      <SliderField label="Speed" value={s.speed} shown={`${s.speed} px/s`} limits={LIMITS.speed} onChange={(speed) => set({ speed })} />
      <SliderField label="Still at top and at the end" value={s.still} shown={secs(s.still)} limits={LIMITS.still} onChange={(still) => set({ still })} />
      <SliderField
        label="Longest clip" value={s.maxClip} shown={`${s.maxClip} s`} limits={LIMITS.maxClip} onChange={(maxClip) => set({ maxClip })}
        help="Long pages are cut at this length. Raise the speed to fit more of the page."
      />
    </div>
  )
}

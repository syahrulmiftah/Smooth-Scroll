import { useMemo } from 'react'
import { ease, LIMITS, showsAll, type Motion, type Settings } from '../../shared/timeline'
import { Choice, SliderField } from './field'
import { t, type Msg } from '@/lib/i18n'
import { count, secs } from '@/lib/utils-format'

const HELP: Record<Motion, Msg> = {
  smooth: 'Eases in and out of every move.',
  gentle: 'A softer start and stop, with more time in the middle.',
  glide: 'Starts at full speed and settles at the end.',
  steady: 'Constant speed, like a screen recording.',
}

/** Small drawing of the curve, bent by the current strength. */
function Curve({ motion, strength }: { motion: Motion; strength: number }) {
  const d = useMemo(() => {
    const pts = Array.from({ length: 25 }, (_, i) => {
      const at = i / 24
      return `${(2 + at * 16).toFixed(1)} ${(14 - ease(motion, at, strength) * 12).toFixed(1)}`
    })
    return `M${pts.join('L')}`
  }, [motion, strength])
  return <svg viewBox="0 0 20 16" className="h-4 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d={d} /></svg>
}

export function MotionPanel({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const opt = (value: Motion, label: Msg) => ({ value, label: t(label), icon: <Curve motion={value} strength={s.strength} /> })
  const steady = s.motion === 'steady'
  return (
    <div className="space-y-5">
      <Choice
        label={t('Motion')} value={s.motion} onChange={(motion) => set({ motion })} help={t(HELP[s.motion])}
        options={[opt('smooth', 'Smooth'), opt('gentle', 'Gentle'), opt('glide', 'Glide in'), opt('steady', 'Steady')]}
      />
      <SliderField
        label={t('Curve strength')} value={s.strength} shown={steady ? t('Off') : `${s.strength}%`} limits={LIMITS.strength}
        onChange={(strength) => set({ strength })} disabled={steady}
        help={steady ? t('Steady has no curve to adjust.') : t('100% is the standard curve. Higher starts and stops softer.')}
      />
      <SliderField label={t('Speed')} value={s.speed} shown={t('{n} px/s', { n: count(s.speed) })} limits={LIMITS.speed} onChange={(speed) => set({ speed })} />
      <SliderField label={t('Still at top and end')} value={s.still} shown={secs(s.still)} limits={LIMITS.still} onChange={(still) => set({ still })} />
      <SliderField
        label={t('Longest clip')} value={s.maxClip} shown={showsAll(s) ? t('Off') : secs(s.maxClip)} limits={LIMITS.maxClip} onChange={(maxClip) => set({ maxClip })} disabled={showsAll(s)}
        help={showsAll(s) ? t('Not used while “Show every section” is on.') : t('Long pages are cut here. A higher speed fits more in.')}
      />
    </div>
  )
}

import { useMemo } from 'react'
import { closest, progressOf, writeCurve, type Easing, type Motion } from '../../shared/easing'
import { DEFAULTS, LIMITS, showsAll, type Settings } from '../../shared/timeline'
import { CurveDialog } from './curve-dialog'
import { CurveView } from './curve-view'
import { Choice, SliderField, SpeedField, SwitchField } from './field'
import { t, type Msg } from '@/lib/i18n'
import { secs } from '@/lib/utils-format'

const HELP: Record<Motion, Msg> = {
  smooth: 'Eases in and out of every move.',
  gentle: 'A softer start and stop, with more time in the middle.',
  glide: 'Starts at full speed and settles at the end.',
  steady: 'Constant speed, like a screen recording.',
  custom: 'A curve you draw yourself.',
  spring: 'Goes slightly past a section and settles.',
}

/** Small drawing of the curve, as it is now. */
function Curve({ easing, motion }: { easing: Easing; motion: Motion }) {
  const d = useMemo(() => {
    const pts = Array.from({ length: 25 }, (_, i) => `${(2 + (i / 24) * 16).toFixed(1)} ${(14 - progressOf({ ...easing, motion }, i / 24, 1.8) * 11).toFixed(1)}`)
    return `M${pts.join('L')}`
  }, [motion, easing])
  return <svg viewBox="0 0 20 16" className="h-4 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden><path d={d} /></svg>
}

/** The last curve that wasn't drawn by hand. It may be replaced. */
let made = writeCurve(DEFAULTS.curve)

export function MotionPanel({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const { motion, strength, curve, bounce, settle } = s
  const easing = useMemo(() => ({ motion, strength, curve, bounce, settle }), [motion, strength, curve, bounce, settle])
  const opt = (value: Motion, label: Msg) => ({ value, label: t(label), title: t(HELP[value]), icon: <Curve motion={value} easing={easing} /> })
  const pick = (m: Motion) => {
    if (m !== 'custom' || motion === 'custom' || writeCurve(curve) !== made) return set({ motion: m })
    // It begins as what was there before.
    const c = closest(easing)
    made = writeCurve(c)
    set({ motion: m, curve: c })
  }
  const paused = s.pauseMode !== 'none'
  const same = s.sameTime && paused
  const seconds = (same ? s.moveTime : 1.2) + (motion === 'spring' ? settle : 0)
  return (
    <div className="space-y-4">
      <Choice
        label={t('Motion')} value={motion} onChange={pick}
        options={[opt('smooth', 'Smooth'), opt('gentle', 'Gentle'), opt('glide', 'Glide in'), opt('steady', 'Steady'), opt('custom', 'Custom'), opt('spring', 'Spring')]}
      />
      <CurveView easing={easing} seconds={seconds} />
      {motion === 'custom' ? <CurveDialog easing={easing} seconds={seconds} onChange={(c) => set({ curve: c })} />
        : motion === 'spring' ? (
          <>
            <SliderField label={t('Bounce')} value={bounce} shown={bounce ? `${bounce}%` : t('Off')} limits={LIMITS.bounce} onChange={(v) => set({ bounce: v })} />
            <SliderField label={t('Settle time')} value={settle} shown={secs(settle)} limits={LIMITS.settle} onChange={(v) => set({ settle: v })} />
          </>
        ) : (
          <SliderField
            label={t('Curve strength')} value={strength} shown={motion === 'steady' ? t('Off') : `${strength}%`} limits={LIMITS.strength}
            onChange={(v) => set({ strength: v })} disabled={motion === 'steady'}
            help={motion === 'steady' ? t('Steady has no curve to adjust.') : t('100% is the standard curve. Higher starts and stops softer.')}
          />
        )}
      <div className="space-y-3 border-t pt-4">
        <SwitchField label={t('Same time per move')} on={same} disabled={!paused} onChange={(sameTime) => set({ sameTime })} />
        {same ? <SliderField label={t('Time per move')} value={s.moveTime} shown={secs(s.moveTime)} limits={LIMITS.moveTime} onChange={(moveTime) => set({ moveTime })} />
          : <SpeedField label={t('Speed')} box={t('Speed in pixels per second')} value={s.speed} onChange={(speed) => set({ speed })} />}
      </div>
      <SliderField
        label={t('Longest clip')} value={s.maxClip} shown={showsAll(s) ? t('Off') : secs(s.maxClip)} limits={LIMITS.maxClip} onChange={(maxClip) => set({ maxClip })} disabled={showsAll(s)}
        help={showsAll(s) ? t('Not used while “Show every section” is on.') : t('Long pages are cut here. A higher speed fits more in.')}
      />
    </div>
  )
}

import { FORMATS, shapeOf, type PauseMode, type Settings } from '../../shared/timeline'
import type { Motion } from '../../shared/easing'
import { screenName } from './settings-panel'
import { sizeLabel } from './shots-panel'
import { t, type Msg } from '@/lib/i18n'

const PAUSES: Record<PauseMode, Msg> = { none: 'No pauses', sections: 'Each section', even: 'Evenly', own: 'Your own spots' }
const MOTIONS: Record<Motion, Msg> = { smooth: 'Smooth', gentle: 'Gentle', glide: 'Glide in', steady: 'Steady', custom: 'Custom', spring: 'Spring' }

/** What is made besides the video, and around it. */
function extrasOf(s: Settings) {
  const paused = s.pauseMode !== 'none'
  const gif = s.gif === 'whole' || s.gif === 'both' || (s.gif === 'clips' && paused)
  return (s.output === 'video' ? [
    s.preloader && t('preloader'), s.loop && t('loop'), s.frame !== 'none' && t('frame'),
    paused && s.clips && t('clips'), paused && s.pictures !== 'none' && s.pictures.toUpperCase(), gif && 'GIF',
  ] : [s.frame !== 'none' && t('frame')]).filter(Boolean).map((x) => `+ ${x}`)
}

/** Settings in one line. A screen is only mentioned if there is one. */
export function describe(s: Settings, screens: number[] = [s.screen], motion = false) {
  const on = screens.length ? screens.map(screenName).join(' + ') : ''
  if (s.output !== 'video') {
    return [on, s.output === 'hero' ? t('Hero only') : t('Every section'), s.shotSizes.map(sizeLabel).join(', '), s.shotFormat.toUpperCase() + (s.shotSharp ? ' 2×' : ''), ...extrasOf(s)].filter(Boolean).join(' · ')
  }
  const { width, height } = shapeOf(s)
  const shape = `${s.format === 'custom' ? '' : `${FORMATS[s.format].label.split(' · ')[0]}, `}${width}×${height}`
  return [on ? `${on} → ${shape}` : shape, `${s.fps} fps`, motion && t(MOTIONS[s.motion]), t(PAUSES[s.pauseMode]), ...extrasOf(s)].filter(Boolean).join(' · ')
}

import { Plus, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { FORMATS, LIMITS, MAX_OWN_STOPS, PAGE_WIDTH, videoSize, type FormatId, type PauseMode, type Settings, type Timeline } from '../../shared/timeline'
import type { OwnStop } from '@/App'
import { Choice, Heading, NumberField, SliderField } from './field'
import { Switch } from '@/components/ui/switch'
import { Button } from '@/components/ui/button'
import { px, secs } from '@/lib/utils-format'
import { cn } from '@/lib/utils'

export const SCREENS = { phone: 390, tablet: 820, computer: PAGE_WIDTH }
type Screen = keyof typeof SCREENS | 'custom'
const SCREEN_HELP: Record<Screen, string> = {
  phone: 'The site as it looks on a phone, 390 px wide.',
  tablet: 'The site as it looks on a tablet, 820 px wide.',
  computer: 'The site as it looks on a computer, 1440 px wide.',
  custom: 'The site laid out for exactly this width, from 320 to 1920 px.',
}

type Part = { s: Settings; set: (v: Partial<Settings>) => void }

/** With `fit`, there is one more choice: a shape that suits each screen. */
export function FormatField({ s, set, fit }: Part & { fit?: { on: boolean; set: (on: boolean) => void } }) {
  const made = videoSize(s.videoWidth, s.videoHeight)
  const changed = made.width !== s.videoWidth || made.height !== s.videoHeight
  const value = fit?.on ? 'fit' : s.format
  return (
    <div className="space-y-3">
      <Choice
        label="Format" value={value} onChange={(v) => { fit?.set(v === 'fit'); if (v !== 'fit') set({ format: v }) }}
        help={fit?.on ? 'Tall for phones (1080×1920), portrait for tablets (1080×1440), wide for computers (1920×1080).' : undefined}
        options={[
          ...(fit ? [{ value: 'fit' as const, label: 'Fit each screen' }] : []),
          ...(Object.keys(FORMATS) as FormatId[]).map((id) => ({ value: id as Settings['format'], label: FORMATS[id].label })),
          { value: 'custom' as const, label: 'Custom size' },
        ]}
      />
      {value === 'custom' && (
        <>
          <div className="flex items-end gap-2">
            <NumberField label="Video width" value={s.videoWidth} limits={LIMITS.videoWidth} onChange={(videoWidth) => set({ videoWidth })} />
            <span className="pb-1.5 text-muted-foreground">×</span>
            <NumberField label="Video height" value={s.videoHeight} limits={LIMITS.videoHeight} onChange={(videoHeight) => set({ videoHeight })} />
          </div>
          <p className="text-xs text-balance text-muted-foreground">{changed ? `Will be made as ${made.width}×${made.height}, the closest size that plays everywhere.` : 'Any size from 240 to 3840, up to as many pixels as 4K.'}</p>
        </>
      )}
    </div>
  )
}

export const RateField = ({ s, set }: Part) => (
  <Choice
    label="Frame rate" value={String(s.fps) as '60' | '30'} onChange={(v) => set({ fps: v === '60' ? 60 : 30 })}
    options={[{ value: '60', label: '60 fps' }, { value: '30', label: '30 fps' }]}
  />
)

export const CleanField = ({ s, set }: Part) => (
  <div className="space-y-2.5">
    <label className="flex items-center justify-between gap-3 text-sm font-medium">
      Hide cookie banners and chat <Switch checked={s.clean} onCheckedChange={(clean) => set({ clean })} aria-label="Hide cookie banners and chat" />
    </label>
    <p className="text-xs text-balance text-muted-foreground">Turn this off if something you wanted is missing.</p>
  </div>
)

export function OutputPanel(p: {
  s: Settings
  set: (v: Partial<Settings>) => void
  timeline: Timeline | null
  sectionCount: number | null
  own: OwnStop[]
  selected: number | null
  onSelect: (id: number) => void
  onAdd: () => void
  onRemove: (id: number) => void
  onClear: () => void
  onFromSections: () => void
  onNudge: (id: number, by: number) => void
  onReset: () => void
}) {
  const { s, set, timeline } = p
  const none = timeline && s.pauseMode === 'sections' && !timeline.stops.length
  const help: Record<PauseMode, string> = {
    none: 'One continuous scroll from top to bottom.',
    sections: none
      ? p.sectionCount && p.sectionCount > 1
        ? 'Every section is already on screen at the top or the end, so there is nowhere to stop. Try another format, or your own spots.'
        : 'No separate sections were found on this page. Try Evenly or Your own spots.'
      : 'Stops where each section begins. Not quite right? Drag a marker on the page map.',
    even: 'Stops spread evenly along the page.',
    own: 'Drag a marker on the page map, or select a stop and drag the preview itself.',
  }
  const when = (y: number) => {
    if (!timeline) return ''
    if (y <= 0) return 'at the top'
    const g = timeline.segments.find((x) => x.kind === 'hold' && x.stop >= 0 && x.from === Math.round(y))
    return g ? `at ${secs(g.start)}` : 'after the cut'
  }
  const [ownScreen, setOwnScreen] = useState(!Object.values(SCREENS).includes(s.screen))
  const screen: Screen = ownScreen ? 'custom' : ((Object.keys(SCREENS) as (keyof typeof SCREENS)[]).find((k) => SCREENS[k] === s.screen) ?? 'custom')
  const wide = s.format === '1080p' || s.format === '4k'
  const pickScreen = (v: Screen) => {
    setOwnScreen(v === 'custom')
    // A phone layout in a wide video would only show a sliver of the page.
    if (v !== 'custom') set({ screen: SCREENS[v], ...(v === 'phone' && wide ? { format: '9x16' as const } : {}) })
  }
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Choice
          label="Pauses" value={s.pauseMode} onChange={(pauseMode) => set({ pauseMode })} help={help[s.pauseMode]}
          options={[
            { value: 'none', label: 'No pauses' }, { value: 'sections', label: 'Each section' },
            { value: 'even', label: 'Evenly' }, { value: 'own', label: 'Your own spots' },
          ]}
        />
        {s.pauseMode === 'even' && (
          <SliderField label="Number of pauses" value={s.evenCount} shown={String(s.evenCount)} limits={LIMITS.evenCount} onChange={(evenCount) => set({ evenCount })} />
        )}
        {s.pauseMode === 'own' && (
          <div className="space-y-2">
            <Heading value={timeline && p.own.length ? `${timeline.stops.length} in video` : undefined}>Where the frame stops</Heading>
            {!p.own.length && <p className="text-xs text-muted-foreground">No stops yet. Move the preview to the frame you want and press “Stop on this frame”.</p>}
            <ol className="space-y-1">
              {p.own.map((o, i) => (
                <li key={o.id} className="flex items-center gap-1">
                  <button
                    type="button" onClick={() => p.onSelect(o.id)} aria-current={p.selected === o.id}
                    aria-label={`Stop ${i + 1}, ${Math.round(o.y)} pixels down. Arrow keys move it.`}
                    onKeyDown={(e) => {
                      const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
                      if (d) { e.preventDefault(); p.onNudge(o.id, d * (e.shiftKey ? 50 : 5)) }
                    }}
                    className={cn(
                      'flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border px-2 text-left text-sm tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                      p.selected === o.id && 'border-stop bg-stop/12',
                    )}
                  >
                    <span className="grid size-5 shrink-0 place-items-center rounded bg-stop text-xs font-medium text-stop-foreground">{i + 1}</span>
                    <span className="truncate">{px(o.y)} down</span>
                    <span className="ml-auto shrink-0 text-xs text-muted-foreground">{when(o.y)}</span>
                  </button>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove stop ${i + 1}`} onClick={() => p.onRemove(o.id)}><X /></Button>
                </li>
              ))}
            </ol>
            <Button type="button" variant="outline" size="sm" className="w-full" onClick={p.onAdd} disabled={!timeline || p.own.length >= MAX_OWN_STOPS}><Plus /> New frame stop</Button>
            <div className="flex flex-wrap gap-x-4">
              <Button type="button" variant="link" size="sm" className="px-0" onClick={p.onFromSections} disabled={!timeline}>Start from the section tops</Button>
              <Button type="button" variant="link" size="sm" className="px-0" onClick={p.onClear} disabled={!p.own.length}>Remove all</Button>
            </div>
          </div>
        )}
        {s.pauseMode !== 'none' && (
          <SliderField label="Pause length" value={s.pauseLength} shown={secs(s.pauseLength)} limits={LIMITS.pauseLength} onChange={(pauseLength) => set({ pauseLength })} />
        )}
      </div>
      <div className="space-y-3">
        <Choice
          label="Screen" value={screen} onChange={pickScreen} help={SCREEN_HELP[screen]}
          options={[{ value: 'phone', label: 'Phone' }, { value: 'tablet', label: 'Tablet' }, { value: 'computer', label: 'Computer' }, { value: 'custom', label: 'Custom width' }]}
        />
        {screen === 'custom' && <NumberField label="Screen width (px)" value={s.screen} limits={LIMITS.screen} onChange={(v) => set({ screen: v })} />}
      </div>
      <FormatField s={s} set={set} />
      <RateField s={s} set={set} />
      <CleanField s={s} set={set} />
      <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={() => { setOwnScreen(false); p.onReset() }}><RotateCcw /> Reset to defaults</Button>
    </div>
  )
}

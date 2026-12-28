import { Plus, RotateCcw, X } from 'lucide-react'
import { FORMATS, LIMITS, MAX_OWN_STOPS, type FormatId, type PauseMode, type Settings, type Timeline } from '../../shared/timeline'
import type { OwnStop } from '@/App'
import { Choice, Heading, SliderField } from './field'
import { Button } from '@/components/ui/button'
import { px, secs } from '@/lib/utils-format'
import { cn } from '@/lib/utils'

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
      <Choice
        label="Format" value={s.format} onChange={(format) => set({ format })}
        options={(Object.keys(FORMATS) as FormatId[]).map((id) => ({ value: id, label: FORMATS[id].label }))}
      />
      <Choice
        label="Frame rate" value={String(s.fps) as '60' | '30'} onChange={(v) => set({ fps: v === '60' ? 60 : 30 })}
        options={[{ value: '60', label: '60 fps' }, { value: '30', label: '30 fps' }]}
      />
      <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={p.onReset}><RotateCcw /> Reset to defaults</Button>
    </div>
  )
}

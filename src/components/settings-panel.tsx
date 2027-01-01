import { useState, type ReactNode } from 'react'
import { ImageDown, ListRestart, Loader2, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import {
  FORMATS, LIMITS, MAX_OWN_STOPS, PAGE_WIDTH, videoSize, type FormatId, type PauseMode, type Settings, type Timeline,
} from '../../shared/timeline'
import type { OwnStop } from './editor'
import { Choice, Heading, Help, NumberField, picked, SliderField, SwitchField } from './field'
import { FrameTab } from './frame-tab'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { t, type Msg } from '@/lib/i18n'
import type { ListPrefs } from '@/lib/storage'
import { px, secs } from '@/lib/utils-format'
import { cn } from '@/lib/utils'

export const SCREENS = { phone: 390, tablet: 820, computer: PAGE_WIDTH }
type Known = keyof typeof SCREENS
const KNOWN = Object.keys(SCREENS) as Known[]
const NAMES: Record<Known, Msg> = { phone: 'Phone', tablet: 'Tablet', computer: 'Computer' }
export const screenName = (w: number) => { const k = KNOWN.find((x) => SCREENS[x] === w); return k ? `${t(NAMES[k])}, ${w} px` : `${w} px` }

type Part = { s: Settings; set: (v: Partial<Settings>) => void }

/** The stops that were chosen by hand, and what can be done with them. */
export interface Stops {
  timeline: Timeline | null
  sectionCount: number | null
  list: OwnStop[]
  selected: number | null
  onSelect: (id: number) => void
  onAdd: () => void
  onRemove: (id: number) => void
  onClear: () => void
  onFromSections: () => void
  onNudge: (id: number, by: number) => void
}
/** Settings for a list of links. */
export interface Many { prefs: ListPrefs; set: (p: Partial<ListPrefs>) => void }

export function SettingsPanel({ s, set, stops, many, picture, onReset, children }: Part & {
  stops?: Stops
  many?: Many
  /** Saves the whole page as one picture. */
  picture?: { busy: boolean; ready: boolean; size: string; save: () => void }
  onReset: () => void
  /** Always in sight, below the settings. */
  children: ReactNode
}) {
  const [tab, setTab] = useState('pauses')
  // A list of links has no stops of its own.
  const mode = many && s.pauseMode === 'own' ? 'sections' : s.pauseMode
  const video = s.output === 'video'
  // Pictures have no pauses, and no beginning or end.
  const open = video || !['pauses', 'ends'].includes(tab) ? tab : 'format'
  return (
    <section aria-label={t('Pauses, format and extras')} className="flex min-h-0 flex-col rounded-xl border bg-card p-3">
      <Tabs value={open} onValueChange={setTab} className="min-h-0 flex-1 gap-3">
        <TabsList className="w-full [&>button]:gap-1 [&>button]:px-1 [&>button]:text-xs">
          {video && <TabsTrigger value="pauses">{t('Pauses')}</TabsTrigger>}
          {video && <TabsTrigger value="ends">{t('Start & end')}{(s.preloader || s.loop) && <On />}</TabsTrigger>}
          <TabsTrigger value="format">{video ? t('Format') : many ? t('Screens') : t('Screen')}</TabsTrigger>
          <TabsTrigger value="frame">{t('Frame')}{s.frame !== 'none' && <On />}</TabsTrigger>
          <TabsTrigger value="extras">{t('Extras')}{video && (((s.clips || s.pictures !== 'none') && mode !== 'none') || s.gif !== 'none') && <On />}</TabsTrigger>
        </TabsList>
        <TabsContent value="pauses" className="panel -mx-1 space-y-4 px-1"><PausesTab s={s} set={set} mode={mode} stops={stops} /></TabsContent>
        <TabsContent value="ends" className="panel -mx-1 space-y-4 px-1"><EndsTab s={s} set={set} /></TabsContent>
        <TabsContent value="format" className="panel -mx-1 space-y-4 px-1"><FormatTab s={s} set={set} many={many} /></TabsContent>
        <TabsContent value="frame" className="panel -mx-1 space-y-4 px-1"><FrameTab s={s} set={set} wide={many ? many.prefs.screens.some((w) => w > 500) : s.screen > 500} /></TabsContent>
        <TabsContent value="extras" className="panel -mx-1 space-y-4 px-1">
          {video && <ExtrasTab s={s} set={set} off={mode === 'none'} />}
          {picture && (
            <div className={cn('flex items-center justify-between gap-2', video && 'border-t pt-4')}>
              <Heading>{t('Whole page')}</Heading>
              <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground tabular-nums">{picture.size}</span>
              <Button variant="outline" size="sm" aria-label={t('Save one long picture now')} title={t('Save one long picture now')} onClick={picture.save} disabled={!picture.ready || picture.busy}>
                {picture.busy ? <Loader2 className="animate-spin" /> : <ImageDown />} {t('Save')}
              </Button>
            </div>
          )}
          <div className={cn((video || picture) && 'border-t pt-4')}><SwitchField label={t('Hide cookie banners and chat')} on={s.clean} onChange={(clean) => set({ clean })} /></div>
          <Button type="button" variant="ghost" size="sm" className="-ml-2 text-muted-foreground" onClick={onReset}><RotateCcw /> {t('Reset to defaults')}</Button>
        </TabsContent>
      </Tabs>
      <div className="mt-3 space-y-2 border-t pt-3">{children}</div>
    </section>
  )
}

/** Something in this tab is switched on. */
const On = () => <i className="relative -ml-1 size-0 self-start" aria-hidden><i className="absolute top-0.5 left-0 size-1.5 rounded-full bg-stop" /></i>

const EndsTab = ({ s, set }: Part) => (
  <>
    <div className="space-y-3">
      <SwitchField
        label={t('Record the preloader')} on={s.preloader} onChange={(preloader) => set({ preloader })}
        help={t('Starts with a fresh visit: the loading animation and how the page opens, then the scrolling.')}
      />
      {s.preloader && (
        <>
          <SliderField label={t('Delay after it')} value={s.preloaderHold} shown={secs(s.preloaderHold)} limits={LIMITS.preloaderHold} onChange={(preloaderHold) => set({ preloaderHold })} />
          <Help>{t('The preview here shows only the scrolling part.')}</Help>
        </>
      )}
    </div>
    <div className="border-t pt-4">
      <SliderField label={t('Still at top and end')} value={s.still} shown={secs(s.still)} limits={LIMITS.still} onChange={(still) => set({ still })} />
    </div>
    <div className="space-y-3 border-t pt-4">
      <SwitchField label={t('Perfect loop')} on={s.loop} onChange={(loop) => set({ loop })} help={t('Scrolls back to the top at the end, so the video repeats without a jump.')} />
      {s.loop && <SliderField label={t('Time back to the top')} value={s.loopTime} shown={secs(s.loopTime)} limits={LIMITS.loopTime} onChange={(loopTime) => set({ loopTime })} />}
      {s.loop && s.preloader && <Help>{t('With the preloader in it, you will see where the video starts again.')}</Help>}
    </div>
  </>
)

function PausesTab({ s, set, mode, stops }: Part & { mode: PauseMode; stops?: Stops }) {
  const none = stops?.timeline && mode === 'sections' && !stops.timeline.stops.length
  const help: Record<PauseMode, Msg> = {
    none: 'One continuous scroll from top to bottom.',
    sections: none
      ? stops.sectionCount && stops.sectionCount > 1
        ? 'Every section is already on screen at the top or the end, so there is nowhere to stop. Try another format, or your own spots.'
        : 'No separate sections were found on this page. Try Evenly or Your own spots.'
      : stops ? 'Stops where each section begins. Not quite right? Drag a marker on the page map.' : 'Stops where each section begins.',
    even: 'Stops spread evenly along the page.',
    own: 'Drag a marker on the page map, or select a stop and drag the preview itself.',
  }
  return (
    <>
      <Choice
        bare label={t('Pauses')} value={mode} onChange={(pauseMode) => set({ pauseMode })} help={mode === 'own' && stops?.list.length ? undefined : t(help[mode])}
        options={[
          { value: 'none', label: t('No pauses') }, { value: 'sections', label: t('Each section') },
          { value: 'even', label: t('Evenly') }, ...(stops ? [{ value: 'own' as const, label: t('Your own spots') }] : []),
        ]}
      />
      {mode === 'even' && <SliderField label={t('Number of pauses')} value={s.evenCount} shown={String(s.evenCount)} limits={LIMITS.evenCount} onChange={(evenCount) => set({ evenCount })} />}
      {mode === 'own' && stops && <OwnStops {...stops} />}
      {mode === 'sections' && (
        <SwitchField
          label={t('Show every section')} on={s.wholePage} onChange={(wholePage) => set({ wholePage })}
          help={s.wholePage ? t('Long pages make a longer video.') : t('Long pages are cut after {n}.', { n: secs(s.maxClip) })}
        />
      )}
      {mode !== 'none' && <SliderField label={t('Pause length')} value={s.pauseLength} shown={secs(s.pauseLength)} limits={LIMITS.pauseLength} onChange={(pauseLength) => set({ pauseLength })} />}
    </>
  )
}

function OwnStops(p: Stops) {
  const { timeline } = p
  const when = (y: number) => {
    if (!timeline) return ''
    if (y <= 0) return t('at the top')
    const g = timeline.segments.find((x) => x.kind === 'hold' && x.stop >= 0 && x.from === Math.round(y))
    return g ? t('at {time}', { time: secs(g.start) }) : t('after the cut')
  }
  return (
    <div className="space-y-2">
      <Heading value={timeline && p.list.length ? t('{n} in video', { n: timeline.stops.length }) : undefined}>{t('Where the frame stops')}</Heading>
      {!p.list.length && <Help>{t('No stops yet. Move the preview to the frame you want and press “Stop on this frame”.')}</Help>}
      <ol className="grid grid-cols-2 gap-1">
        {p.list.map((o, i) => (
          <li key={o.id} className={cn('flex h-6 min-w-0 items-center rounded-md border', p.selected === o.id && 'border-stop bg-stop/12')}>
            <button
              type="button" onClick={() => p.onSelect(o.id)} aria-current={p.selected === o.id} title={when(o.y)}
              aria-label={t('Stop {n}, {px} pixels down. Arrow keys move it.', { n: i + 1, px: Math.round(o.y) })}
              onKeyDown={(e) => {
                const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
                if (d) { e.preventDefault(); p.onNudge(o.id, d * (e.shiftKey ? 50 : 5)) }
              }}
              className="flex h-full min-w-0 flex-1 items-center gap-1.5 rounded-md pl-1 text-left text-xs tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="grid size-4 shrink-0 place-items-center rounded bg-stop text-[10px] font-medium text-stop-foreground">{i + 1}</span>
              <span className="truncate">{px(o.y)}</span>
            </button>
            <Button type="button" variant="ghost" size="icon-xs" className="size-5" aria-label={t('Remove stop {n}', { n: i + 1 })} onClick={() => p.onRemove(o.id)}><X /></Button>
          </li>
        ))}
      </ol>
      <div className="flex gap-1.5">
        <Button type="button" variant="outline" size="sm" className="min-w-0 flex-1" onClick={p.onAdd} disabled={!timeline || p.list.length >= MAX_OWN_STOPS}><Plus /> {t('New frame stop')}</Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={t('Start from the section tops')} title={t('Start from the section tops')} onClick={p.onFromSections} disabled={!timeline}><ListRestart /></Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label={t('Remove all')} title={t('Remove all')} onClick={p.onClear} disabled={!p.list.length}><Trash2 /></Button>
      </div>
    </div>
  )
}

function FormatTab({ s, set, many }: Part & { many?: Many }) {
  const made = videoSize(s.videoWidth, s.videoHeight)
  const changed = made.width !== s.videoWidth || made.height !== s.videoHeight
  const fit = many?.prefs.fit
  const value = fit ? 'fit' : s.format
  if (s.output !== 'video') {
    return (
      <>
        {many ? <ScreensField value={many.prefs.screens} onChange={(screens) => many.set({ screens })} /> : <ScreenField s={s} set={set} />}
        <Help>{t('Decides which layout of the site you get. The sizes are on the left.')}</Help>
      </>
    )
  }
  return (
    <>
      {many ? <ScreensField value={many.prefs.screens} onChange={(screens) => many.set({ screens })} /> : <ScreenField s={s} set={set} />}
      <div className="space-y-2">
        <Choice
          label={t('Format')} value={value} onChange={(v) => { many?.set({ fit: v === 'fit' }); if (v !== 'fit') set({ format: v }) }}
          help={fit ? t('Tall for phones, portrait for tablets, wide for computers.') : undefined}
          options={[
            ...(many ? [{ value: 'fit' as const, label: t('Fit each screen') }] : []),
            ...(Object.keys(FORMATS) as FormatId[]).map((id) => ({ value: id as Settings['format'], label: FORMATS[id].label })),
            { value: 'custom' as const, label: t('Custom size') },
          ]}
        />
        {value === 'custom' && (
          <>
            <div className="flex items-center gap-2">
              <NumberField label={t('Width')} value={s.videoWidth} limits={LIMITS.videoWidth} onChange={(videoWidth) => set({ videoWidth })} />
              <NumberField label={t('Height')} value={s.videoHeight} limits={LIMITS.videoHeight} onChange={(videoHeight) => set({ videoHeight })} />
            </div>
            {changed && <Help>{t('Will be made as {size}', { size: `${made.width}×${made.height}` })}</Help>}
          </>
        )}
      </div>
      <div className="grid grid-cols-[1fr_auto] items-center gap-3">
        <Heading>{t('Frame rate')}</Heading>
        <Choice
          bare label={t('Frame rate')} value={String(s.fps) as '60' | '30'} onChange={(v) => set({ fps: v === '60' ? 60 : 30 })}
          options={[{ value: '60', label: '60 fps' }, { value: '30', label: '30 fps' }]}
        />
      </div>
    </>
  )
}

/** A short list of numbers, folded up. */
const Pick = <T extends number>({ label, value, options, unit, onChange }: { label: string; value: T; options: T[]; unit: string; onChange: (v: T) => void }) => (
  <select
    aria-label={label} title={label} value={value} onChange={(e) => onChange(+e.target.value as T)}
    className="h-6 rounded-md border bg-transparent px-0.5 text-xs tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
  >
    {options.map((o) => <option key={o} value={o}>{o} {unit}</option>)}
  </select>
)

const ExtrasTab = ({ s, set, off }: Part & { off: boolean }) => (
  <>
    <SwitchField label={t('A short clip of each section')} on={s.clips} onChange={(clips) => set({ clips })} disabled={off} />
    <Choice
      label={t('A picture of each section')} value={s.pictures} onChange={(pictures) => set({ pictures })} columns={3} disabled={off}
      options={[{ value: 'none', label: t('Off') }, { value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]}
    />
    <div className="space-y-1.5">
      <div className="flex h-5 items-center justify-between gap-2">
        <Heading>{t('Also save as GIF')}</Heading>
        {s.gif !== 'none' && (
          <span className="flex gap-1">
            <Pick label={t('GIF width')} value={s.gifWidth} options={[480, 720, 1080]} unit="px" onChange={(gifWidth) => set({ gifWidth })} />
            <Pick label={t('GIF frame rate')} value={s.gifFps} options={[10, 15, 25]} unit="fps" onChange={(gifFps) => set({ gifFps })} />
          </span>
        )}
      </div>
      <Choice
        bare label={t('Also save as GIF')} value={s.gif} onChange={(gif) => set({ gif })} columns={4}
        options={[{ value: 'none', label: t('Off') }, { value: 'clips', label: t('Sections') }, { value: 'whole', label: t('Whole') }, { value: 'both', label: t('Both') }]}
      />
    </div>
    <Help>
      {s.gif === 'whole' || s.gif === 'both' ? t('A GIF of a whole page gets big, often 5 to 50 MB. Sections are smaller.')
        : off ? t('These need pauses. Turn them on under Pauses.')
          : t('Saved in one folder with the video. They come out of the same recording, so they take hardly any extra time.')}
    </Help>
  </>
)

function ScreenField({ s, set }: Part) {
  const [own, setOwn] = useState(!KNOWN.some((k) => SCREENS[k] === s.screen))
  const known = KNOWN.find((k) => SCREENS[k] === s.screen)
  // A video taken from the queue, or a reset, can bring any width.
  const screen = known && !own ? known : 'custom'
  const wide = s.format === '1080p' || s.format === '4k'
  const pick = (v: Known | 'custom') => {
    setOwn(v === 'custom')
    // A phone layout in a wide video would only show a sliver of the page.
    if (v !== 'custom') set({ screen: SCREENS[v], ...(v === 'phone' && wide && s.frame !== 'phone' ? { format: '9x16' as const } : {}) })
  }
  return (
    <div className="space-y-2">
      <Choice
        label={t('Screen')} value={screen} onChange={pick}
        options={[...KNOWN.map((k) => ({ value: k, label: t(NAMES[k]) })), { value: 'custom' as const, label: t('Custom width') }]}
      />
      {screen === 'custom'
        ? <NumberField label={t('Screen width (px)')} value={s.screen} limits={LIMITS.screen} onChange={(v) => set({ screen: v })} />
        : <Help>{t('The site as it looks {n} px wide.', { n: s.screen })}</Help>}
    </div>
  )
}

function ScreensField({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const [text, setText] = useState('')
  const presets = Object.values(SCREENS) as number[]
  const own = value.filter((w) => !presets.includes(w))
  const sorted = (l: number[]) => [...new Set(l)].sort((a, b) => a - b)
  const add = () => {
    const more = (text.match(/\d+/g) ?? []).map((n) => Math.min(LIMITS.screen.max, Math.max(LIMITS.screen.min, +n)))
    if (more.length) onChange(sorted([...value, ...more]))
    setText('')
  }
  return (
    <div className="space-y-1.5">
      <Heading value={value.length ? t('{n} chosen', { n: value.length }) : undefined}>{t('Screens')}</Heading>
      <ToggleGroup
        type="multiple" variant="outline" size="sm" spacing={1.5} aria-label={t('Screens')} className="grid w-full grid-cols-3" value={value.filter((w) => presets.includes(w)).map(String)}
        onValueChange={(v) => onChange(sorted([...v.map(Number), ...own]))}
      >
        {KNOWN.map((k) => <ToggleGroupItem key={k} value={String(SCREENS[k])} title={`${SCREENS[k]} px`} className={cn('w-full px-1', picked)}>{t(NAMES[k])}</ToggleGroupItem>)}
      </ToggleGroup>
      <div className="flex gap-1.5">
        <Input
          aria-label={t('Other widths')} placeholder={t('Other widths: 360 1024')} value={text} onChange={(e) => setText(e.target.value)} inputMode="numeric"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} onBlur={add} className="h-7 text-xs tabular-nums md:text-xs"
        />
        <Button type="button" variant="outline" size="icon-sm" aria-label={t('Add this width')} onClick={add}><Plus /></Button>
      </div>
      {!!own.length && (
        <ul className="flex flex-wrap gap-1">
          {own.map((w) => (
            <li key={w} className="flex h-5 items-center rounded border border-stop bg-stop/12 pl-1.5 text-xs tabular-nums">
              {w} px <Button type="button" variant="ghost" size="icon-xs" className="size-4.5" aria-label={t('Remove {n} px', { n: w })} onClick={() => onChange(value.filter((x) => x !== w))}><X /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

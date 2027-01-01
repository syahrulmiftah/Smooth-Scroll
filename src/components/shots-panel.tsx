import { useState, type FormEvent } from 'react'
import { Camera, Clapperboard, Plus, X } from 'lucide-react'
import { LIMITS, sameSize, SHOT_SIZES, shotSize, type Settings, type ShotSize } from '../../shared/timeline'
import { Choice, Heading, Help, NumberField, picked, SwitchField } from './field'
import { MotionPanel } from './motion-panel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { t } from '@/lib/i18n'
import { MOST_SIZES, useOwnSizes } from '@/lib/storage'
import { cn } from '@/lib/utils'

type Part = { s: Settings; set: (p: Partial<Settings>) => void }
const key = (x: ShotSize) => `${x.width}x${x.height}`
/** "16:9", or the name or the pixels of an own size. */
export const sizeLabel = (x: ShotSize) => x.name || SHOT_SIZES.find((k) => sameSize(k, x))?.label || `${x.width}×${x.height}`

/** The left side: a video and how it moves, or pictures and how big they are. */
export function MakePanel({ s, set }: Part) {
  const video = s.output === 'video'
  return (
    <section aria-label={video ? t('Motion') : t('Screenshots')} className="panel space-y-3 rounded-xl border bg-card p-3">
      <Tabs value={video ? 'video' : 'shots'} onValueChange={(v) => set({ output: v === 'video' ? 'video' : 'hero' })}>
        <TabsList className="w-full" aria-label={t('What to make')}>
          <TabsTrigger value="video"><Clapperboard /> {t('Video')}</TabsTrigger>
          <TabsTrigger value="shots"><Camera /> {t('Screenshots')}</TabsTrigger>
        </TabsList>
      </Tabs>
      {video ? <MotionPanel s={s} set={set} /> : <ShotsPanel s={s} set={set} />}
    </section>
  )
}

function ShotsPanel({ s, set }: Part) {
  const [saved, setOwn] = useOwnSizes()
  // A setup can bring sizes that were never added here.
  const own = [...saved, ...s.shotSizes.filter((x) => !SHOT_SIZES.some((y) => sameSize(x, y)) && !saved.some((y) => sameSize(x, y)))].slice(-MOST_SIZES)
  const [width, setWidth] = useState(1600)
  const [height, setHeight] = useState(900)
  const [name, setName] = useState('')
  const has = (x: ShotSize) => s.shotSizes.some((y) => sameSize(x, y))
  // Always in the same order, whichever was chosen first.
  const choose = (list: ShotSize[], mine = own) => set({ shotSizes: [...SHOT_SIZES, ...mine].filter((x) => list.some((y) => sameSize(x, y))).map(({ width, height, name }) => ({ width, height, ...(name && { name }) })) })
  const add = (e: FormEvent) => {
    e.preventDefault()
    const size = { ...shotSize(width, height), ...(name.trim() && { name: name.trim() }) }
    if (SHOT_SIZES.some((x) => sameSize(x, size))) choose([...s.shotSizes, size])
    else {
      const mine = [...own.filter((x) => !sameSize(x, size)), size].slice(-MOST_SIZES)
      setOwn(mine)
      choose([...s.shotSizes, size], mine)
    }
    setName('')
  }
  return (
    <div className="space-y-4">
      <Choice
        label={t('Pictures of')} value={s.output === 'sections' ? 'sections' : 'hero'} onChange={(output) => set({ output })}
        options={[{ value: 'hero', label: t('Hero only') }, { value: 'sections', label: t('Every section') }]}
        help={s.output === 'sections' ? t('The top, every section and the end of each page.') : t('What the page opens on, once its loading animation is over.')}
      />
      <div className="space-y-1.5">
        <Heading value={s.shotSizes.length ? t('{n} chosen', { n: s.shotSizes.length }) : undefined}>{t('Sizes')}</Heading>
        <ToggleGroup
          type="multiple" variant="outline" size="sm" spacing={1.5} aria-label={t('Sizes')} className="grid w-full grid-cols-3"
          value={s.shotSizes.map(key)} onValueChange={(v) => choose([...SHOT_SIZES, ...own].filter((x) => v.includes(key(x))))}
        >
          {SHOT_SIZES.map((x) => <ToggleGroupItem key={key(x)} value={key(x)} title={`${x.width} × ${x.height} px`} className={cn('w-full px-1', !x.label && 'text-xs', picked)}>{sizeLabel(x)}</ToggleGroupItem>)}
        </ToggleGroup>
        {!!own.length && (
          <ul className="grid grid-cols-2 gap-1" aria-label={t('Own sizes')}>
            {own.map((x) => (
              <li key={key(x)} className={cn('flex h-6 min-w-0 items-center rounded-md border text-xs tabular-nums', has(x) && 'border-stop bg-stop/12')}>
                <button
                  type="button" aria-pressed={has(x)} title={`${x.width} × ${x.height} px`} onClick={() => choose(has(x) ? s.shotSizes.filter((y) => !sameSize(x, y)) : [...s.shotSizes, x])}
                  className="h-full min-w-0 flex-1 truncate rounded-md pl-1.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {sizeLabel(x)}
                </button>
                <Button
                  type="button" variant="ghost" size="icon-xs" className="size-5 shrink-0" aria-label={t('Remove {name}', { name: sizeLabel(x) })}
                  onClick={() => { const mine = own.filter((y) => y !== x); setOwn(mine); choose(s.shotSizes.filter((y) => !sameSize(x, y)), mine) }}
                ><X /></Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <NumberField label={t('Width')} value={width} limits={LIMITS.shotSide} onChange={setWidth} />
            <NumberField label={t('Height')} value={height} limits={LIMITS.shotSide} onChange={setHeight} />
          </div>
          <div className="flex gap-1.5">
            <Input aria-label={t('Name for this size')} placeholder={t('Name (optional)')} value={name} maxLength={30} onChange={(e) => setName(e.target.value)} className="h-7 text-xs md:text-xs" />
            <Button type="submit" variant="outline" size="sm"><Plus /> {t('Add size')}</Button>
          </div>
        </form>
      </div>
      <Choice
        label={t('File type')} value={s.shotFormat} onChange={(shotFormat) => set({ shotFormat })}
        options={[{ value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }]}
      />
      <SwitchField label={t('Double sharpness')} on={s.shotSharp} onChange={(shotSharp) => set({ shotSharp })} help={s.shotSharp ? t('Twice as many pixels both ways.') : undefined} />
    </div>
  )
}

/** Shown where a video has its playhead: which size, and which place on the page. */
export function ShotsBar({ sizes, size, onSize, places, place, onPlace }: {
  sizes: ShotSize[]
  size: number
  onSize: (i: number) => void
  places: { label: string; y: number }[] | null
  place: number
  onPlace: (i: number) => void
}) {
  const chip = 'grid h-7 min-w-7 place-items-center rounded-md border px-1.5 text-xs tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50'
  const on = 'border-stop bg-stop/12'
  return (
    <div className="h-32 space-y-3">
      <div className="flex items-start gap-3">
        <span className="w-16 shrink-0 text-sm leading-7 font-medium">{t('Size')}</span>
        <div className="flex max-h-16 flex-wrap gap-1 overflow-hidden" role="group" aria-label={t('Size')}>
          {sizes.map((x, i) => <button key={key(x)} type="button" aria-pressed={i === size} className={cn(chip, 'max-w-28 truncate', i === size && on)} title={`${x.width} × ${x.height} px`} onClick={() => onSize(i)}>{sizeLabel(x)}</button>)}
          {!sizes.length && <Help className="leading-7">{t('Choose at least one size for the pictures.')}</Help>}
        </div>
      </div>
      <div className="flex items-start gap-3">
        <span className="w-16 shrink-0 text-sm leading-7 font-medium">{t('Picture')}</span>
        {places ? (
          <div className="min-w-0 space-y-1">
            <div className="flex max-h-15 flex-wrap gap-1 overflow-hidden" role="group" aria-label={t('Picture')}>
              {places.map((p, i) => <button key={p.y} type="button" aria-pressed={i === place} className={cn(chip, i === place && on)} title={p.label} onClick={() => onPlace(i)}>{i + 1}</button>)}
            </div>
            <p className="truncate text-xs text-muted-foreground">{places[place]?.label}</p>
          </div>
        ) : <span className="text-sm leading-7 text-muted-foreground">–</span>}
      </div>
    </div>
  )
}

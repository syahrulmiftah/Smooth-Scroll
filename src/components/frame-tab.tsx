import { useRef, useState } from 'react'
import { ImagePlus, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import type { FrameKind } from '../../shared/frame'
import { LIMITS, type Settings } from '../../shared/timeline'
import { Choice, SliderField } from './field'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/client'
import { t, type Msg } from '@/lib/i18n'
import { cn } from '@/lib/utils'

const NAMES: Record<FrameKind, Msg> = { none: 'No frame', plain: 'Rounded', browser: 'Browser', phone: 'Phone' }
const PLAIN = ['#ffffff', '#e4e4e7', '#18181b', '#1e293b', '#6366f1', '#0f766e', '#f59e0b', '#fb7185']
const GRADIENTS = [['#6366f1', '#ec4899'], ['#fde68a', '#fb7185'], ['#a5f3fc', '#818cf8'], ['#0f172a', '#475569'], ['#d9f99d', '#22d3ee'], ['#fecaca', '#fef3c7'], ['#f4f4f5', '#d4d4d8'], ['#14532d', '#a3e635']] as const

/** A window, a phone or rounded corners around the page, and what is behind it. */
export function FrameTab({ s, set, wide }: { s: Settings; set: (p: Partial<Settings>) => void; /** Whether the page is laid out wider than a phone. */ wide: boolean }) {
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const upload = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try { set({ background: 'picture', backgroundPicture: (await api.background(f)).name }) } catch (e) { toast.error((e as Error).message) } finally { setBusy(false) }
  }
  const swatch = 'h-6 w-full rounded-md border outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
  const mixing = s.background === 'gradient'
  return (
    <>
      <Choice
        bare label={t('Frame')} value={s.frame} onChange={(frame) => set({ frame, ...(frame === 'phone' && s.screen > 500 ? { screen: 390 } : {}) })}
        options={(Object.keys(NAMES) as FrameKind[]).map((value) => ({ value, label: t(NAMES[value]) }))}
        help={s.frame === 'none' ? t('Shows the page inside a window or a phone, on a background. The size of the result stays the same.') : s.frame === 'phone' && wide ? t('A phone looks best with the Phone screen.') : undefined}
      />
      {s.frame !== 'none' && (
        <>
          <div className="space-y-1.5">
            <Choice
              label={t('Background')} value={s.background} columns={3} onChange={(background) => (background === 'picture' && !s.backgroundPicture ? file.current!.click() : set({ background }))}
              options={[{ value: 'gradient', label: t('Gradient') }, { value: 'colour', label: t('Colour') }, { value: 'picture', label: t('Picture') }]}
            />
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" aria-label={t('Background picture')} className="hidden" onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
            {s.background === 'picture' ? (
              <Button type="button" variant="outline" size="sm" className="w-full" disabled={busy} onClick={() => file.current!.click()}>{busy ? <Loader2 className="animate-spin" /> : <ImagePlus />} {t('Choose another picture')}</Button>
            ) : (
              <div className="grid grid-cols-10 gap-1">
                {mixing ? GRADIENTS.map(([a, b]) => (
                  <button key={a + b} type="button" aria-label={`${a}, ${b}`} aria-pressed={s.colour === a && s.colour2 === b} className={cn(swatch, s.colour === a && s.colour2 === b && 'ring-2 ring-stop')} style={{ background: `linear-gradient(135deg, ${a}, ${b})` }} onClick={() => set({ colour: a, colour2: b })} />
                )) : PLAIN.map((a) => (
                  <button key={a} type="button" aria-label={a} aria-pressed={s.colour === a} className={cn(swatch, s.colour === a && 'ring-2 ring-stop')} style={{ background: a }} onClick={() => set({ colour: a })} />
                ))}
                <input type="color" aria-label={mixing ? t('First colour') : t('Own colour')} title={mixing ? t('First colour') : t('Own colour')} value={s.colour} onChange={(e) => set({ colour: e.target.value })} className={cn(swatch, 'cursor-pointer bg-transparent p-0.5', !mixing && 'col-span-2')} />
                {mixing && <input type="color" aria-label={t('Second colour')} title={t('Second colour')} value={s.colour2} onChange={(e) => set({ colour2: e.target.value })} className={cn(swatch, 'cursor-pointer bg-transparent p-0.5')} />}
              </div>
            )}
          </div>
          <SliderField label={t('Space around it')} value={s.frameSpace} shown={`${s.frameSpace}%`} limits={LIMITS.frameSpace} onChange={(frameSpace) => set({ frameSpace })} />
          {s.frame !== 'phone' && <SliderField label={t('Rounded corners')} value={s.frameRound} shown={s.frameRound ? String(s.frameRound) : t('Off')} limits={LIMITS.frameRound} onChange={(frameRound) => set({ frameRound })} />}
          <SliderField label={t('Shadow')} value={s.frameShadow} shown={s.frameShadow ? `${s.frameShadow}%` : t('Off')} limits={LIMITS.frameShadow} onChange={(frameShadow) => set({ frameShadow })} />
        </>
      )}
    </>
  )
}

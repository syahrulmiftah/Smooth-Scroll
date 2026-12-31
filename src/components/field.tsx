import { useEffect, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'

export function Heading({ children, value }: { children: ReactNode; value?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <Label asChild><span className="leading-5 whitespace-nowrap">{children}</span></Label>
      {value !== undefined && <span className="text-sm leading-5 whitespace-nowrap text-muted-foreground tabular-nums">{value}</span>}
    </div>
  )
}

export const Help = ({ children, className }: { children: ReactNode; className?: string }) => <p className={cn('text-xs text-pretty text-muted-foreground', className)}>{children}</p>

export function SliderField(p: {
  label: string
  value: number
  shown: string
  limits: { min: number; max: number; step: number }
  onChange: (v: number) => void
  disabled?: boolean
  help?: string
}) {
  // Steps like 0.1 add up to 0.30000000000000004 without this.
  const tidy = (v: number) => Math.round(v * 100) / 100
  return (
    <div className="space-y-2">
      <Heading value={p.shown}>{p.label}</Heading>
      <Slider
        aria-label={p.label} value={[p.value]} {...p.limits} disabled={p.disabled}
        onValueChange={([v]) => p.onChange(tidy(v))}
      />
      {p.help && <Help>{p.help}</Help>}
    </div>
  )
}

export const picked = 'data-[state=on]:border-stop data-[state=on]:bg-stop/12 data-[state=on]:text-foreground'

export function Choice<T extends string>(p: {
  label: string
  value: T
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
  help?: string
  columns?: 2 | 3
  disabled?: boolean
  /** The label is already there, above or beside it. */
  bare?: boolean
}) {
  return (
    <div className="space-y-1.5">
      {!p.bare && <Heading>{p.label}</Heading>}
      <ToggleGroup
        type="single" variant="outline" size="sm" spacing={1.5} aria-label={p.label} value={p.value} disabled={p.disabled}
        onValueChange={(v) => v && p.onChange(v as T)} className={cn('grid w-full', p.columns === 3 ? 'grid-cols-3' : 'grid-cols-2')}
      >
        {p.options.map((o) => <ToggleGroupItem key={o.value} value={o.value} className={cn('w-full', picked)}>{o.icon}{o.label}</ToggleGroupItem>)}
      </ToggleGroup>
      {p.help && <Help>{p.help}</Help>}
    </div>
  )
}

export const SwitchField = (p: { label: string; on: boolean; onChange: (on: boolean) => void; help?: string; disabled?: boolean }) => (
  <div className="space-y-1">
    <label className="flex items-center justify-between gap-3 text-sm leading-5 font-medium">
      {p.label} <Switch checked={p.on} onCheckedChange={p.onChange} aria-label={p.label} disabled={p.disabled} />
    </label>
    {p.help && <Help>{p.help}</Help>}
  </div>
)

/** A number that only counts once it is finished: on Enter, or when you leave the box. */
export function NumberField(p: { label: string; value: number; limits: { min: number; max: number }; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(p.value))
  useEffect(() => setText(String(p.value)), [p.value])
  const done = () => {
    const n = Math.round(Number(text))
    const v = text.trim() && Number.isFinite(n) ? Math.min(p.limits.max, Math.max(p.limits.min, n)) : p.value
    setText(String(v))
    if (v !== p.value) p.onChange(v)
  }
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
      {p.label}
      <Input
        inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={done}
        onKeyDown={(e) => e.key === 'Enter' && done()} className="h-7 min-w-0 px-2 text-foreground tabular-nums" aria-label={p.label}
      />
    </label>
  )
}

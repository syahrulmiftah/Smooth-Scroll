import { useEffect, useState, type ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Slider } from '@/components/ui/slider'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

export function Heading({ children, value }: { children: ReactNode; value?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <Label asChild><span>{children}</span></Label>
      {value !== undefined && <span className="text-sm text-muted-foreground tabular-nums">{value}</span>}
    </div>
  )
}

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
    <div className="space-y-3">
      <Heading value={p.shown}>{p.label}</Heading>
      <Slider
        aria-label={p.label} value={[p.value]} {...p.limits} disabled={p.disabled}
        onValueChange={([v]) => p.onChange(tidy(v))}
      />
      {p.help && <p className="text-xs text-balance text-muted-foreground">{p.help}</p>}
    </div>
  )
}

export function Choice<T extends string>(p: {
  label: string
  value: T
  options: { value: T; label: string; icon?: ReactNode }[]
  onChange: (v: T) => void
  help?: string
}) {
  return (
    <div className="space-y-2.5">
      <Heading>{p.label}</Heading>
      <ToggleGroup
        type="single" variant="outline" spacing={2} aria-label={p.label} value={p.value}
        onValueChange={(v) => v && p.onChange(v as T)} className="grid w-full grid-cols-2"
      >
        {p.options.map((o) => (
          <ToggleGroupItem
            key={o.value} value={o.value}
            className="w-full data-[state=on]:border-stop data-[state=on]:bg-stop/12 data-[state=on]:text-foreground"
          >
            {o.icon}{o.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {p.help && <p className="text-xs text-balance text-muted-foreground">{p.help}</p>}
    </div>
  )
}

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
    <label className="block min-w-0 flex-1 space-y-1">
      <span className="text-xs text-muted-foreground">{p.label}</span>
      <Input
        inputMode="numeric" value={text} onChange={(e) => setText(e.target.value.replace(/\D/g, ''))} onBlur={done}
        onKeyDown={(e) => e.key === 'Enter' && done()} className="tabular-nums" aria-label={p.label}
      />
    </label>
  )
}

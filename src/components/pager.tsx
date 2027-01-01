import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { t } from '@/lib/i18n'

/** A list that never scrolls: as many rows as fit, and pages for the rest. `row` is the height of one, in rem. */
export function usePager<T extends HTMLElement>(count: number, row: number, /** Stays in sight. */ follow = -1) {
  const box = useRef<T>(null)
  const [fits, setFits] = useState(1)
  useEffect(() => {
    const el = box.current!
    const measure = () => setFits(Math.max(1, Math.floor(el.clientHeight / (row * parseFloat(getComputedStyle(document.documentElement).fontSize)))))
    const o = new ResizeObserver(measure)
    o.observe(el)
    return () => o.disconnect()
  }, [row])
  const pages = Math.max(1, Math.ceil(count / fits))
  const [wanted, setPage] = useState(0)
  const page = Math.min(wanted, pages - 1)
  useEffect(() => { if (follow >= 0) setPage(Math.floor(follow / fits)) }, [follow, fits])
  return { box, page, pages, setPage, from: page * fits, to: Math.min(count, (page + 1) * fits), count }
}

export function PagerNav({ page, pages, setPage, from, to, count }: Omit<ReturnType<typeof usePager>, 'box'>) {
  if (pages < 2) return null
  return (
    <nav aria-label={t('Pages')} className="flex items-center justify-center gap-2 text-sm text-muted-foreground tabular-nums">
      <Button type="button" variant="outline" size="icon-sm" aria-label={t('Previous page')} disabled={!page} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
      {t('{a} to {b} of {c}', { a: from + 1, b: to, c: count })}
      <Button type="button" variant="outline" size="icon-sm" aria-label={t('Next page')} disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
    </nav>
  )
}

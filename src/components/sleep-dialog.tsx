import { useEffect, useState } from 'react'
import { Moon } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { desktop } from '@/lib/desktop'
import { t } from '@/lib/i18n'

/** A minute to say no, before the computer goes to sleep. */
export function SleepDialog({ onClose }: { onClose: () => void }) {
  const [until] = useState(() => Date.now() + 60_000)
  const [left, setLeft] = useState(60)
  const sleep = async () => {
    onClose()
    if (!await desktop!.sleep()) toast.error(t('Windows couldn’t put this computer to sleep.'))
  }
  useEffect(() => {
    // Counted by the clock, so a busy moment doesn't make it longer.
    const timer = setInterval(() => setLeft(Math.max(0, Math.ceil((until - Date.now()) / 1000))), 250)
    return () => clearInterval(timer)
  }, [until])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!left) void sleep() }, [left])
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{t('The queue is finished')}</DialogTitle>
          <DialogDescription>{t('This computer goes to sleep soon. Everything that is open stays open.')}</DialogDescription>
        </DialogHeader>
        <p className="text-center text-5xl font-semibold tracking-tight tabular-nums" role="timer">{left}</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => void sleep()}><Moon /> {t('Sleep now')}</Button>
          <Button autoFocus onClick={onClose}>{t('Stay awake')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

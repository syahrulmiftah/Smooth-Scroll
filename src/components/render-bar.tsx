import { ArrowLeft, Download, ImageDown, Loader2 } from 'lucide-react'
import type { Render } from '@/lib/client'
import { api } from '@/lib/client'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { about, size } from '@/lib/utils-format'

const SAYS: Record<Render['status'], string> = {
  waiting: 'Waiting in line…', opening: 'Opening the page…', recording: 'Recording frame by frame…',
  finishing: 'Finishing the video…', done: 'Your video is ready.', cancelled: '', error: '',
}

export function RenderBar(p: {
  job: Render | null
  ready: boolean
  shot: { busy: boolean; label: string }
  onRender: () => void
  onCancel: () => void
  onBack: () => void
  onShot: () => void
}) {
  const { job } = p
  if (job?.status === 'done') {
    return (
      <div className="flex flex-wrap items-center gap-2" role="status">
        <p className="mr-auto text-sm">{SAYS.done} <span className="text-muted-foreground">{job.bytes ? size(job.bytes) : ''}</span></p>
        <Button asChild size="lg"><a href={api.video(job.id)} download><Download /> Download again</a></Button>
        <Button variant="outline" size="lg" onClick={p.onBack}><ArrowLeft /> Back to options</Button>
      </div>
    )
  }
  if (job) {
    const pct = Math.round(job.progress * 100)
    return (
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex justify-between gap-3 text-sm">
            <span role="status">{SAYS[job.status]}</span>
            <span className="text-muted-foreground tabular-nums">{job.status === 'recording' && `${pct}%${job.secondsLeft ? ` · ${about(job.secondsLeft)} left` : ''}`}</span>
          </div>
          <Progress value={pct} aria-label="Making the video" />
        </div>
        <Button variant="outline" size="lg" onClick={p.onCancel}>Cancel</Button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="lg" onClick={p.onRender} disabled={!p.ready}><Download /> Download video <span className="font-normal opacity-60">MP4</span></Button>
      <Button size="lg" variant="outline" onClick={p.onShot} disabled={!p.ready || p.shot.busy}>
        {p.shot.busy ? <Loader2 className="animate-spin" /> : <ImageDown />} Full-page screenshot <span className="font-normal opacity-60">PNG</span>
      </Button>
      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{p.shot.label}</span>
    </div>
  )
}

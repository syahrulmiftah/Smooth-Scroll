import { ArrowLeft, CircleCheck, Download, Film, FolderOpen, ImageDown, Loader2, Play } from 'lucide-react'
import type { Render } from '@/lib/client'
import { api } from '@/lib/client'
import { desktop, type Saved } from '@/lib/desktop'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { size } from '@/lib/utils-format'
import { Making } from './loading'

export function RenderBar(p: {
  job: Render | null
  /** Where the desktop app put the last video. */
  saved: Saved | null
  fps: number
  ready: boolean
  shot: { busy: boolean; label: string }
  onRender: () => void
  onCancel: () => void
  onBack: () => void
  onShot: () => void
}) {
  const { job, saved } = p
  if (job?.status === 'done') {
    return (
      <div className="flex animate-in flex-wrap items-center gap-2 fade-in" role="status">
        <div className={cn('mr-auto flex min-w-0 items-center gap-2 text-sm', desktop && 'w-full')}>
          <CircleCheck className="size-8 shrink-0 animate-in text-stop zoom-in-50" aria-hidden />
          <div className="min-w-0">
          <p className="font-medium">Your video is ready. <span className="font-normal text-muted-foreground">{job.bytes ? size(job.bytes) : ''}</span></p>
          {desktop && saved && <p className="text-xs break-all text-muted-foreground">Saved as {saved.name} in {saved.folder}</p>}
          </div>
        </div>
        {desktop ? (
          <>
            <Button size="lg" disabled={!saved} onClick={() => saved && desktop!.open(saved.name)}><Play /> Open video</Button>
            <Button size="lg" variant="outline" disabled={!saved} onClick={() => saved && desktop!.show(saved.name)}><FolderOpen /> Show in folder</Button>
          </>
        ) : (
          <Button asChild size="lg"><a href={api.video(job.id)} download><Download /> Download again</a></Button>
        )}
        <Button variant="outline" size="lg" onClick={p.onBack}><ArrowLeft /> Back to options</Button>
      </div>
    )
  }
  if (job) {
    return (
      <div className="flex items-start gap-5">
        <Making key={job.id} job={job} fps={p.fps} />
        <Button variant="outline" size="lg" onClick={p.onCancel}>Cancel</Button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="lg" onClick={p.onRender} disabled={!p.ready}>{desktop ? <><Film /> Make video</> : <><Download /> Download video</>} <span className="font-normal opacity-60">MP4</span></Button>
      <Button size="lg" variant="outline" onClick={p.onShot} disabled={!p.ready || p.shot.busy}>
        {p.shot.busy ? <Loader2 className="animate-spin" /> : <ImageDown />} Full-page screenshot <span className="font-normal opacity-60">PNG</span>
      </Button>
      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{p.shot.label}</span>
    </div>
  )
}

import { useSyncExternalStore } from 'react'

/** Playback clock. Kept outside React state so only what shows time re-renders. */
class Player {
  time = 0
  playing = false
  duration = 0
  private subs = new Set<() => void>()
  private raf = 0
  private last = 0

  subscribe = (f: () => void) => {
    this.subs.add(f)
    return () => void this.subs.delete(f)
  }
  private emit() {
    this.subs.forEach((f) => f())
  }
  private loop = (now: number) => {
    if (!this.playing) return
    this.time += Math.min(0.1, (now - this.last) / 1000)
    this.last = now
    if (this.time >= this.duration) this.time = 0
    this.emit()
    this.raf = requestAnimationFrame(this.loop)
  }
  setDuration(d: number) {
    this.duration = d
    if (this.time > d) this.time = d
    this.emit()
  }
  play() {
    if (this.playing || !this.duration) return
    if (this.time >= this.duration - 0.05) this.time = 0
    this.playing = true
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
    this.emit()
  }
  pause() {
    this.playing = false
    cancelAnimationFrame(this.raf)
    this.emit()
  }
  toggle() {
    if (this.playing) this.pause()
    else this.play()
  }
  /** Jump to a moment and stay there. */
  seek(t: number) {
    this.pause()
    this.time = Math.min(this.duration, Math.max(0, t))
    this.emit()
  }
}

export const player = new Player()
export const useTime = () => useSyncExternalStore(player.subscribe, () => player.time)
export const usePlaying = () => useSyncExternalStore(player.subscribe, () => player.playing)

// Puts the page's own clock under our control. Until freeze() it runs normally;
// after that, time only moves when tick() is called, once per video frame.
// Also runs inside the page's background workers.
;(() => {
  if (self.__clk) return
  const worker = typeof document === 'undefined'
  const RealDate = Date
  const realNow = performance.now.bind(performance)
  const realTimeout = self.setTimeout.bind(self)
  const realRaf = worker ? null : self.requestAnimationFrame.bind(self)
  const epoch = performance.timeOrigin
  const timers = new Map()
  let frozen = null
  let nextId = 1e6
  let wake = 0

  const now = () => (frozen === null ? realNow() : frozen)
  performance.now = now
  class PageDate extends RealDate {
    constructor(...a) {
      if (a.length) super(...a)
      else super(epoch + now())
    }
    static now() {
      return Math.round(epoch + now())
    }
  }
  self.Date = PageDate

  const runUntil = (limit) => {
    for (let n = 0; n < 5000; n++) {
      let due = null
      let id = 0
      for (const [i, t] of timers) if (t.at <= limit && (!due || t.at < due.at)) (due = t), (id = i)
      if (!due) return
      if (frozen !== null) frozen = Math.max(frozen, due.at)
      if (due.repeat) due.at += due.delay
      else timers.delete(id)
      try {
        if (typeof due.fn === 'function') due.fn.apply(self, due.args)
        else (0, eval)(String(due.fn))
      } catch (e) {
        realTimeout(() => { throw e })
      }
    }
  }
  const schedule = () => {
    if (frozen !== null || !timers.size) return
    let at = Infinity
    for (const t of timers.values()) at = Math.min(at, t.at)
    if (wake) clearReal(wake)
    wake = realTimeout(() => {
      wake = 0
      if (frozen === null) runUntil(realNow())
      schedule()
    }, Math.max(0, at - realNow()))
  }
  const clearReal = self.clearTimeout.bind(self)
  const add = (fn, delay, repeat, args) => {
    const id = ++nextId
    const d = Math.max(repeat ? 4 : 0, +delay || 0)
    timers.set(id, { fn, at: now() + d, delay: d, repeat, args })
    schedule()
    return id
  }
  self.setTimeout = (fn, d, ...a) => add(fn, d, false, a)
  self.setInterval = (fn, d, ...a) => add(fn, d, true, a)
  self.clearTimeout = self.clearInterval = (id) => { timers.delete(id) }
  // Chrome waits forever for a worker's own animation frames when frames are made
  // by hand, so workers get theirs from this clock instead.
  let queue = new Map()
  const flush = () => {
    const q = queue
    queue = new Map()
    for (const fn of q.values()) {
      try {
        fn(now())
      } catch (e) {
        realTimeout(() => { throw e })
      }
    }
  }
  if (worker) {
    self.requestAnimationFrame = (fn) => {
      const id = ++nextId
      if (!queue.size && frozen === null) realTimeout(() => { if (frozen === null) flush() }, 16)
      queue.set(id, fn)
      return id
    }
    self.cancelAnimationFrame = (id) => { queue.delete(id) }
  } else self.requestAnimationFrame = (fn) => realRaf(() => fn(now()))

  /* Videos follow the same clock: they are parked and moved along by hand. */
  const clips = new Map()
  const realPause = worker ? null : HTMLMediaElement.prototype.pause
  const watch = (v) => {
    if (!clips.has(v) && !v.paused && !v.ended) {
      clips.set(v, { at: v.currentTime, since: frozen })
      realPause.call(v)
    }
  }
  if (!worker) {
    const realPlay = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (frozen === null || !(this instanceof HTMLVideoElement)) return realPlay.call(this)
      if (!clips.has(this)) clips.set(this, { at: this.currentTime, since: frozen })
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {
      clips.delete(this)
      return realPause.call(this)
    }
  }

  self.__clk = {
    now,
    real: (fn, ms) => realTimeout(fn, ms),
    freeze() {
      frozen = realNow()
    },
    tick(dt) {
      const to = frozen + dt
      runUntil(to)
      frozen = to
      if (worker) flush()
    },
    /** Move visible videos to the current moment and wait for the picture. */
    async videos() {
      const jobs = []
      for (const v of document.querySelectorAll('video')) {
        watch(v)
        const c = clips.get(v)
        if (!c || !v.duration || !isFinite(v.duration)) continue
        const r = v.getBoundingClientRect()
        if (r.bottom < -200 || r.top > innerHeight + 200) continue
        let t = c.at + ((frozen - c.since) / 1000) * (v.playbackRate || 1)
        t = v.loop ? t % v.duration : Math.min(t, v.duration - 0.001)
        if (Math.abs(t - v.currentTime) < 0.004) continue
        jobs.push(new Promise((ok) => {
          v.addEventListener('seeked', ok, { once: true })
          realTimeout(ok, 400)
          v.currentTime = t
        }))
      }
      if (jobs.length) await Promise.all(jobs)
      return jobs.length
    },
  }
})()

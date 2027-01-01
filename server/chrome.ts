import { existsSync, readFileSync, readdirSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import puppeteer, { type Browser, type CDPSession, type Page } from 'puppeteer-core'
import { PAGE_WIDTH } from '../shared/timeline'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
/** Downloads and temporary files. The installed app keeps them outside its own folder. */
export const DATA = process.env.SCROLL_DATA || ROOT
const inpage = (f: string) => readFileSync(path.join(ROOT, 'server/inpage', f), 'utf8')

export function chromePath(): string {
  const base = path.join(DATA, '.chrome/chrome-headless-shell')
  const dir = existsSync(base) && readdirSync(base).filter((d) => d.startsWith('win64-')).sort().at(-1)
  if (!dir) throw new Error('Headless Chrome is missing. Run: npm run setup')
  return path.join(base, dir, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe')
}

const COMMON = [
  '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb', '--no-first-run',
  '--autoplay-policy=no-user-gesture-required', '--disable-background-networking',
]
/** Chrome draws a frame only when told to, at the time it is told. */
const STEPPED = [
  '--enable-begin-frame-control', '--run-all-compositor-stages-before-draw', '--disable-threaded-animation',
  '--disable-threaded-scrolling', '--disable-checker-imaging', '--disable-image-animation-resync',
  '--disable-new-content-rendering-timeout',
]

export class PageError extends Error {}
/** Chrome never answered a frame request. It won't take new ones after that. */
export class LostFrame extends PageError {
  message = 'Chrome stopped drawing this page, so it can’t be recorded.'
}

export interface OpenOptions {
  url: string
  viewHeight: number
  /** Page pixels across. */
  viewWidth?: number
  /** Hide cookie banners and chat bubbles. */
  clean?: boolean
  /** Video pixels per page pixel. */
  scale: number
  stepped: boolean
  signal?: AbortSignal
}

export class Tab {
  browser!: Browser
  page!: Page
  cdp!: CDPSession
  private ticks = 0
  private pumping: Promise<void> | null = null
  private pumpOn = false
  private inflight = new Map<string, number>()
  private closed = false
  private loading = false
  private lost = false
  private workers = new Set<CDPSession>()
  private frozen = false

  static async open(o: OpenOptions): Promise<Tab> {
    const tab = new Tab()
    const stop = () => void tab.close()
    o.signal?.throwIfAborted()
    tab.browser = await puppeteer.launch({
      executablePath: chromePath(),
      headless: 'shell',
      defaultViewport: null,
      args: [...COMMON, ...(o.stepped ? STEPPED : []), `--force-device-scale-factor=${o.scale}`],
    })
    o.signal?.addEventListener('abort', stop, { once: true })
    try {
      await tab.start(o)
      return tab
    } catch (e) {
      await tab.close()
      o.signal?.throwIfAborted()
      throw e
    }
  }

  private async start(o: OpenOptions) {
    const root = await this.browser.target().createCDPSession()
    const { targetId } = await root.send('Target.createTarget', {
      url: 'about:blank', width: o.viewWidth ?? PAGE_WIDTH, height: o.viewHeight, enableBeginFrameControl: o.stepped,
    })
    const target = await this.browser.waitForTarget((t) => (t as unknown as { _targetId: string })._targetId === targetId)
    this.page = (await target.page())!
    this.cdp = await this.page.createCDPSession()
    await this.cdp.send('Page.enable')
    await this.cdp.send('Network.enable')
    this.trackRequests()
    if ((o.viewWidth ?? PAGE_WIDTH) <= 500) {
      // Some sites only send their phone version to phones.
      const ua = (await this.browser.userAgent()).replace(/\([^)]*\)/, '(Linux; Android 10; K)').replace(' Safari/', ' Mobile Safari/')
      await this.cdp.send('Emulation.setUserAgentOverride', {
        userAgent: ua, platform: 'Linux armv81',
        userAgentMetadata: { platform: 'Android', platformVersion: '14', architecture: '', model: '', mobile: true },
      })
    }
    if (o.stepped) {
      await this.page.evaluateOnNewDocument(inpage('clock.js'))
      await this.watchWorkers(this.cdp)
    }
    await this.page.evaluateOnNewDocument(inpage('page.js') + (o.clean ? '\n;window.top === window && __ws.clean()' : ''))
    // Lazy pictures load up front, so the page has its final height from the start.
    await this.page.evaluateOnNewDocument(`new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.querySelectorAll) for (const i of [n, ...n.querySelectorAll('img[loading=lazy]')]) if (i.tagName === 'IMG' && i.loading === 'lazy') i.loading = 'eager' }).observe(document, { childList: true, subtree: true })`)
    // Ahead of Chrome's own clock, or it ignores our frame times.
    this.ticks = os.uptime() * 1000 + 1e7
    await this.goto(o.url, o.stepped)
  }

  private async goto(url: string, stepped: boolean) {
    let status = 0
    this.page.on('response', (r) => {
      if (r.request().isNavigationRequest() && r.frame() === this.page.mainFrame()) status = r.status()
    })
    try {
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    } catch (e) {
      const m = String((e as Error).message)
      if (/ERR_NAME_NOT_RESOLVED/.test(m)) throw new PageError('That address doesn’t exist. Check the link for typos.')
      if (/ERR_CONNECTION|ERR_ADDRESS|ERR_TIMED_OUT/.test(m)) throw new PageError('The site didn’t answer. It may be down, or blocking automated browsers.')
      if (/ERR_CERT|ERR_SSL/.test(m)) throw new PageError('The site’s security certificate isn’t valid, so it wasn’t opened.')
      if (/ERR_ABORTED/.test(m)) throw new PageError('That link is a download, not a web page.')
      if (/imeout/.test(m)) throw new PageError('The page took longer than 30 seconds to open.')
      throw new PageError(`The page couldn’t be opened (${m.split('\n')[0].slice(0, 120)}).`)
    }
    await this.page.waitForFunction('document.readyState === "complete"', { timeout: 15000, polling: 200 }).catch(() => {})
    const title = await this.page.title().catch(() => '')
    if (/^(just a moment|attention required|access denied|are you a robot|verify you are human)/i.test(title))
      throw new PageError('This site is behind a bot check, so it can’t be recorded.')
    if (status === 401 || status === 403) throw new PageError(`The site refused to show this page (error ${status}). It may need a login or block automated browsers.`)
    if (status >= 400) throw new PageError(`The site answered with error ${status} for this link.`)
    if (stepped) {
      // Chrome loses frames that are requested while a stylesheet is still on its way.
      const styled = await this.page.waitForFunction('document.readyState === "complete" || [...document.querySelectorAll("link[rel~=stylesheet]")].every((l) => l.sheet || l.disabled)', { timeout: 10000, polling: 200 }).catch(() => null)
      if (!styled) throw new PageError('The page’s styles took too long to load.')
      const { frameTree } = await this.cdp.send('Page.getFrameTree')
      const main = (id: string) => id === frameTree.frame.id
      this.cdp.on('Page.frameRequestedNavigation', (e) => { if (main(e.frameId) && e.disposition === 'currentTab') this.loading = true })
      this.cdp.on('Page.frameStartedLoading', (e) => { if (main(e.frameId)) this.loading = true })
      this.cdp.on('Page.frameStoppedLoading', (e) => { if (main(e.frameId)) this.loading = false })
      this.pump()
    }
    await this.quiet(4000)
    await this.page.evaluate('document.fonts && document.fonts.ready.then(() => 1)').catch(() => {})
    await new Promise((r) => setTimeout(r, 400))
  }

  private trackRequests() {
    const IGNORE = new Set(['WebSocket', 'EventSource', 'Media', 'Ping', 'Preflight', 'CSPViolationReport', 'Other'])
    this.cdp.on('Network.requestWillBeSent', (e) => {
      if (!IGNORE.has(e.type ?? 'Other') && !e.request.url.startsWith('data:')) this.inflight.set(e.requestId, performance.now())
    })
    const done = (e: { requestId: string }) => this.inflight.delete(e.requestId)
    this.cdp.on('Network.loadingFinished', done)
    this.cdp.on('Network.loadingFailed', done)
  }

  /** Background workers get the same clock as the page, before their first line runs. */
  private async watchWorkers(parent: CDPSession) {
    parent.on('sessionattached', async (s) => {
      this.workers.add(s)
      s.once('Inspector.detached' as never, () => this.workers.delete(s))
      const quiet = () => {}
      await s.send('Runtime.evaluate', { expression: inpage('clock.js') + (this.frozen ? ';__clk.freeze()' : '') }).catch(quiet)
      await this.watchWorkers(s).catch(quiet)
      await s.send('Runtime.runIfWaitingForDebugger').catch(quiet)
    })
    parent.on('sessiondetached', (s) => this.workers.delete(s))
    await parent.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: 'worker' }] })
  }
  private async tellWorkers(expression: string) {
    if (!this.workers.size) return
    // A worker that is busy computing doesn't hold up the video.
    await Promise.race([
      Promise.all([...this.workers].map((s) => s.send('Runtime.evaluate', { expression }).catch(() => this.workers.delete(s)))),
      new Promise((r) => setTimeout(r, 300)),
    ])
  }

  /**
   * Opens the page once more, as somebody who was never there would see it. This time its clock
   * stands still from the very first moment. Files come out of the cache, so nothing is late.
   */
  async refresh(url: string) {
    await this.stopPump()
    this.frozen = true
    this.loading = true
    await this.page.evaluateOnNewDocument('__clk.freeze(); if (window.top === window) try { sessionStorage.clear(); localStorage.clear() } catch {}')
    await this.cdp.send('Network.clearBrowserCookies').catch(() => {})
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    for (const until = performance.now() + 15000; this.loading && performance.now() < until;) await new Promise((r) => setTimeout(r, 30))
    await this.quiet(4000)
  }

  /** Opens the page once more, in a window of another size. For tabs that run in real time. */
  async again(url: string, o: { width: number; height: number; scale: number }) {
    await this.cdp.send('Emulation.setDeviceMetricsOverride', { width: o.width, height: o.height, deviceScaleFactor: o.scale, mobile: false })
    await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
    await this.page.waitForFunction('document.readyState === "complete"', { timeout: 15000, polling: 200 }).catch(() => {})
    await this.quiet(4000)
    await this.page.evaluate('document.fonts && document.fonts.ready.then(() => 1)').catch(() => {})
  }

  /** From here on, time in the page only moves by tick(). */
  async freeze() {
    this.frozen = true
    await this.run('__clk.freeze()')
    await this.tellWorkers('__clk.freeze()')
  }
  /** Move time in the page and its workers, then run `then` in the page. */
  async tick<T>(dt: number, then: string): Promise<T> {
    await this.tellWorkers(`__clk.tick(${dt})`)
    return this.run<T>(`__clk.tick(${dt}); ${then}`)
  }

  /** Requests that are still worth waiting for. Slow trackers are given up on. */
  pending(patience = 2500) {
    const t = performance.now()
    let n = 0
    for (const since of this.inflight.values()) if (t - since < patience) n++
    return n
  }

  async quiet(max: number) {
    const t0 = performance.now()
    let calm = 0
    while (performance.now() - t0 < max && calm < 4) {
      calm = this.pending() ? 0 : calm + 1
      await new Promise((r) => setTimeout(r, 60))
    }
  }

  /** Keep frames coming in real time, for loading. */
  pump() {
    this.pumpOn = true
    this.pumping = (async () => {
      while (this.pumpOn && !this.closed) {
        const t = performance.now()
        if (!this.loading) await this.frame(1000 / 60, undefined, 5000).catch(() => {})
        if (this.lost) return
        await new Promise((r) => setTimeout(r, Math.max(2, 16 - (performance.now() - t))))
      }
    })()
  }
  async stopPump() {
    for (const until = performance.now() + 15000; this.loading && performance.now() < until;) await new Promise((r) => setTimeout(r, 50))
    this.pumpOn = false
    await this.pumping
    if (this.lost) throw new LostFrame()
  }

  /** Draw one frame, `dt` ms after the previous one. */
  async frame(dt: number, shot?: { format: 'jpeg' | 'png'; quality?: number }, patience = 20000) {
    this.ticks += dt
    const drawn = this.cdp.send('HeadlessExperimental.beginFrame', {
      frameTimeTicks: this.ticks, interval: 1000 / 60,
      ...(shot ? { screenshot: { ...shot, optimizeForSpeed: true } } : {}),
    })
    let timer: NodeJS.Timeout | undefined
    const r = await Promise.race([drawn, new Promise<null>((ok) => { timer = setTimeout(ok, patience, null) })]).finally(() => clearTimeout(timer))
    if (!r) {
      drawn.catch(() => {})
      this.lost = true
      throw new LostFrame()
    }
    return r.screenshotData ? Buffer.from(r.screenshotData, 'base64') : null
  }

  async run<T>(expression: string): Promise<T> {
    const r = await this.cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value as T
  }

  async close() {
    if (this.closed) return
    this.closed = true
    this.pumpOn = false
    await this.browser?.close().catch(() => {})
  }
}

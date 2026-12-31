import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { serve } from '@hono/node-server'
import puppeteer from 'puppeteer-core'
import { app } from '../server/app'
import { chromePath } from '../server/chrome'
import { closeAll } from '../server/sessions'
import { servePages } from './serve'

/** Opens the built interface (dist/) in a real browser, to be used the way a person would. */
export async function openUi(port: number) {
  const downloads = path.resolve(`.work/downloads-${port}`)
  rmSync(downloads, { recursive: true, force: true })
  mkdirSync(downloads, { recursive: true })
  const site = await servePages()
  const server = serve({ fetch: app.fetch, port, hostname: '127.0.0.1' })
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'shell', defaultViewport: { width: 1366, height: 680 } })
  const page = await browser.newPage()
  const problems: string[] = []
  page.on('pageerror', (e) => problems.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  const cdp = await browser.target().createCDPSession()
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads })
  await page.goto(`http://127.0.0.1:${port}/?lang=en`)
  await page.waitForSelector('[role=tab]')

  const files = () => readdirSync(downloads).filter((f) => !f.endsWith('.crdownload'))
  return {
    site, page, problems, downloads,
    click: (name: string) => page.locator(`::-p-aria(${name})`).click(),
    press: (label: string) => page.locator(`::-p-xpath(//button[contains(normalize-space(.), "${label}") and not(ancestor::main[contains(@class, "hidden")])])`).click(),
    /** One of the three screens, or a tab inside a panel. */
    tab: (name: string) => page.locator(`::-p-xpath(//button[@role="tab" and contains(normalize-space(.), "${name}") and not(ancestor::main[contains(@class, "hidden")])])`).click(),
    text: () => page.evaluate(() => document.body.innerText),
    until: (needle: string | RegExp, timeout = 30000) =>
      page.waitForFunction((n) => new RegExp(n, 'i').test(document.body.innerText), { timeout, polling: 100 }, typeof needle === 'string' ? needle : needle.source),
    playhead: () => page.$eval('[aria-label^=Playhead]', (e) => +e.getAttribute('aria-valuenow')!),
    curve: () => page.$eval('[data-testid=curve]', (e) => e.getAttribute('d')),
    stops: () => page.$$eval('ol li', (l) => l.map((x) => +x.querySelector('.truncate')!.textContent!.replace(/\D/g, ''))),
    async load(name: string) {
      await page.locator('input[aria-label="Website link"]').fill(`${site.base}/${name}.html`)
      await page.locator('::-p-aria(Load)').click()
      await page.waitForSelector('video', { timeout: 40000 })
    },
    /** Everything on this screen that doesn't fit: what scrolls, and what is cut off. */
    misfits: () => page.evaluate(() => {
      const out = new Set<string>()
      const root = document.documentElement
      if (root.scrollHeight > innerHeight || root.scrollWidth > innerWidth) out.add(`the page is ${root.scrollWidth}×${root.scrollHeight}`)
      for (const e of document.querySelectorAll<HTMLElement>('body *')) {
        const r = e.getBoundingClientRect()
        if (!r.width || !r.height || e.closest('.sr-only, [data-sonner-toaster], textarea, pre, svg')) continue
        if (e.matches('.panel') && e.scrollHeight > e.clientHeight + 1) out.add(`scrolls by ${e.scrollHeight - e.clientHeight}: ${e.innerText.slice(0, 30)}`)
        const words = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim())
        if (!words.length || getComputedStyle(e).textOverflow === 'ellipsis' || e.closest('[data-testid=stage], .line-clamp-2')) continue
        const range = document.createRange()
        range.setStartBefore(words[0])
        range.setEndAfter(words.at(-1)!)
        const text = range.getBoundingClientRect()
        const around = (e.closest('button, [role=status], section, header, [role=dialog]') ?? document.body).getBoundingClientRect()
        if (text.right > around.right + 1 || text.left < around.left - 1 || text.bottom > innerHeight + 1) out.add(`cut off: ${e.innerText.slice(0, 40)}`)
      }
      return [...out]
    }),
    /** Waits until this many files have been saved. */
    async saved(n: number, ms: number) {
      for (const end = Date.now() + ms; Date.now() < end && files().length < n;) await new Promise((r) => setTimeout(r, 150))
      return files()
    },
    async close() {
      closeAll()
      await browser.close()
      server.close()
      site.close()
    },
  }
}
export type Ui = Awaited<ReturnType<typeof openUi>>

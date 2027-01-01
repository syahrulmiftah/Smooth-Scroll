import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Rect } from '../shared/frame'
import { placesOf, shapeFor, viewOf, type Section, type Settings, type ShotSize } from '../shared/timeline'
import { PageError, Tab } from './chrome'
import { drawCover } from './cover'
import { finishPicture } from './encode'
import { shotName } from './save'

/** The pictures of a page in one size. Without a name for each place, there is only the top. */
export interface Taken { size: ShotSize; shots: { name: string; file: string }[] }

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Waits until nothing moves any more, for a few seconds at most: some pages never stand still. */
async function still(tab: Tab, seen: (jpeg: Buffer) => void, longest = 4000) {
  const began = performance.now()
  let last = ''
  let same = 0
  await pause(250)
  while (performance.now() - began < longest && same < 3) {
    const { data } = await tab.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 60, optimizeForSpeed: true })
    if (data === last) same++
    else { same = 0; last = data; seen(Buffer.from(data, 'base64')) }
    await pause(150)
  }
}

/**
 * Takes pictures of a page in every size, without making a video: of what it opens on, or of
 * every section. The page is opened anew for each size, so that it is laid out for it.
 */
export async function takeShots(o: {
  url: string
  settings: Settings
  /** The pictures go here, in a folder for each size. */
  dir: string
  signal: AbortSignal
  /** A small picture of the page now and then, and how high it is for its width. */
  onLook: (jpeg: Buffer, aspect: number) => void
  onProgress: (progress: number, pictures: number) => void
}): Promise<Taken[]> {
  const { settings: s, signal } = o
  const host = new URL(o.url).hostname.replace(/^www\./, '')
  const scale = s.shotSharp ? 2 : 1
  const out: Taken[] = []
  let count = 0
  let tab: Tab | undefined
  try {
    for (const [i, size] of s.shotSizes.entries()) {
      signal.throwIfAborted()
      const at = (part: number) => o.onProgress((i + part) / s.shotSizes.length, count)
      at(0)
      const shape = shapeFor(s, size.width, size.height)
      const view = viewOf(shape.view)!
      const room = { width: size.width * scale, height: size.height * scale }
      const page: Rect = { x: shape.page.x * scale, y: shape.page.y * scale, width: shape.page.width * scale, height: shape.page.height * scale }
      const zoom = page.width / view.width
      const look = (jpeg: Buffer) => o.onLook(jpeg, view.height / view.width)
      const dir = path.join(o.dir, String(i))
      mkdirSync(dir, { recursive: true })
      const cover = s.frame === 'none' ? undefined : { file: await drawCover(s, { ...size, scale }, host, path.join(dir, 'cover.png')), page }

      if (tab) await tab.again(o.url, { width: view.width, height: view.height, scale: zoom })
      else tab = await Tab.open({ url: o.url, viewWidth: view.width, viewHeight: view.height, clean: view.clean, scale: zoom, stepped: false, signal })
      const now = tab
      let places: { label: string; y: number; near?: Pick<Section, 'top' | 'path'> }[] = [{ label: '', y: 0 }]
      if (s.output === 'sections') {
        const found = await now.run<{ height: number; sections: Section[] }>('__ws.scout()')
        if (found.height > 60000) throw new PageError('This page keeps growing as it scrolls, so it can’t be measured.')
        places = placesOf(s, found, shape.view).map((p) => ({ ...p, near: found.sections.filter((x) => x.path && x.stop <= p.y + 2).at(-1) }))
      } else {
        await now.run('__ws.tame(); __ws.intro()')
        await now.run('__ws.findScroller(); __ws.sweepNow(); __ws.scrollTo(0)')
      }
      const taken: Taken = { size, shots: [] }
      for (const [n, place] of places.entries()) {
        signal.throwIfAborted()
        at(s.output === 'sections' ? 0.5 + (0.5 * n) / places.length : 0.6)
        // Each place belongs to a section. If that has moved since, so has the place.
        const moved = place.y > 0 && place.near ? `__ws.drift(${JSON.stringify({ top: place.near.top, path: place.near.path })})` : '0'
        await now.run(`(() => { const d = ${moved}; __ws.scrollTo(Math.max(0, ${place.y} + (Math.abs(d) < 3000 ? d : 0))) })()`)
        await still(now, look)
        const { data } = await now.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })
        const raw = path.join(dir, `raw-${n}.png`)
        writeFileSync(raw, Buffer.from(data, 'base64'))
        const name = s.output === 'sections' ? shotName(n, place.label) : 'hero'
        const file = path.join(dir, `${name}.${s.shotFormat}`)
        await finishPicture(raw, file, { ...room, cover, crop: true }, signal)
        unlinkSync(raw)
        taken.shots.push({ name, file })
        count++
      }
      out.push(taken)
      at(1)
    }
    return out
  } catch (e) {
    signal.throwIfAborted()
    throw e
  } finally {
    await tab?.close()
  }
}

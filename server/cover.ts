import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { coverSvg, isPictureName } from '../shared/frame'
import type { Settings } from '../shared/timeline'
import { chromePath, DATA, PageError } from './chrome'
import { ffmpeg } from './encode'

/** Own background pictures are kept here, as long as the app is installed. */
const DIR = path.join(DATA, 'backgrounds')
export const backgroundFile = (name: string) => path.join(DIR, `${name}.jpg`)

/** Keeps a picture to be used as a background, and returns its name. The same picture is kept once. */
export async function keepBackground(bytes: Buffer): Promise<string> {
  const name = createHash('sha256').update(bytes).digest('hex').slice(0, 20)
  if (existsSync(backgroundFile(name))) return name
  mkdirSync(DIR, { recursive: true })
  const raw = path.join(DIR, `${name}.raw`)
  const made = path.join(DIR, `${name}.new.jpg`)
  writeFileSync(raw, bytes)
  try {
    // Made anew, so that it's certain to be a picture, and never bigger than a video can use.
    await ffmpeg(['-loglevel', 'error', '-i', raw, '-vf', "scale='min(3840,iw)':-2:flags=lanczos", '-frames:v', '1', '-q:v', '2', made])
    renameSync(made, backgroundFile(name))
    return name
  } catch {
    throw new PageError('That file couldn’t be read as a picture. Use a PNG or JPG.')
  } finally {
    rmSync(raw, { force: true })
    rmSync(made, { force: true })
  }
}

/** Draws the frame and the background for one size, as a PNG with a hole for the page. */
export async function drawCover(s: Settings, size: { width: number; height: number; scale?: number }, host: string, out: string) {
  let picture = ''
  if (s.background === 'picture' && s.backgroundPicture && isPictureName(s.backgroundPicture)) {
    const file = backgroundFile(s.backgroundPicture)
    if (!existsSync(file)) throw new PageError('The background picture is gone. Choose it again under Frame.')
    picture = `data:image/jpeg;base64,${readFileSync(file).toString('base64')}`
  }
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: 'shell', args: ['--force-color-profile=srgb', '--hide-scrollbars'] })
  try {
    const page = await browser.newPage()
    await page.setViewport({ width: size.width, height: size.height, deviceScaleFactor: size.scale ?? 1 })
    await page.setContent(`<style>html,body{margin:0;height:100%}svg{display:block}</style>${coverSvg(s, size.width, size.height, host, picture)}`)
    // The picture has to be decoded before it can be photographed.
    await page.evaluate(() => Promise.all([...document.querySelectorAll('image')].map((i) => { const img = new Image(); img.src = i.getAttribute('href')!; return img.decode().catch(() => {}) })))
    writeFileSync(out, await page.screenshot({ type: 'png', omitBackground: true }))
  } finally {
    await browser.close()
  }
  return out
}

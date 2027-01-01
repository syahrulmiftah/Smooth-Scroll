import { cpSync, existsSync, mkdirSync, readdirSync, rmdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { shapeOf, type Settings } from '../shared/timeline'
import { PageError } from './chrome'

/** Only letters and numbers, with dashes in between. */
const words = (text: string, most: number) => text.normalize().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-/, '').slice(0, most).replace(/-$/, '')

/** "03-pricing-plans", for the clip and the picture of a section. */
export const shotName = (i: number, label: string) => [String(i + 1).padStart(2, '0'), words(label.toLowerCase(), 30)].filter(Boolean).join('-')

function partsOf(url: string) {
  const u = new URL(url)
  // Pages of the same site need names of their own.
  let where = ''
  try { where = decodeURIComponent(u.pathname) } catch { where = u.pathname }
  where = words(where.replace(/\.\w{2,5}$/, ''), 40)
  return { host: u.hostname.replace(/^www\./, '').replace(/\.$/, ''), where: where && `-${where}` }
}
/** "example.com-pricing": the page's part of its file names. */
export const pageName = (url: string) => { const { host, where } = partsOf(url); return host + where }

/** Services that give every site an address of theirs. There the first part is the name. */
const SERVICES = /\.(framer\.(website|app|ai|media|photos|wiki)|webflow\.io|vercel\.app|netlify\.app|github\.io|pages\.dev|web\.app|myshopify\.com|wordpress\.com|squarespace\.com|carrd\.co|notion\.site)$/
const ENDINGS = /\.(co|com|org|net|ac|go|gov|or|web|my|sch)\.[a-z]{2}$|\.[a-z][a-z0-9-]+$/
/** "example-pricing": short, for the folder of a page. */
export function siteName(url: string) {
  const { host, where } = partsOf(url)
  const name = host.replace(SERVICES.test(host) ? SERVICES : ENDINGS, '') + where
  // Windows keeps a few names for itself.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `${name}_` : name
}

/** "9x16-screen390-60fps" */
export function kindOf(s: Settings) {
  const { width, height } = shapeOf(s)
  return `${s.format === 'custom' ? `${width}x${height}` : s.format}${s.screen === 1440 ? '' : `-screen${s.screen}`}-${s.fps}fps`
}
/** Without the ".mp4". */
export const videoName = (url: string, s: Settings) => `${pageName(url)}-scroll-${kindOf(s)}`

/** A folder for everything that is made in one go, named after the moment it began. */
export function batchName(root: string, now = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0')
  const name = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}`
  for (let i = 1; ; i++) {
    const free = i === 1 ? name : `${name} (${i})`
    if (!existsSync(path.join(root, free))) return free
  }
}

/** example.com and example.org are both "example". The second one gets its whole name. */
function folderFor(batch: string, url: string) {
  const short = path.join(batch, siteName(url))
  const page = `${pageName(url)}-scroll-`
  const other = existsSync(short) && readdirSync(short).some((f) => f.endsWith('.mp4') && !f.startsWith(page))
  return other ? path.join(batch, pageName(url)) : short
}

const PARTS = ['clips', 'pictures']
/**
 * Copies a finished video into the folder of its batch, and returns where it went. A video
 * with extras gets a folder for its page, which holds the clips and pictures too. If that page
 * is made in several sizes, those say which size they belong to.
 */
export function keep(video: string, extras: string | null, batch: string, url: string, s: Settings, several = false) {
  const to = extras ? folderFor(batch, url) : batch
  const base = videoName(url, s)
  let name = base
  let size = several ? `-${kindOf(s)}` : ''
  const places = () => [`${name}.mp4`, ...(extras ? PARTS.map((p) => p + size) : [])].map((f) => path.join(to, f))
  const taken = () => places().some((f) => existsSync(f))
  if (taken()) size = `-${kindOf(s)}`
  for (let i = 2; taken(); i++) {
    name = `${base} (${i})`
    size = `-${kindOf(s)} (${i})`
  }
  const [file, ...parts] = places()
  try {
    mkdirSync(to, { recursive: true })
    for (const [i, part] of parts.entries()) {
      const from = path.join(extras!, PARTS[i])
      if (existsSync(from)) cpSync(from, part, { recursive: true })
    }
    cpSync(video, file)
    return { name, file }
  } catch {
    // Half a video is worse than none. Nothing had these names before.
    for (const f of [file, ...parts]) try { rmSync(f, { recursive: true, force: true }) } catch { /* Then it stays. */ }
    try { if (extras) rmdirSync(to) } catch { /* Something else is in it. */ }
    throw new PageError(`The video couldn’t be saved in ${batch}. Is the disk full, or the folder protected?`)
  }
}

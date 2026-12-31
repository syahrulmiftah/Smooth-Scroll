import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { shapeOf, type Settings } from '../shared/timeline'
import { PageError } from './chrome'

/** The Videos folder can be moved to another drive or into OneDrive. Windows knows where it is. */
function videos() {
  try {
    const key = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'
    const out = execFileSync('reg', ['query', key, '/v', 'My Video'], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
    const found = /REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/m.exec(out)?.[1].replace(/%([^%]+)%/g, (all, name: string) => process.env[name] ?? all)
    if (found && existsSync(found)) return found
  } catch {
    // Then it's in the usual place.
  }
  return path.join(os.homedir(), 'Videos')
}

let folder = ''
/** Where finished videos go. The desktop app passes its own folder on. */
export const saveFolder = () => (folder ||= process.env.SCROLL_SAVE || path.join(videos(), 'Website Scroll Videos'))

/** Only letters and numbers, with dashes in between. */
const words = (text: string, most: number) => text.normalize().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-/, '').slice(0, most).replace(/-$/, '')

/** "03-pricing-plans", for the clip and the picture of a section. */
export const shotName = (i: number, label: string) => [String(i + 1).padStart(2, '0'), words(label.toLowerCase(), 30)].filter(Boolean).join('-')

/** Without the ".mp4". */
export function videoName(url: string, s: Settings) {
  const { width, height } = shapeOf(s)
  const u = new URL(url)
  // Pages of the same site need names of their own.
  let where = ''
  try { where = decodeURIComponent(u.pathname) } catch { where = u.pathname }
  where = words(where.replace(/\.\w{2,5}$/, ''), 40)
  const kind = (s.format === 'custom' ? `${width}x${height}` : s.format) + (s.screen === 1440 ? '' : `-screen${s.screen}`)
  return `${u.hostname.replace(/^www\./, '')}${where && `-${where}`}-scroll-${kind}-${s.fps}fps`
}

/** A folder for everything that is made in one go, named after the moment it began. */
export function batchName(now = new Date()) {
  const two = (n: number) => String(n).padStart(2, '0')
  const name = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}`
  for (let i = 1; ; i++) {
    const free = i === 1 ? name : `${name} (${i})`
    if (!existsSync(path.join(saveFolder(), free))) return free
  }
}

/**
 * Copies a finished video into the folder of its batch. What was made along with it
 * goes into a folder of the same name. Returns that name, "name (2)" if it was taken.
 */
export function keep(video: string, extras: string | null, batch: string, name: string) {
  const to = path.join(saveFolder(), batch)
  let free = name
  for (let i = 2; existsSync(path.join(to, `${free}.mp4`)) || existsSync(path.join(to, free)); i++) free = `${name} (${i})`
  const target = path.join(to, free)
  try {
    mkdirSync(to, { recursive: true })
    if (extras) cpSync(extras, target, { recursive: true })
    cpSync(video, `${target}.mp4`)
    return free
  } catch {
    // Half a video is worse than none. Nothing had this name before.
    for (const f of [target, `${target}.mp4`]) try { rmSync(f, { recursive: true, force: true }) } catch { /* Then it stays. */ }
    throw new PageError(`The video couldn’t be saved in ${to}. Is the disk full, or the folder protected?`)
  }
}

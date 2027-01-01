// Finds the pages of a website, from its sitemap and from the links on the page.
import { gunzipSync } from 'node:zlib'
import type { FoundGroup, FoundPages } from '../shared/api'
import { PAGE_WIDTH } from '../shared/timeline'
import { Tab } from './chrome'

/** Nobody needs more, and a huge shop would take forever. */
const MOST_PAGES = 3000
const MOST_SITEMAPS = 30
/** So many linked pages are looked into on a site without a sitemap. */
const MOST_READ = 36
/** From this many on, pages that look alike are put together. */
const ALIKE = 4
/** So many pages on their own are all ticked. Of more, only the ones the page links to. */
const FEW = 20

const bare = (host: string) => host.toLowerCase().replace(/^www\./, '')
const pathOf = (url: string) => new URL(url).pathname

/** The address of a page on this site, without what doesn't matter. Null for anything else. */
export function pageUrl(raw: string, host: string): string | null {
  let u: URL
  try { u = new URL(raw) } catch { return null }
  if (!/^https?:$/.test(u.protocol) || bare(u.host) !== bare(host)) return null
  if (/\.(?!html?$|php$|aspx?$|jsp$)[a-z][a-z0-9]{1,4}$/i.test(u.pathname)) return null
  if (/^\/(cdn-cgi|wp-json|wp-admin|wp-login\.php|xmlrpc\.php)(\/|$)|\/feed\/?$/i.test(u.pathname)) return null
  u.hash = u.search = u.username = u.password = ''
  return u.href
}
/** The same page, whether it ends in a slash or not. */
const sameAs = (url: string) => { const u = new URL(url); return bare(u.host) + (u.pathname.replace(/\/+$/, '') || '/') }

const plain = (xml: string) => xml.replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, '').replace(/&amp;/g, '&').replace(/&#38;/g, '&').trim()
export const placesIn = (xml: string) => [...xml.matchAll(/<loc>([\s\S]*?)<\/loc>/gi)].map((m) => plain(m[1])).filter(Boolean)

async function read(url: string, agent: string, signal: AbortSignal): Promise<string> {
  try {
    const r = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]), headers: { 'user-agent': agent } })
    if (!r.ok) return ''
    const bytes = Buffer.from(await r.arrayBuffer())
    if (bytes.length > 50e6) return ''
    return (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: 100e6 }) : bytes).toString('utf8')
  } catch {
    signal.throwIfAborted()
    return ''
  }
}

/** Everything that is listed in the site's sitemaps, however many there are. */
async function fromSitemaps(origin: string, host: string, agent: string, signal: AbortSignal) {
  const robots = await read(`${origin}/robots.txt`, agent, signal)
  const named = [...robots.matchAll(/^\s*sitemap:\s*(\S+)/gim)].map((m) => m[1])
  const queue = (named.length ? named : [`${origin}/sitemap.xml`]).filter((u) => sameSite(u, host))
  const seen = new Set<string>()
  const pages: string[] = []
  while (queue.length && seen.size < MOST_SITEMAPS && pages.length < MOST_PAGES) {
    const now = queue.splice(0, 4).filter((u) => !seen.has(u))
    now.forEach((u) => seen.add(u))
    for (const xml of await Promise.all(now.map((u) => read(u, agent, signal)))) {
      const places = placesIn(xml)
      if (/<sitemapindex[\s>]/i.test(xml)) queue.push(...places.filter((u) => sameSite(u, host)))
      else pages.push(...places)
    }
  }
  return pages
}
const sameSite = (url: string, host: string) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) && bare(u.host) === bare(host) } catch { return false } }

/** The links in a page's code. */
export const linksIn = (html: string, at: string) => [...html.matchAll(/<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)].flatMap((m) => {
  try { return new URL(plain(m[1] ?? m[2] ?? m[3]), at).href } catch { return [] }
})

/** Without a sitemap, the linked pages may know of more. */
async function fromPages(pages: string[], agent: string, signal: AbortSignal) {
  const out: string[] = []
  for (let i = 0; i < pages.length; i += 6) {
    out.push(...(await Promise.all(pages.slice(i, i + 6).map(async (u) => linksIn(await read(u, agent, signal), u)))).flat())
  }
  return out
}

/** What pages that look alike have in common: "/blog/", or "/en/blog/" on a site in several languages. */
function familyOf(url: string) {
  const parts = pathOf(url).split('/').filter(Boolean)
  const depth = parts[0] && /^[a-z]{2}(-[a-z]{2})?$/i.test(parts[0]) ? 2 : 1
  return parts.length > depth ? `/${parts.slice(0, depth).join('/')}/` : ''
}

/** Puts pages that look alike together, with one of them ticked. */
export function groupPages(urls: string[], linked: Set<string>): FoundGroup[] {
  const families = new Map<string, string[]>()
  for (const u of urls) families.set(familyOf(u), [...(families.get(familyOf(u)) ?? []), u])
  const alone = urls.filter((u) => { const f = familyOf(u); return !f || families.get(f)!.length < ALIKE })
  const known = alone.filter((u, i) => !i || linked.has(u))
  return [
    { name: '', urls: alone, chosen: alone.length <= FEW ? alone : known.slice(0, FEW) },
    ...[...families].filter(([f, list]) => f && list.length >= ALIKE).map(([name, list]) => ({ name, urls: list, chosen: list.slice(0, 1) })),
  ]
}

export async function findPages(url: string, signal: AbortSignal): Promise<FoundPages> {
  const tab = await Tab.open({ url, viewWidth: PAGE_WIDTH, viewHeight: 810, clean: true, scale: 1, stepped: false, signal })
  let here = ''
  let links: string[] = []
  let agent = ''
  try {
    agent = (await tab.browser.userAgent()).replace('HeadlessChrome', 'Chrome')
    // Some sites only put their links in after a moment.
    await new Promise((r) => setTimeout(r, 800))
    ;({ here, links } = await tab.run<{ here: string; links: string[] }>('({ here: location.href, links: [...document.querySelectorAll("a[href]")].map((a) => String(a.href)) })'))
  } finally {
    await tab.close()
  }
  const { host, origin } = new URL(here)
  const start = pageUrl(here, host) ?? here
  const found = new Map<string, string>([[sameAs(start), start]])
  const linked = new Set<string>([start])
  const add = (list: string[], isLink: boolean) => {
    for (const raw of list) {
      const u = pageUrl(raw, host)
      if (!u || found.size >= MOST_PAGES) continue
      const key = sameAs(u)
      if (!found.has(key)) found.set(key, u)
      if (isLink) linked.add(found.get(key)!)
    }
  }
  add(links, true)
  const listed = await fromSitemaps(origin, host, agent, signal)
  add(listed.length ? listed : await fromPages([...linked].filter((u) => u !== start).slice(0, MOST_READ), agent, signal), false)
  const urls = [...found.values()]
  return { site: bare(host), total: urls.length, more: urls.length >= MOST_PAGES, groups: groupPages(urls, linked) }
}

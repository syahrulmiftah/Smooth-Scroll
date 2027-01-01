import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { gzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { findPages, groupPages, linksIn, pageUrl, placesIn } from '../server/find'

const pages: Record<string, string | Buffer> = {}
let server: http.Server
let base = ''
beforeAll(async () => {
  server = http.createServer((req, res) => {
    const body = pages[new URL(req.url!, 'http://x').pathname]
    if (body === undefined) return void res.writeHead(404, { 'content-type': 'text/html' }).end('<p>no</p>')
    if (Buffer.isBuffer(body)) return void res.end(body)
    res.setHeader('content-type', 'text/html')
    res.end(body)
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(() => server.close())
const site = (all: Record<string, string | Buffer>) => { for (const k of Object.keys(pages)) delete pages[k]; Object.assign(pages, all) }
const paths = (urls: string[]) => urls.map((u) => u.replace(base, ''))

describe('addresses', () => {
  it('keeps pages of the same site only', () => {
    const on = (u: string) => pageUrl(u, 'www.example.com')
    expect(on('https://example.com/about/?utm=1#team')).toBe('https://example.com/about/')
    expect(on('https://www.example.com/page.html')).toBe('https://www.example.com/page.html')
    for (const no of ['https://other.com/', 'https://blog.example.com/', 'mailto:a@example.com', 'https://example.com/file.pdf', 'https://example.com/a.jpeg', 'https://example.com/cdn-cgi/l/email', 'https://example.com/blog/feed/', 'nonsense']) expect(on(no), no).toBeNull()
  })
  it('reads sitemaps and links', () => {
    expect(placesIn('<urlset><url><loc> https://a.com/?x=1&amp;y=2 </loc></url><url><loc><![CDATA[https://a.com/b]]></loc></url></urlset>')).toEqual(['https://a.com/?x=1&y=2', 'https://a.com/b'])
    expect(linksIn('<a class="x" href="/one">1</a> <a href=two>2</a><link href="/style.css"><a name="z">', 'https://a.com/in/')).toEqual(['https://a.com/one', 'https://a.com/in/two'])
  })
  it('puts pages that look alike together, also in several languages', () => {
    const all = ['/', '/about', '/work/a', '/work/b', '/work/c', '/work/d', '/id/blog/1', '/id/blog/2', '/id/blog/3', '/id/blog/4', '/team/ann'].map((p) => `https://a.com${p}`)
    const groups = groupPages(all, new Set([all[0]]))
    expect(groups.map((g) => [g.name, g.urls.length, g.chosen.length])).toEqual([['', 3, 3], ['/work/', 4, 1], ['/id/blog/', 4, 1]])
  })
  it('ticks only the linked ones when there are very many', () => {
    const all = Array.from({ length: 50 }, (_, i) => `https://a.com/page-${i}`)
    expect(groupPages(all, new Set(all.slice(3, 6)))[0].chosen).toEqual([all[0], ...all.slice(3, 6)])
  })
})

describe('finding pages', () => {
  it('uses every sitemap, packed ones too, and the links on the page', async () => {
    site({
      '/': '<title>x</title><a href="/about/">About</a><a href="/hidden?ref=1#x">Not in the sitemap</a><a href="https://elsewhere.com/">Out</a><a href="/cv.pdf">CV</a>',
      '/robots.txt': `User-agent: *\nSitemap: ${base}/map.xml\n`,
      '/map.xml': `<sitemapindex><sitemap><loc>${base}/one.xml</loc></sitemap><sitemap><loc>${base}/two.xml.gz</loc></sitemap><sitemap><loc>https://elsewhere.com/x.xml</loc></sitemap></sitemapindex>`,
      '/one.xml': `<urlset>${['', '/about', '/contact'].map((p) => `<url><loc>${base}${p}</loc></url>`).join('')}</urlset>`,
      '/two.xml.gz': gzipSync(`<urlset>${[1, 2, 3, 4, 5].map((n) => `<url><loc>${base}/blog/post-${n}</loc></url>`).join('')}</urlset>`),
    })
    const r = await findPages(base, AbortSignal.timeout(20000))
    expect(paths(r.groups[0].urls)).toEqual(['/', '/about/', '/hidden', '/contact'])
    expect(r.groups[1]).toMatchObject({ name: '/blog/', chosen: [`${base}/blog/post-1`] })
    expect(r.total).toBe(9)
  }, 30000)

  it('looks one page further without a sitemap', async () => {
    site({ '/': '<a href="/work">Work</a>', '/work': '<a href="/work/one">One</a><a href="/">Home</a>', '/work/one': '<a href="/too-far">…</a>' })
    const r = await findPages(base, AbortSignal.timeout(20000))
    expect(paths(r.groups[0].urls)).toEqual(['/', '/work', '/work/one'])
  }, 30000)

  it('says what is wrong with a page that can’t be opened', async () => {
    site({})
    await expect(findPages(base, AbortSignal.timeout(20000))).rejects.toThrow('error 404')
  }, 30000)
})

import { afterAll, describe, expect, it } from 'vitest'
import { app, cleanUrl } from '../server/app'
import { closeAll } from '../server/sessions'
import { cleanSettings } from '../shared/settings'
import { DEFAULTS, LIMITS } from '../shared/timeline'

afterAll(closeAll)
const ask = (path: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  app.request(`http://127.0.0.1:4317${path}`, { ...init, headers: { host: '127.0.0.1:4317', ...init.headers } })

describe('local server', () => {
  it('accepts web addresses and nothing else', () => {
    expect(cleanUrl('example.com')).toBe('https://example.com/')
    expect(cleanUrl(' http://example.com/a?b=1 ')).toBe('http://example.com/a?b=1')
    for (const bad of ['', 'hello', 'two words.com', 'file:///C:/Windows/win.ini', 'javascript:alert(1)', 'chrome://version', 'https://me:pw@example.com', null, {}]) {
      expect(cleanUrl(bad), String(bad)).toBeNull()
    }
  })

  it('keeps settings inside the limits', () => {
    expect(cleanSettings(null)).toEqual(DEFAULTS)
    const s = cleanSettings({ speed: 1e9, strength: -5, motion: 'x', fps: 144, format: '__proto__', still: 'abc', pauseMode: 'own' })
    expect(s).toEqual({ ...DEFAULTS, speed: LIMITS.speed.max, strength: LIMITS.strength.min, pauseMode: 'own' })
  })

  it('refuses requests made by other websites', async () => {
    const id = '/api/pages/none'
    expect((await ask(id)).status).toBe(404)
    expect((await ask(id, { headers: { origin: 'https://evil.example' } })).status).toBe(403)
    expect((await ask(id, { headers: { 'sec-fetch-site': 'cross-site' } })).status).toBe(403)
    expect((await ask(id, { headers: { host: 'evil.example' } })).status).toBe(403)
  })

  it('does not serve files outside the interface', async () => {
    for (const p of ['/..%2fpackage.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/assets/..%2f..%2fpackage.json']) {
      expect(await (await ask(p)).text(), p).not.toContain('puppeteer-core')
    }
  })

  it('explains a bad address', async () => {
    const r = await ask('/api/pages', { method: 'POST', body: JSON.stringify({ url: 'nope', view: '16x9' }) })
    expect(r.status).toBe(400)
    expect((await r.json()).error).toMatch(/web address/)
  })
})

import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

Object.assign(globalThis, { location: { search: '?lang=id' }, window: {}, document: { documentElement: {} } })
const { ID } = await import('../src/lib/indonesian')
const { t, translate } = await import('../src/lib/i18n')

const code = (dir: string): string[] => readdirSync(dir, { withFileTypes: true, recursive: true })
  .filter((f) => /\.tsx?$/.test(f.name)).map((f) => readFileSync(path.join(f.parentPath, f.name), 'utf8'))
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort()

describe('Indonesian', () => {
  it('has the same names and numbers in every text', () => {
    for (const [en, id] of Object.entries(ID)) expect(holes(id), en).toEqual(holes(en))
  })

  it('covers everything the recorder can complain about', () => {
    // Every message for people in the server's code, with its variables filled in.
    const said = code('server').flatMap((s) => [
      ...s.matchAll(/new PageError\((['`])(.+?)\1\)/g), ...s.matchAll(/\{ error: (['`])(.+?)\1 \}/g),
    ]).map((m) => m[2].replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, 'X9'))
    expect(said.length).toBeGreaterThan(20)
    for (const m of [...said, 'Chrome couldn’t be downloaded. Check your internet connection and try again. (The server answered 500.)', 'Something went wrong while opening the page. Try loading it again.']) {
      expect(translate(m), m).not.toBe(m)
      expect(translate(m), m).not.toMatch(/\{\w+\}/)
    }
    expect(translate('This doesn’t look like a web address: foo bar')).toBe('Ini bukan alamat website: foo bar')
  })

  it('leaves no English in the interface', () => {
    // Text between tags, and labels, that don't go through t().
    const loose = code('src').filter((s) => !s.includes('data-slot=')).flatMap((s) => [
      ...s.matchAll(/(?<!=)>([A-Z][a-z]+(?: [\w’,.]+)*)</g), ...s.matchAll(/(?:aria-label|title|placeholder|label)="([^"]*[a-z]{3}[^"]*)"/g),
    ].map((m) => m[1]))
    expect(loose.filter((x) => !['Website Scroll Video', 'Claude Code', 'Language / Bahasa', 'example.com', 'English', 'Bahasa Indonesia'].includes(x))).toEqual([])
  })

  it('has no text that nothing uses', () => {
    const all = [...code('src/components'), ...code('src/lib').filter((s) => !s.includes('export const ID')), ...code('src').slice(0, 2), ...code('server'), ...code('desktop'), ...code('shared')].join('\n')
    const unused = Object.keys(ID).filter((k) => !all.includes(k) && !all.includes(k.split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0]))
    expect(unused).toEqual([])
    expect(t('{n} videos', { n: 3 })).toBe('3 video')
  })
})

import { useSyncExternalStore } from 'react'
import { ID } from './indonesian'
import { savedLanguage } from './storage'

/** Every text is written in English in the code. This makes sure there is an Indonesian one, too. */
export type Msg = keyof typeof ID
export type Lang = 'en' | 'id'

/** Chosen before, or else what Windows is set to. */
const first = (): Lang => {
  const wanted = savedLanguage.get() ?? new URLSearchParams(location.search).get('lang') ?? navigator.language
  return wanted.startsWith('id') ? 'id' : 'en'
}
let lang = first()
const subs = new Set<() => void>()
const apply = () => {
  document.documentElement.lang = lang
  window.desktop?.language(lang)
}
apply()

export function setLang(l: Lang) {
  lang = l
  savedLanguage.set(l)
  apply()
  subs.forEach((f) => f())
}
/** Whoever uses this is drawn again when the language changes, along with everything inside. */
export const useLang = () => useSyncExternalStore((f) => { subs.add(f); return () => void subs.delete(f) }, () => lang)

export const locale = () => (lang === 'id' ? 'id-ID' : 'en-US')

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (all, k: string) => String(values[k] ?? all))
export const t = (m: Msg, values: Record<string, string | number> = {}) => fill(lang === 'id' ? ID[m] : m, values)

/** For texts that come from the recorder, with names and numbers already filled in. */
export function translate(text: string): string {
  if (lang === 'en') return text
  if (text in ID) return ID[text as Msg]
  for (const [en, id] of Object.entries(ID)) {
    const names = [...en.matchAll(/\{(\w+)\}/g)].map((m) => m[1])
    // Short ones like "{n} s" would match by accident.
    if (!names.length || en.length < 25) continue
    const found = new RegExp(`^${en.split(/\{\w+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)')}$`, 's').exec(text)
    if (found) return fill(id, Object.fromEntries(names.map((n, i) => [n, found[i + 1]])))
  }
  return text
}

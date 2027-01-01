import { useEffect, useState } from 'react'
import { cleanSettings } from '../../shared/settings'
import { LIMITS, type Settings } from '../../shared/timeline'
import { api, save } from './client'
import { t } from './i18n'
import { read, write } from './storage'

/** All settings under one name. The screens are the ones for a list of websites. */
export interface Setup { name: string; settings: Settings; screens: number[]; fit: boolean }
export const MOST_SETUPS = 50
export const MOST_LETTERS = 40

function clean(raw: unknown): Setup | null {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const name = typeof r.name === 'string' ? r.name.trim().slice(0, MOST_LETTERS) : ''
  if (!name || !r.settings || typeof r.settings !== 'object') return null
  const { min, max } = LIMITS.screen
  const screens = Array.isArray(r.screens) ? r.screens.filter((n): n is number => Number.isInteger(n) && n >= min && n <= max) : []
  return { name, settings: forAnyPage(cleanSettings(r.settings)), screens: [...new Set(screens)], fit: r.fit !== false }
}
/** Own stops belong to the page they were made for. */
export const forAnyPage = (s: Settings): Settings => ({ ...s, pauseMode: s.pauseMode === 'own' ? 'sections' : s.pauseMode })

export function useSetups() {
  const [setups, setSetups] = useState<Setup[]>(() => { const v = read('scroll.setups'); return (Array.isArray(v) ? v : []).flatMap((x) => clean(x) ?? []) })
  useEffect(() => write('scroll.setups', setups), [setups])
  return [setups, setSetups] as const
}

/** "Shorts", or "Shorts (2)" if there is one already. */
export function freeName(name: string, taken: Setup[]) {
  const used = new Set(taken.map((s) => s.name.toLowerCase()))
  let out = name
  for (let i = 2; used.has(out.toLowerCase()); i++) out = `${name.slice(0, MOST_LETTERS - 5)} (${i})`
  return out
}

/* A setup as a file, for another computer. An own background picture travels with it. */
const KIND = 'website-scroll-video-setup'
const asText = (blob: Blob) => new Promise<string>((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => fail(r.error); r.readAsDataURL(blob) })

export async function saveSetup(s: Setup) {
  const { background, backgroundPicture, frame } = s.settings
  let picture: string | undefined
  if (frame !== 'none' && background === 'picture' && backgroundPicture) {
    const r = await fetch(api.backgroundFile(backgroundPicture))
    if (r.ok) picture = await asText(await r.blob())
  }
  const blob = URL.createObjectURL(new Blob([JSON.stringify({ kind: KIND, ...s, picture }, null, 2)], { type: 'application/json' }))
  save(blob, `${s.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'setup'}.setup.json`)
  setTimeout(() => URL.revokeObjectURL(blob), 60_000)
}

export async function openSetup(file: File): Promise<Setup> {
  const raw = await file.text().then((x) => JSON.parse(x) as Record<string, unknown>).catch(() => null)
  const s = raw?.kind === KIND ? clean(raw) : null
  if (!s) throw new Error(t('That file isn’t a setup from this app.'))
  if (s.settings.background !== 'picture') return s
  let name = ''
  if (typeof raw!.picture === 'string') {
    const bytes = await fetch(`data:image/jpeg;base64,${raw!.picture}`).then((r) => r.blob())
    name = (await api.background(new File([bytes], 'background.jpg'))).name
  }
  return { ...s, settings: { ...s.settings, backgroundPicture: name, ...(name ? {} : { background: 'gradient' as const }) } }
}

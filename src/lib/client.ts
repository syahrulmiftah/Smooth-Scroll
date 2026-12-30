import type { JobState, PageState, SetupState } from '../../shared/api'
import type { Settings, ViewKey } from '../../shared/timeline'

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, init)
  } catch {
    throw new Error('The app isn’t running any more. Close it and start it again.')
  }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error ?? `Something went wrong (${r.status}).`)
  return body as T
}
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export type Render = JobState & { id: string }

export const api = {
  setup: (again = false) => call<SetupState>('/api/setup', again ? { method: 'POST' } : undefined),
  open: (url: string, view: ViewKey) => call<PageState>('/api/pages', post({ url, view })),
  page: (id: string, view: ViewKey) => call<PageState>(`/api/pages/${id}?view=${view}`),
  render: (pageId: string, settings: Settings, own: number[]) => call<Render>('/api/renders', post({ pageId, settings, own })),
  renderState: (id: string) => call<Render>(`/api/renders/${id}`),
  cancel: (id: string) => call<{ ok: true }>(`/api/renders/${id}`, { method: 'DELETE' }),
  file: (pageId: string, view: ViewKey, name: 'map.jpg' | 'preview.mp4' | 'page.png' | 'live.jpg', version = '') => `/api/pages/${pageId}/${view}/${name}${version && `?${version}`}`,
  video: (id: string) => `/api/renders/${id}/file`,
  live: (id: string, version: number) => `/api/renders/${id}/live.jpg?${version}`,
}

export function save(href: string, name = '') {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
}

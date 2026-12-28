import type { JobState, PageState } from '../../shared/api'
import type { Aspect, Settings } from '../../shared/timeline'

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, init)
  } catch {
    throw new Error('The app isn’t running. Start it again with “npm start”.')
  }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error ?? `Something went wrong (${r.status}).`)
  return body as T
}
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export type Render = JobState & { id: string }

export const api = {
  open: (url: string, aspect: Aspect) => call<PageState>('/api/pages', post({ url, aspect })),
  page: (id: string, aspect: Aspect) => call<PageState>(`/api/pages/${id}?aspect=${aspect}`),
  render: (pageId: string, settings: Settings, own: number[]) => call<Render>('/api/renders', post({ pageId, settings, own })),
  renderState: (id: string) => call<Render>(`/api/renders/${id}`),
  cancel: (id: string) => call<{ ok: true }>(`/api/renders/${id}`, { method: 'DELETE' }),
  file: (pageId: string, aspect: Aspect, name: 'map.jpg' | 'preview.mp4' | 'page.png', version = '') => `/api/pages/${pageId}/${aspect}/${name}${version && `?${version}`}`,
  video: (id: string) => `/api/renders/${id}/file`,
}

export function save(href: string, name = '') {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
}

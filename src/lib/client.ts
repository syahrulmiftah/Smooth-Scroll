import type { FoundPages, PageState, SetupState } from '../../shared/api'
import type { QueueState } from '../../shared/queue'
import type { Settings, ViewKey } from '../../shared/timeline'
import { t, translate } from './i18n'

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response
  try {
    r = await fetch(path, init)
  } catch {
    throw new Error(t('The app isn’t running any more. Close it and start it again.'))
  }
  const body = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(body.error ? translate(body.error) : t('Something went wrong ({code}).', { code: r.status }))
  return body as T
}
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

export const api = {
  setup: (again = false) => call<SetupState>('/api/setup', again ? { method: 'POST' } : undefined),
  open: (url: string, view: ViewKey) => call<PageState>('/api/pages', post({ url, view })),
  page: (id: string, view: ViewKey) => call<PageState>(`/api/pages/${id}?view=${view}`),
  queue: {
    state: () => call<QueueState>('/api/queue'),
    page: (o: { pageId: string; settings: Settings; own: number[]; instead?: string }) => call<QueueState>('/api/queue/page', post(o)),
    links: (o: { links: string; screens: number[]; fit: boolean; settings: Settings }) => call<QueueState>('/api/queue/links', post(o)),
    start: (again = false) => call<QueueState>('/api/queue/start', post({ again })),
    stop: () => call<QueueState>('/api/queue/stop', { method: 'POST' }),
    remove: (id: string) => call<QueueState>(`/api/queue/${id}`, { method: 'DELETE' }),
    clear: (what: 'done' | 'all') => call<QueueState>(`/api/queue?what=${what}`, { method: 'DELETE' }),
    live: (version: string) => `/api/queue/live.jpg?${version}`,
    video: (id: string) => `/api/queue/${id}/file`,
  },
  sitePages: (url: string, signal: AbortSignal) => call<FoundPages>('/api/site-pages', { ...post({ url }), signal }),
  /** Keeps an own picture for the background of a frame. */
  background: (file: File) => call<{ name: string }>('/api/backgrounds', { method: 'POST', body: file }),
  backgroundFile: (name: string) => `/api/backgrounds/${name}`,
  ai: () => call<{ command: string; args: string[]; env: Record<string, string> }>('/api/ai'),
  file: (pageId: string, view: ViewKey, name: 'map.jpg' | 'preview.mp4' | 'page.png' | 'live.jpg', version = '') => `/api/pages/${pageId}/${view}/${name}${version && `?${version}`}`,
}

export function save(href: string, name = '') {
  const a = document.createElement('a')
  a.href = href
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
}

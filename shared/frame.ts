/**
 * A window, a phone or a plain edge around the page, on a background. The preview and the
 * recorder both lay this drawing over the page, so what you see is what gets made.
 */
export const FRAMES = ['none', 'plain', 'browser', 'phone'] as const
export type FrameKind = (typeof FRAMES)[number]
export const BACKGROUNDS = ['colour', 'gradient', 'picture'] as const

export interface FrameLook {
  frame: FrameKind
  /** Room around it, in percent of the picture's shorter side. */
  frameSpace: number
  /** Rounded corners, in pixels of a picture 1080 pixels across. A phone has its own. */
  frameRound: number
  /** Percent */
  frameShadow: number
  background: (typeof BACKGROUNDS)[number]
  /** The background, or where its gradient begins and ends. Like "#1e293b". */
  colour: string
  colour2: string
  /** The name of an own picture, as kept by the app. */
  backgroundPicture: string
}

export const FRAME_DEFAULTS: FrameLook = {
  frame: 'none', frameSpace: 8, frameRound: 24, frameShadow: 50, background: 'gradient', colour: '#6366f1', colour2: '#ec4899', backgroundPicture: '',
}
export const FRAME_LIMITS = {
  frameSpace: { min: 0, max: 25, step: 1 },
  frameRound: { min: 0, max: 80, step: 2 },
  frameShadow: { min: 0, max: 100, step: 5 },
} as const

export const isColour = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
export const isPictureName = (v: unknown): v is string => typeof v === 'string' && /^([0-9a-f]{20})?$/.test(v)

/** The screen of a phone, in page pixels. */
const PHONE = { width: 390, height: 844 }
/** Measures of the drawn parts, as a share of the page next to them. */
const BAR = 0.045
const BEZEL = 0.035

export interface Rect { x: number; y: number; width: number; height: number }
const even = (n: number) => 2 * Math.round(n / 2)

/** How high the page's window is for every pixel of its width. */
export const aspectIn = (frame: FrameKind, width: number, height: number) => (frame === 'phone' ? PHONE.height / PHONE.width : height / width)

/** Where the page goes in a picture of this size. */
export function pageIn(s: Pick<FrameLook, 'frame' | 'frameSpace'>, width: number, height: number): Rect {
  if (s.frame === 'none') return { x: 0, y: 0, width, height }
  const margin = (Math.min(width, height) * s.frameSpace) / 50
  const page = s.frame === 'phone' ? PHONE : { width, height }
  const bar = s.frame === 'browser' ? BAR * Math.min(page.width, page.height) : 0
  const bezel = s.frame === 'phone' ? BEZEL * page.width : 0
  const k = Math.min((width - margin) / (page.width + 2 * bezel), (height - margin) / (page.height + bar + 2 * bezel))
  // Even numbers, because the colours of a video come in blocks of two by two.
  const w = 2 * Math.floor((page.width * k) / 2)
  const h = 2 * Math.floor((page.height * k) / 2)
  return { x: even((width - w) / 2), y: even((height - h - bar * k) / 2 + bar * k), width: w, height: h }
}

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * Everything but the page, as an SVG with a see-through hole for it.
 * `picture` is the address of the own background picture, if there is one.
 */
export function coverSvg(s: FrameLook, width: number, height: number, host: string, picture = ''): string {
  const p = pageIn(s, width, height)
  const unit = Math.min(width, height) / 1080
  const phone = s.frame === 'phone'
  const bezel = phone ? BEZEL * p.width : 0
  const bar = s.frame === 'browser' ? BAR * Math.min(p.width, p.height) : 0
  const body = { x: p.x - bezel, y: p.y - bar - bezel, width: p.width + 2 * bezel, height: p.height + bar + 2 * bezel }
  const round = phone ? 0.16 * p.width : Math.min(s.frameRound * unit, Math.min(body.width, body.height) / 2)
  // The drawing covers the very edge of the page, so that no gap can show.
  const hole = { x: p.x + 1, y: p.y + 1, width: p.width - 2, height: p.height - 2 }
  const inner = Math.max(0, round - bezel - 1)
  const above = bar ? 0 : inner
  const n = (v: number) => +v.toFixed(2)
  const opening = `M${n(hole.x + above)} ${n(hole.y)}h${n(hole.width - 2 * above)}a${n(above)} ${n(above)} 0 0 1 ${n(above)} ${n(above)}v${n(hole.height - above - inner)}a${n(inner)} ${n(inner)} 0 0 1 ${n(-inner)} ${n(inner)}h${n(2 * inner - hole.width)}a${n(inner)} ${n(inner)} 0 0 1 ${n(-inner)} ${n(-inner)}v${n(above + inner - hole.height)}a${n(above)} ${n(above)} 0 0 1 ${n(above)} ${n(-above)}z`
  const box = (r: Rect, rx: number, rest: string) => `<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.width)}" height="${n(r.height)}" rx="${n(rx)}" ${rest}/>`
  const all: Rect = { x: 0, y: 0, width, height }

  const behind = s.background === 'picture' && picture
    ? `${box(all, 0, `fill="${s.colour}"`)}<image href="${escape(picture)}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice"/>`
    : box(all, 0, `fill="${s.background === 'gradient' ? 'url(#cover-fill)' : s.colour}"`)
  const blur = (10 + s.frameShadow * 0.35) * unit
  const shadow = s.frameShadow ? box({ ...body, y: body.y + blur * 0.6 }, round, `fill="#000" fill-opacity="${n(s.frameShadow / 180)}" filter="url(#cover-blur)"`) : ''

  let drawn = ''
  if (phone) {
    const button = (x: number, y: number, h: number) => box({ x, y: body.y + body.height * y, width: bezel * 0.6, height: body.height * h }, bezel * 0.2, 'fill="#2a2a2e"')
    drawn = button(body.x - bezel * 0.25, 0.2, 0.06) + button(body.x - bezel * 0.25, 0.28, 0.06) + button(body.x + body.width - bezel * 0.35, 0.24, 0.1)
      + box(body, round, `fill="#0c0c0e" stroke="#4b4b52" stroke-width="${n(bezel * 0.12)}"`)
  } else if (bar) {
    const dot = (i: number, fill: string) => `<circle cx="${n(body.x + bar * (0.62 + i * 0.46))}" cy="${n(body.y + bar / 2)}" r="${n(bar * 0.14)}" fill="${fill}"/>`
    const field = { width: Math.min(body.width * 0.5, bar * 12), height: bar * 0.62 }
    drawn = box(body, round, 'fill="#f4f4f5"') + dot(0, '#d4d4d8') + dot(1, '#d4d4d8') + dot(2, '#d4d4d8')
      + box({ x: body.x + (body.width - field.width) / 2, y: body.y + bar * 0.19, ...field }, field.height / 2, 'fill="#fff"')
      + `<text x="${n(body.x + body.width / 2)}" y="${n(body.y + bar * 0.5)}" dy="0.35em" text-anchor="middle" font-family="'Segoe UI', system-ui, sans-serif" font-size="${n(bar * 0.36)}" fill="#71717a">${escape(host)}</text>`
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" preserveAspectRatio="none">`
    + `<defs><linearGradient id="cover-fill" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${s.colour}"/><stop offset="1" stop-color="${s.colour2}"/></linearGradient>`
    + `<filter id="cover-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${n(blur)}"/></filter>`
    + `<mask id="cover-hole" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">${box(all, 0, 'fill="#fff"')}<path d="${opening}" fill="#000"/></mask></defs>`
    + `<g mask="url(#cover-hole)">${behind}${shadow}${drawn}</g></svg>`
}

import { spawn } from 'node:child_process'
import { unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import type { Rect } from '../shared/frame'
import { DATA } from './chrome'

export const FFMPEG = process.env.SCROLL_DATA ? path.join(DATA, 'ffmpeg.exe') : (ffmpegPath as unknown as string)

export function ffmpeg(args: string[], signal?: AbortSignal): Promise<string> {
  return new Promise((ok, fail) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'], signal, windowsHide: true })
    let log = ''
    p.stderr.on('data', (d) => (log = (log + d).slice(-20000)))
    p.on('error', fail)
    p.on('close', (code) => (code === 0 ? ok(log) : fail(new Error(`ffmpeg failed (${code}): ${log.slice(-400)}`))))
  })
}

/** Chrome's JPEG frames use the old TV colour matrix. HD video expects the new one. */
const COLOUR = 'in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709'
const TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']

export interface EncoderOptions {
  file: string
  fps: number
  width: number
  height: number
  /** Every frame a keyframe, so the preview can jump anywhere at once. */
  seekable?: boolean
  /** Frames where the video can be cut later without encoding it again. */
  cuts?: number[]
  /** A picture that goes over the page, with a hole where the page is. */
  cover?: { file: string; page: Rect }
  /** From frame `from` on, the picture turns into the very first one within `frames`. */
  fade?: { from: number; frames: number }
}

/** What happens to a frame on its way from Chrome into the video. */
function filters(o: EncoderOptions) {
  const page = o.cover?.page ?? { x: 0, y: 0, width: o.width, height: o.height }
  const steps = [`[0:v]scale=${page.width}:${page.height}:${COLOUR}:flags=lanczos+accurate_rnd,setsar=1,format=yuv420p${o.cover ? `,pad=${o.width}:${o.height}:${page.x}:${page.y}` : ''}[page]`]
  let at = 'page'
  if (o.cover) {
    steps.push('[1:v]scale=out_color_matrix=bt709:out_range=tv,format=yuva420p[cover]', `[${at}][cover]overlay=format=yuv420[framed]`)
    at = 'framed'
  }
  if (o.fade) {
    const { from, frames } = o.fade
    steps.push(
      `[${at}]split[all][one]`,
      `[one]trim=end_frame=1,loop=loop=-1:size=1:start=0,setpts=N/${o.fps}/TB,format=yuva420p,fade=t=in:s=${from}:n=${frames}:alpha=1[first]`,
      `[all][first]overlay=format=yuv420:shortest=1:enable='gte(n,${from})'[looped]`,
    )
    at = 'looped'
  }
  return ['-filter_complex', steps.join(';'), '-map', `[${at}]`]
}

/** Takes JPEG frames one at a time and writes an MP4. */
export class Encoder {
  private p
  private log = ''
  private closed: Promise<number | null>
  private exited = false

  constructor(o: EncoderOptions) {
    const big = o.width * o.height > 4_000_000
    this.p = spawn(FFMPEG, [
      '-hide_banner', '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(o.fps), '-c:v', 'mjpeg', '-i', '-', ...(o.cover ? ['-i', o.cover.file] : []),
      ...filters(o),
      '-c:v', 'libx264',
      ...(o.seekable ? ['-preset', 'ultrafast', '-crf', '22', '-g', '1'] : ['-preset', big ? 'veryfast' : 'fast', '-crf', big ? '18' : '16', '-profile:v', 'high']),
      // Half a frame early, so that rounding never makes it the next one.
      ...(o.cuts?.length ? ['-force_key_frames', o.cuts.map((f) => (Math.max(0, f - 0.5) / o.fps).toFixed(6)).join(',')] : []),
      ...TAGS, '-movflags', '+faststart', o.file,
    ], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true })
    this.p.stderr.on('data', (d) => (this.log = (this.log + d).slice(-4000)))
    this.p.stdin.on('error', () => {})
    this.closed = new Promise((ok) => {
      this.p.on('error', () => ok(-1))
      this.p.on('close', (c) => { this.exited = true; ok(c) })
    })
  }

  async write(frame: Buffer) {
    if (this.exited) throw new Error(`The video encoder stopped: ${this.log.slice(-300)}`)
    if (!this.p.stdin.write(frame)) {
      await Promise.race([new Promise((r) => this.p.stdin.once('drain', r)), this.closed])
    }
  }

  async finish() {
    this.p.stdin.end()
    const code = await this.closed
    if (code !== 0) throw new Error(`The video encoder failed: ${this.log.slice(-300)}`)
  }

  kill() {
    this.p.kill()
    return this.closed
  }
}

/** Puts videos that were encoded the same way after each other, without encoding them again. */
export async function join(files: string[], out: string, signal?: AbortSignal) {
  const list = `${out}.txt`
  await writeFile(list, files.map((f) => `file '${f.replaceAll('\\', '/').replaceAll("'", "'\\''")}'`).join('\n'))
  await ffmpeg(['-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-map', '0:v', '-c', 'copy', '-movflags', '+faststart', out], signal)
}

/** Makes a GIF that repeats forever, out of a whole video or only frames `from` up to `to`. */
export async function gif(file: string, out: string, o: { width: number; fps: number; part?: { from: number; to: number; fps: number } }, signal?: AbortSignal) {
  const part = o.part ? ['-ss', (o.part.from / o.part.fps).toFixed(6), '-t', ((o.part.to - o.part.from) / o.part.fps).toFixed(6)] : []
  const small = `fps=${o.fps},scale='min(${o.width},iw)':-2:flags=lanczos`
  // First find the 256 colours that suit it best, then use them. In one go, a long video wouldn't fit in memory.
  const colours = `${out}.png`
  await ffmpeg(['-loglevel', 'error', ...part, '-i', file, '-vf', `${small},palettegen=stats_mode=full`, '-frames:v', '1', colours], signal)
  await ffmpeg(['-loglevel', 'error', ...part, '-i', file, '-i', colours, '-filter_complex', `[0:v]${small}[v];[v][1:v]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`, '-loop', '0', out], signal)
  await unlink(colours)
}

/** Puts a picture of the page in its frame, and saves it in the format of `out`. */
export async function finishPicture(page: string, out: string, o: { width: number; height: number; cover?: { file: string; page: Rect }; crop?: boolean }, signal?: AbortSignal) {
  const p = o.cover?.page ?? { x: 0, y: 0, width: o.width, height: o.height }
  // A pixel too many is cut off. Stretching the picture would blur it.
  const fit = o.crop ? `crop='min(iw,${p.width})':'min(ih,${p.height})':0:0,scale=${p.width}:${p.height}:flags=lanczos` : `scale=${p.width}:${p.height}:flags=lanczos`
  const steps = o.cover
    ? `[0:v]${fit},format=rgb24,pad=${o.width}:${o.height}:${p.x}:${p.y}[p];[p][1:v]overlay=format=rgb,format=rgb24`
    : `[0:v]${fit},format=rgb24`
  // Full colour for every pixel, or coloured letters would get a soft edge.
  const jpg = /\.jpe?g$/i.test(out) ? ['-vf', 'scale=out_range=pc:out_color_matrix=bt601', '-pix_fmt', 'yuvj444p', '-q:v', '2'] : []
  const graph = jpg.length ? [`${steps},${jpg[1]}`, ...jpg.slice(2)] : [steps]
  await ffmpeg(['-loglevel', 'error', '-i', page, ...(o.cover ? ['-i', o.cover.file] : []), '-filter_complex', ...graph, '-frames:v', '1', out], signal)
}

/** Copies frames `from` up to `to` into a file of their own, as they are. `from` has to be one of the encoder's cuts. */
export async function cut(file: string, fps: number, from: number, to: number, out: string, signal?: AbortSignal) {
  // Rounded down: a moment too late, and the first frame would be left out.
  const start = (Math.floor((from * 1e6) / fps) / 1e6).toFixed(6)
  await ffmpeg(['-loglevel', 'error', '-ss', start, '-i', file, '-map', '0:v', '-c', 'copy', '-frames:v', String(to - from), '-movflags', '+faststart', out], signal)
}

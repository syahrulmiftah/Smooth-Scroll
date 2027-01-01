import { spawn } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import ffmpegPath from 'ffmpeg-static'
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
      '-f', 'image2pipe', '-framerate', String(o.fps), '-c:v', 'mjpeg', '-i', '-',
      '-vf', `scale=${o.width}:${o.height}:${COLOUR}:flags=lanczos+accurate_rnd,setsar=1,format=yuv420p`,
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

/** Copies frames `from` up to `to` into a file of their own, as they are. `from` has to be one of the encoder's cuts. */
export async function cut(file: string, fps: number, from: number, to: number, out: string, signal?: AbortSignal) {
  // Rounded down: a moment too late, and the first frame would be left out.
  const start = (Math.floor((from * 1e6) / fps) / 1e6).toFixed(6)
  await ffmpeg(['-loglevel', 'error', '-ss', start, '-i', file, '-map', '0:v', '-c', 'copy', '-frames:v', String(to - from), '-movflags', '+faststart', out], signal)
}

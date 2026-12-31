import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULTS } from '../shared/timeline'
import { openQueue } from './queue-kit'

const { site, folder, ask, links, start, finish, files, ffmpeg } = await openQueue('clip videos')
const frames = (log: string) => +log.match(/frame=\s*(\d+)(?!.*frame=)/s)![1]

describe('extras', () => {
  it('saves each section as a clip and as a picture, exactly as in the video', async () => {
    const settings = { ...DEFAULTS, fps: 30, speed: 2000, still: 0.5, pauseLength: 0.4, clips: true, pictures: 'png' }
    await links({ links: `${site.base}/semantic.html`, screens: [1440], settings })
    await start()
    const { items: [v] } = await finish()
    expect(v.state.error).toBeUndefined()
    expect(files(v.batch!)).toEqual([v.name, `${v.name}.mp4`])
    const inside = path.join(folder, v.batch!, v.name!)
    const clips = readdirSync(path.join(inside, 'clips'))
    const pictures = readdirSync(path.join(inside, 'pictures'))
    expect(v.shots).toBe(6)
    expect(clips.length).toBe(6)
    expect(pictures).toEqual(clips.map((c) => c.replace('.mp4', '.png')))
    expect(clips.map((c) => c.slice(0, 2))).toEqual(['01', '02', '03', '04', '05', '06'])
    let total = 0
    for (const [i, c] of clips.entries()) {
      const clip = path.join(inside, 'clips', c)
      const png = path.join(inside, 'pictures', pictures[i])
      const head = readFileSync(png)
      expect([head.readUInt32BE(16), head.readUInt32BE(20)]).toEqual([1920, 1080])
      const log = await ffmpeg(['-i', clip, '-f', 'null', '-'])
      expect(log).toMatch(/1920x1080.*30 fps/)
      expect(log).toContain('start: 0.000000')
      const n = frames(log)
      total += n
      // The clip ends on what the picture shows.
      const same = await ffmpeg(['-i', clip, '-i', png, '-filter_complex', `[0:v]trim=start_frame=${n - 1},setpts=0,format=yuv444p[a];[1:v]scale=out_color_matrix=bt709:out_range=tv,setpts=0,format=yuv444p[b];[a][b]psnr`, '-f', 'null', '-'])
      expect(+same.match(/average:([\d.]+|inf)/)![1].replace('inf', '99'), c).toBeGreaterThan(30)
    }
    // Together the clips are the whole video, no frame missing and none twice.
    expect(total).toBe(frames(await ffmpeg(['-i', `${inside}.mp4`, '-f', 'null', '-'])))
    await ask('/api/queue?what=all', 'DELETE')
  }, 120000)
})

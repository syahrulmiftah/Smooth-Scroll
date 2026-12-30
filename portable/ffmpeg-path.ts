// Stands in for the ffmpeg-static package, which finds its file inside node_modules.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
export default path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'ffmpeg.exe')

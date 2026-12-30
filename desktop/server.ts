// The recorder, inside the desktop app's hidden process.
import '../server/index'
import { closeAll } from '../server/sessions'

const parent = (process as unknown as { parentPort: { on: (e: 'message', f: (m: { data: unknown }) => void) => void } }).parentPort
parent.on('message', ({ data }) => {
  if (data !== 'quit') return
  closeAll()
  setTimeout(() => process.exit(0), 1200)
})

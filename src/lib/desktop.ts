export interface Saved { name: string; folder: string; error?: string }
/** Only there when the interface runs inside the desktop app. See desktop/preload.cjs. */
interface Desktop {
  onSaved: (tell: (s: Saved) => void) => () => void
  open: (name: string) => void
  show: (name: string) => void
  busy: (progress: number | null) => void
}
declare global { interface Window { desktop?: Desktop } }
export const desktop = window.desktop

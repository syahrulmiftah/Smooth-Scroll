export interface Saved { name: string; folder: string; error?: string }
/** Only there when the interface runs inside the desktop app. See desktop/preload.cjs. */
interface Desktop {
  onSaved: (tell: (s: Saved) => void) => () => void
  /** Files are named by where they are inside the folder with all videos. */
  open: (name: string) => void
  show: (name: string) => void
  /** Opens a folder inside it, or the folder itself. */
  folder: (name?: string) => void
  /** Windows and messages outside the page follow the language, too. */
  language: (lang: 'en' | 'id') => void
  /** Tells the user, unless they are already looking at the window. */
  notify: (title: string, text: string) => void
  busy: (progress: number | null) => void
}
declare global { interface Window { desktop?: Desktop } }
export const desktop = window.desktop

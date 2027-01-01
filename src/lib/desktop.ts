export interface Saved { file: string; folder: string; error?: string }
/** Only there when the interface runs inside the desktop app. See desktop/preload.cjs. */
interface Desktop {
  onSaved: (tell: (s: Saved) => void) => () => void
  /** With their whole path. Only what is inside a folder with videos opens. */
  open: (file: string) => void
  show: (file: string) => void
  folder: (folder: string) => void
  /** Asks where new videos should go. Empty if the user changed their mind. */
  chooseFolder: () => Promise<{ folder?: string; error?: string }>
  /** Windows and messages outside the page follow the language, too. */
  language: (lang: 'en' | 'id') => void
  /** Tells the user, unless they are already looking at the window. */
  notify: (title: string, text: string) => void
  busy: (progress: number | null) => void
  /** Puts the computer to sleep. False if Windows can't. */
  sleep: () => Promise<boolean>
}
declare global { interface Window { desktop?: Desktop } }
export const desktop = window.desktop

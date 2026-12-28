export const px = (n: number) => `${Math.round(n).toLocaleString('en-US')} px`
export const secs = (n: number) => `${n.toFixed(1)} s`
export const about = (s: number) => (s < 90 ? `≈ ${Math.max(5, Math.round(s / 5) * 5)} s` : `≈ ${Math.round(s / 60)} min`)
export const size = (bytes: number) => {
  const mb = bytes / 1e6
  return mb < 10 ? `${mb.toFixed(mb < 1 ? 1 : 0)} MB` : `${Math.round(mb)} MB`
}

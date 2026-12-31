import { locale, t } from './i18n'

const number = (n: number, digits = 0) => n.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits })
export const count = (n: number) => number(n)
export const px = (n: number) => `${number(Math.round(n))} px`
export const secs = (n: number) => t('{n} s', { n: number(n, 1) })
export const about = (s: number) => (s < 90 ? t('≈ {n} s', { n: Math.max(5, Math.round(s / 5) * 5) }) : t('≈ {n} min', { n: Math.round(s / 60) }))
export const size = (bytes: number) => {
  const mb = bytes / 1e6
  return `${number(mb, mb < 1 ? 1 : 0)} MB`
}

import { toBcp47Locale, type SupportedLanguage } from '../i18n'

const DAY_MS = 86_400_000

export interface MatchDay<T> {
  key: string
  label: string
  items: T[]
}

const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0)

function dayLabel(time: number, now: number, lang: SupportedLanguage): string {
  const locale = toBcp47Locale(lang)
  const daysAgo = Math.round((startOfDay(now) - startOfDay(time)) / DAY_MS)
  const label = daysAgo < 2
    ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-daysAgo, 'day')
    : new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      ...(new Date(time).getFullYear() === new Date(now).getFullYear() ? null : { year: 'numeric' }),
    }).format(time)
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1)
}

export function groupByDay<T>(items: readonly T[], timeOf: (item: T) => number, lang: SupportedLanguage, now = Date.now()): MatchDay<T>[] {
  const days: MatchDay<T>[] = []
  for (const item of items) {
    const time = timeOf(item)
    const key = time > 0 ? String(startOfDay(time)) : ''
    const last = days.at(-1)
    if (last?.key === key) last.items.push(item)
    else days.push({ key, label: key ? dayLabel(time, now, lang) : '', items: [item] })
  }
  return days
}

export function clockTime(time: number, lang: SupportedLanguage): string {
  return time > 0 ? new Date(time).toLocaleTimeString(toBcp47Locale(lang), { hour: '2-digit', minute: '2-digit' }) : ''
}

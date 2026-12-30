interface SearchedCard {
  object: 'card'
  name: string
  lang: string
  set: string
  collector_number: string
  image_status?: string
  image_uris: { normal: string }
}

export interface PrintingSearchAnswer {
  status: number
  /** `set/number` of the cards asked for. */
  asked: string[]
  body: { object: string; details?: string; data?: SearchedCard[]; has_more?: boolean }
}

export function isPrintingSearch(url: string): boolean {
  return url.includes('/cards/search?') && /\bcn:/.test(new URL(url).searchParams.get('q') ?? '')
}

/**
 * What Scryfall answers to a search of printings by set and number in two languages, with the limits
 * the real one has (checked on 30-dec-2026): 20 nested conditions, about 1,000 characters and 175 cards.
 */
export function answerPrintingSearch(
  url: string,
  exists: (set: string, number: string, lang: string) => boolean,
  imageStatus: (number: string, lang: string) => string = () => 'highres_scan',
): PrintingSearchAnswer {
  const params = new URL(url).searchParams
  const q = params.get('q') ?? ''
  const refused = (details: string): PrintingSearchAnswer => ({ status: 400, asked: [], body: { object: 'error', details } })
  if ((q.match(/\(/g) ?? []).length > 20) return refused('more than twenty (20) nested conditions')
  if (q.length > 1000) return refused('the query is too long')
  const langs = [...q.matchAll(/\blang:(\w+)/g)].map((m) => m[1])
  const cards = [...q.matchAll(/\be:(\S+) cn:"?([^\s")]+)/g)].map((m) => ({ set: m[1], number: m[2] }))
  const data = params.get('unique') !== 'prints' ? [] : cards.flatMap(({ set, number }) =>
    langs.filter((lang) => exists(set, number, lang)).map((lang): SearchedCard => ({
      object: 'card', name: `Card ${number}`, lang, set, collector_number: number, image_status: imageStatus(number, lang), image_uris: { normal: `https://img.test/${set}/${number}/${lang}` },
    })))
  const asked = cards.map((c) => `${c.set}/${c.number}`)
  if (data.length === 0) return { status: 404, asked, body: { object: 'error' } }
  return { status: 200, asked, body: { object: 'list', data: data.slice(0, 175), has_more: data.length > 175 } }
}

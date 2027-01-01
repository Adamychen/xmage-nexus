import { lacksOwnPicture, type ScryfallImageUris } from './cardImageUris'
import { primeScryfallJson, ScryfallUnavailableError, scryfallCachedJson, scryfallFetch, scryfallJson, type ScryfallFetchOptions } from './scryfallClient'

export interface ScryfallCardFaceJson {
  name?: string
  printed_name?: string
  /** The name this printing shows instead of the card's own (Secret Lair and crossover reskins). */
  flavor_name?: string
  mana_cost?: string
  type_line?: string
  printed_type_line?: string
  oracle_text?: string
  printed_text?: string
  colors?: string[]
  image_uris?: ScryfallImageUris
}

export interface ScryfallCardJson {
  id?: string
  name?: string
  printed_name?: string
  /** The name this printing shows instead of the card's own (Secret Lair and crossover reskins). */
  flavor_name?: string
  lang?: string
  set?: string
  collector_number?: string
  layout?: string
  /** `placeholder` and `missing` say Scryfall has no picture of this printing. */
  image_status?: string
  mana_cost?: string
  cmc?: number
  type_line?: string
  printed_type_line?: string
  oracle_text?: string
  printed_text?: string
  keywords?: string[]
  colors?: string[]
  color_identity?: string[]
  rarity?: string
  /** Where the printing exists; only on fresh answers, the cache drops it. */
  games?: string[]
  legalities?: Record<string, 'legal' | 'not_legal' | 'banned' | 'restricted'>
  power?: string
  toughness?: string
  image_uris?: ScryfallImageUris
  card_faces?: ScryfallCardFaceJson[]
}

export interface CardRef {
  cardName: string
  setCode?: string
  cardNumber?: string
}

export function hasPrinting(card: CardRef): boolean {
  return !!card.setCode && !!card.cardNumber && card.cardNumber !== '0'
}

/** URL of a printing: every lookup of it goes through here, so all of them share one cache entry. */
export function printingUrl(card: Omit<CardRef, 'cardName'>, lang?: string): string {
  const base = `https://api.scryfall.com/cards/${card.setCode!.toLowerCase()}/${encodeURIComponent(card.cardNumber!)}`
  return lang ? `${base}/${lang}?format=json` : `${base}?format=json`
}

/** URL of an exact-name lookup, optionally restricted to one set (what /cards/named answers). */
export function namedCardUrl(name: string, setCode?: string): string {
  const base = `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(name)}`
  return setCode ? `${base}&set=${encodeURIComponent(setCode.toLowerCase())}` : base
}

export interface FetchCardJsonOptions {
  lang?: string
  urgent?: boolean
  fallbackToName?: boolean
  rejectOnFailure?: boolean
}

/**
 * JSON de una carta vía la cola global de Scryfall con caché persistente.
 * Por impresión (set/número), con versión localizada primero si `lang` no es
 * inglés; por nombre exacto si la carta no trae impresión (o, con
 * `fallbackToName`, si la impresión no existe).
 */
export async function fetchCardJson(card: CardRef, opts: FetchCardJsonOptions = {}): Promise<ScryfallCardJson | null> {
  const fetchOpts = { persist: true, urgent: opts.urgent, rejectOnFailure: opts.rejectOnFailure }
  if (hasPrinting(card)) {
    if (opts.lang && opts.lang !== 'en') {
      const localized = await scryfallJson<ScryfallCardJson>(printingUrl(card, opts.lang), fetchOpts)
      if (localized) return localized
    }
    const exact = await scryfallJson<ScryfallCardJson>(printingUrl(card), fetchOpts)
    if (exact || !opts.fallbackToName) return exact
  }
  if (!card.cardName) return null
  return scryfallJson<ScryfallCardJson>(namedCardUrl(card.cardName), fetchOpts)
}

/**
 * What `fetchCardJson` with `fallbackToName` would answer from the cache alone: the card, null when
 * Scryfall is known not to have it, or undefined when it would have to be asked.
 */
export async function cachedCardJson(card: CardRef, lang?: string): Promise<ScryfallCardJson | null | undefined> {
  const urls: string[] = []
  if (hasPrinting(card)) {
    if (lang && lang !== 'en') urls.push(printingUrl(card, lang))
    urls.push(printingUrl(card))
  }
  if (card.cardName) urls.push(namedCardUrl(card.cardName))
  for (const url of urls) {
    const hit = await scryfallCachedJson<ScryfallCardJson>(url, { persist: true })
    if (hit !== null) return hit
  }
  return null
}

export function localizedPrintingJsonUrl(setCode: string, cardNumber: string, lang: string): string {
  return printingUrl({ setCode, cardNumber }, lang)
}

const COLLECTION_URL = 'https://api.scryfall.com/cards/collection'
export const COLLECTION_BATCH_SIZE = 75

export interface NamedCardRequest {
  name: string
  setCode?: string
}

interface CollectionResponse {
  data?: ScryfallCardJson[]
  not_found?: { name?: string; set?: string }[]
}

type CollectionIdentifier = { name: string; set?: string } | { set: string; collector_number: string }
type CollectionOptions = Pick<ScryfallFetchOptions, 'urgent' | 'onScreen' | 'turn' | 'timeoutMs' | 'signal'>

/** One /cards/collection request; null when Scryfall refused it. Rejects like fetch does. */
async function askCollection(identifiers: CollectionIdentifier[], opts: CollectionOptions): Promise<CollectionResponse | null> {
  const res = await scryfallFetch(COLLECTION_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifiers }),
    ...opts,
  })
  return res.ok ? ((await res.json()) as CollectionResponse) : null
}

function primePrinting(card: ScryfallCardJson, lang?: string): void {
  if (!card.set || !card.collector_number) return
  primeScryfallJson(printingUrl({ setCode: card.set, cardNumber: card.collector_number }, lang), card, { persist: true })
}

function foldName(name: string): string {
  return name.normalize('NFD').replace(/\p{M}+/gu, '').replace(/[’']/g, "'").trim().toLowerCase()
}

function namesOf(card: ScryfallCardJson): string[] {
  const names = [card.name ?? '', ...(card.name ?? '').split(' // ')]
  for (const face of card.card_faces ?? []) names.push(face.name ?? '')
  return names.filter(Boolean).map(foldName)
}

/**
 * The names a printing shows instead of the card's own: the whole card, each face and both faces as
 * "A // B". An English printing with a `printed_name` is one too (Through the Omenpaths).
 */
function alternateNamesOf(card: ScryfallCardJson): string[] {
  const faces = (card.card_faces ?? []).map((face) => face.flavor_name ?? '').filter(Boolean)
  const printed = card.lang === 'en' ? card.printed_name ?? '' : ''
  return [card.flavor_name ?? '', printed, faces.join(' // '), ...faces].filter(Boolean).map(foldName)
}

/** Whether `name` is the card's own name, in full or one of its faces. */
export function isCardName(card: ScryfallCardJson, name: string): boolean {
  return namesOf(card).includes(foldName(name))
}

/** The card's own name. A reversible card, the same card on both sides, is "A // A" on Scryfall and "A" everywhere else. */
function ownNameOf(card: ScryfallCardJson): string {
  const [front, back] = (card.name ?? '').split(' // ')
  return front === back ? front : card.name ?? ''
}

/** The collection finds a split or double-faced card by its first face, not by its full "A // B" name. */
function collectionName(name: string): string {
  return name.split(' // ')[0].trim()
}

function requestKey(req: NamedCardRequest): string {
  return `${foldName(req.name)}|${(req.setCode ?? '').toLowerCase()}`
}

/**
 * Asks Scryfall about many cards by name (and set) with /cards/collection, 75
 * per request, and stores each answer under the URL of its single exact-name
 * lookup (and of its printing), so the per-card lookups that follow are served
 * from the cache. Cards already cached are not asked again. The collection does
 * not know alternate names (`flavor_name`), so what it reports in `not_found`
 * is asked again as one (DCK-35), and remembered as a 404 if it is not one
 * either; a card Scryfall did not answer, or whose answer cannot be matched to
 * it by name, is left uncached for its own lookup. Never throws.
 */
export async function primeCardsByName(requests: NamedCardRequest[], opts: { urgent?: boolean; signal?: AbortSignal } = {}): Promise<void> {
  const pending: NamedCardRequest[] = []
  const seen = new Set<string>()
  for (const req of requests) {
    const key = requestKey(req)
    if (!req.name || seen.has(key)) continue
    seen.add(key)
    if ((await scryfallCachedJson(namedCardUrl(req.name, req.setCode), { persist: true })) === undefined) pending.push(req)
  }
  const unknown: string[] = []
  for (let at = 0; at < pending.length; at += COLLECTION_BATCH_SIZE) {
    if (opts.signal?.aborted) return
    const batch = pending.slice(at, at + COLLECTION_BATCH_SIZE)
    const body = await askCollection(batch.map((r) => {
      const name = collectionName(r.name)
      return r.setCode ? { name, set: r.setCode.toLowerCase() } : { name }
    }), opts).catch(() => null)
    if (!body) continue
    const notFound = new Set((body.not_found ?? []).map((id) => requestKey({ name: id.name ?? '', setCode: id.set })))
    const cards = body.data ?? []
    for (const req of batch) {
      const url = namedCardUrl(req.name, req.setCode)
      if (notFound.has(requestKey({ name: collectionName(req.name), setCode: req.setCode }))) {
        if (req.setCode) primeScryfallJson(url, null)
        else unknown.push(req.name)
        continue
      }
      const wanted = foldName(req.name)
      const set = req.setCode?.toLowerCase()
      const card = cards.find((c) => namesOf(c).includes(wanted) && (!set || c.set === set))
      if (!card) continue
      primeScryfallJson(url, card, { persist: true })
      primePrinting(card)
    }
  }
  await primeAlternateNames(unknown, opts)
}

/** Past about 1,000 characters Scryfall cuts a search short, and refuses what is left of it. */
const MAX_QUERY_LENGTH = 900

/** Splits `items`, in order, into batches as long as `fits` lets them be. */
function inBatches<T>(items: T[], fits: (batch: T[]) => boolean): T[][] {
  const batches: T[][] = []
  for (const item of items) {
    const last = batches.at(-1)
    if (last && fits([...last, item])) last.push(item)
    else batches.push([item])
  }
  return batches
}

interface CardListJson {
  data?: ScryfallCardJson[]
  has_more?: boolean
}

/** Every two-faced card with alternate names, about twenty: a search never matches the name of one face alone. */
const TWO_FACED = '(is:flavor_name is:dfc)'

function alternateNamesQuery(names: string[]): string {
  return `(${[...names.map((name) => `!"${collectionName(name)}"`), TWO_FACED].join(' or ')})`
}

/** URL of the search for every printing that may show one of `names`: an exact name matches alternate names too. */
function alternateNamesUrl(names: string[]): string {
  return `https://api.scryfall.com/cards/search?q=${encodeURIComponent(alternateNamesQuery(names))}&unique=prints`
}

/** The printings that may show one of `names`, paper ones first; null when Scryfall did not answer in full. */
async function searchAlternateNames(names: string[], opts: CollectionOptions): Promise<ScryfallCardJson[] | null> {
  const res = await scryfallFetch(alternateNamesUrl(names), opts)
  if (res.status === 404) return []
  if (!res.ok) return null
  const body = (await res.json()) as CardListJson
  if (body.has_more) return null
  const digital = (card: ScryfallCardJson) => Number(!!card.games && !card.games.includes('paper'))
  return (body.data ?? []).sort((a, b) => digital(a) - digital(b))
}

/**
 * Asks which of `names` are alternate names, as many per search as fit, and stores each answer under
 * the URL of its exact-name lookup and the list of its printings under the URL of its own search.
 * Only for names that are no card's own.
 */
async function primeAlternateNames(names: string[], opts: CollectionOptions): Promise<void> {
  // no alternate name has a double quote, and it would end the quoted name of the search
  for (const name of names) if (name.includes('"')) primeScryfallJson(namedCardUrl(name), null)
  const askable = names.filter((name) => !name.includes('"'))
  for (const batch of inBatches(askable, (some) => alternateNamesQuery(some).length <= MAX_QUERY_LENGTH)) {
    if (opts.signal?.aborted) return
    const cards = await searchAlternateNames(batch, opts).catch(() => null)
    if (!cards) continue
    for (const name of batch) {
      const shown = cards.filter((card) => alternateNamesOf(card).includes(foldName(name)))
      for (const card of shown) primePrinting(card)
      primeScryfallJson(namedCardUrl(name), shown[0] ?? null, { persist: true })
      if (shown.length > 0) primeScryfallJson(alternateNamesUrl([name]), { data: shown }, { persist: true })
    }
  }
}

export interface AlternateName {
  cardName: string
  /** The printings that show the alternate name. */
  printings: { setCode: string; cardNumber: string }[]
}

/**
 * DCK-35: which of `names` are the alternate printed name of another card, keyed by the name as
 * given. A card's own name is never one. `unanswered` are the names Scryfall did not answer for.
 */
export async function findAlternateNames(
  names: string[],
  opts: { urgent?: boolean; signal?: AbortSignal } = {},
): Promise<{ found: Map<string, AlternateName>; unanswered: string[] }> {
  const wanted = [...new Set(names.filter(Boolean))]
  await primeCardsByName(wanted.map((name) => ({ name })), opts)
  const cards = new Map<string, ScryfallCardJson>()
  const unanswered: string[] = []
  const unlisted: string[] = []
  for (const name of wanted) {
    const card = await scryfallCachedJson<ScryfallCardJson>(namedCardUrl(name), { persist: true })
    if (card === undefined) unanswered.push(name)
    if (!card || isCardName(card, name) || !alternateNamesOf(card).includes(foldName(name))) continue
    cards.set(name, card)
    if ((await scryfallCachedJson(alternateNamesUrl([name]), { persist: true })) === undefined) unlisted.push(name)
  }
  await primeAlternateNames(unlisted, opts)
  const found = new Map<string, AlternateName>()
  for (const [name, card] of cards) {
    const list = await scryfallCachedJson<CardListJson>(alternateNamesUrl([name]), { persist: true })
    const printings = (list?.data ?? [card]).flatMap((c) =>
      c.set && c.collector_number ? [{ setCode: c.set.toUpperCase(), cardNumber: c.collector_number }] : [])
    found.set(name, { cardName: ownNameOf(card), printings })
  }
  return { found, unanswered }
}

export type PrintingRef = Required<Omit<CardRef, 'cardName'>>

export interface PrimePrintingsOptions extends CollectionOptions {
  /** Card language to bring along with English; English alone by default. */
  lang?: string
  /** Fewer unknown printings than this are left for their own lookups, which are faster. */
  atLeast?: number
  /** Called as each request ends, with the `printingUrl` of the cards it asked for. */
  onBatchEnd?: (urls: Set<string>) => void
}

/** Two languages of each card in one page of a search, which holds 175; more cards take longer to answer. */
const SEARCH_BATCH_SIZE = 45

/** No parentheses around each card: Scryfall refuses a search with more than 20 nested conditions. */
function printingsQuery(refs: PrintingRef[], lang: string): string {
  const cards = refs.map(({ setCode, cardNumber }) =>
    `e:${setCode.toLowerCase()} cn:${/^[\w-]+$/.test(cardNumber) ? cardNumber : `"${cardNumber}"`}`)
  return `(lang:${lang} or lang:en) (${cards.join(' or ')})`
}

async function primeFromCollection(batch: PrintingRef[], request: CollectionOptions): Promise<void> {
  const body = await askCollection(batch.map((ref) => ({ set: ref.setCode.toLowerCase(), collector_number: ref.cardNumber })), request)
  for (const card of body?.data ?? []) primePrinting(card)
}

/**
 * The collection only has the English cards, so another language is searched for, with English in the
 * same answer: a card that came in English alone has no translation, and is remembered as such.
 */
async function primeFromSearch(batch: PrintingRef[], lang: string, request: CollectionOptions): Promise<void> {
  const res = await scryfallFetch(`https://api.scryfall.com/cards/search?q=${encodeURIComponent(printingsQuery(batch, lang))}&unique=prints`, request)
  if (!res.ok) return
  const { data = [], has_more } = (await res.json()) as CardListJson
  const came = new Set<string>()
  for (const card of data) {
    const cardLang = card.lang === 'en' ? undefined : card.lang
    primePrinting(card, cardLang)
    came.add(printingUrl({ setCode: card.set ?? '', cardNumber: card.collector_number ?? '' }, cardLang))
  }
  if (has_more) return
  for (const ref of batch) {
    if (came.has(printingUrl(ref)) && !came.has(printingUrl(ref, lang))) primeScryfallJson(printingUrl(ref, lang), null)
  }
}

/** Token sets are the only ones written in lower case (`tgrn`), and they have no translations; `TDM` is a real set. */
export function isTokenSet(setCode: string): boolean {
  return /^t[a-z0-9]+$/.test(setCode)
}

/** Whether drawing a printing in `lang` still needs an answer: the translation, or English when it has no picture. */
async function isUnknown(ref: PrintingRef, lang: string | undefined): Promise<boolean> {
  const translated = lang && !isTokenSet(ref.setCode) ? await scryfallCachedJson<ScryfallCardJson>(printingUrl(ref, lang), { persist: true }) : null
  if (translated !== null && !lacksOwnPicture(translated)) return translated === undefined
  return (await scryfallCachedJson(printingUrl(ref), { persist: true })) === undefined
}

/**
 * CRD-12: asks Scryfall about many printings by set and number, 75 per request in English and 45 with
 * a second language, and stores each answer under the URL of its single lookup. Printings already
 * cached are not asked again, and one that is not found is left to its own lookup. Rejects with
 * ScryfallUnavailableError when the network failed; a refused or unanswered batch is not an error,
 * its cards are just not cached.
 */
export async function primeCardsByPrinting(refs: PrintingRef[], opts: PrimePrintingsOptions = {}): Promise<void> {
  const { atLeast = 1, onBatchEnd, lang: cardLang, ...request } = opts
  const lang = cardLang === 'en' ? undefined : cardLang
  const unique = [...new Map(refs.map((ref) => [printingUrl(ref), ref])).values()]
  const unknown = await Promise.all(unique.map((ref) => isUnknown(ref, lang)))
  const pending = unique.filter((_ref, i) => unknown[i])
  if (pending.length < atLeast) return
  const batches = inBatches(pending, (batch) => lang
    ? batch.length <= SEARCH_BATCH_SIZE && printingsQuery(batch, lang).length <= MAX_QUERY_LENGTH
    : batch.length <= COLLECTION_BATCH_SIZE)
  await Promise.all(batches.map(async (batch) => {
    try {
      await (lang ? primeFromSearch(batch, lang, request) : primeFromCollection(batch, request))
    } catch (err) {
      if (err instanceof TypeError) throw new ScryfallUnavailableError(COLLECTION_URL)
    }
    onBatchEnd?.(new Set(batch.map((ref) => printingUrl(ref))))
  }))
}

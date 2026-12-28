import type { Deck, DeckCard } from '../lobby/decks'
import type { CardStripMeta } from './ArenaCardStrip'
import { fetchCardJson, hasPrinting, namedCardUrl, primeCardsByName, type ScryfallCardJson } from '../cards/scryfallCards'
import { ScryfallUnavailableError, scryfallCachedJson, scryfallJson } from '../cards/scryfallClient'
import { alternateNameFixes, applyRealNames, type RenamedCard } from './alternateNames'
import { stripMetaFromJson } from './deckCardOps'
import { foldCardName, type DeckFix } from './deckIssues'
import { FORMAT_CONFIGS } from './formatRules'
import type { DeckFormat, DeckV2 } from './types'
import { xmagePrintingsFor, type XmagePrinting } from './xmageCatalog'

export type PrintingStrategy = 'default' | 'oldest' | 'set' | 'keep'

export interface ResolveOptions {
  strategy: PrintingStrategy
  setCode?: string
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}

export interface ResolveResult {
  cards: DeckCard[]
  sideboard: DeckCard[]
  commanders?: DeckCard[]
  metaByName: Map<string, CardStripMeta>
  printingsByName: Map<string, { setCode: string; cardNumber: string }>
  resolved: number
  fellBack: string[]
  unresolved: string[]
  /** Cards Scryfall did not answer for (throttled or offline): unknown, not missing. */
  unanswered: string[]
  /** Cards the list named by the alternate name of a reskin, now under their own (DCK-35). */
  renamed: RenamedCard[]
  nameFixes: DeckFix[]
}

type DeckLike = Pick<Deck, 'cards' | 'sideboard' | 'commanders'> & Pick<DeckV2, 'commanderCard' | 'partnerCard'>

const COMMANDER_FORMATS: DeckFormat[] = ['Commander', 'FreeformCommander', 'Brawl', 'Oathbreaker', 'PennyDreadfulCommander']

export function suggestFormat(deck: DeckLike): DeckFormat {
  const main = deck.cards.reduce((s, c) => s + c.amount, 0)
  const side = deck.sideboard.reduce((s, c) => s + c.amount, 0)
  if ((deck.commanders?.length ?? 0) > 0) return 'Commander'
  if (main >= 99) return 'Commander'
  if (main + side === 100) return 'Commander'
  if (main >= 60 && side <= 15) return 'Standard'
  return 'Freeform'
}

export function isCommanderDeckFormat(format: DeckFormat): boolean {
  return COMMANDER_FORMATS.includes(format) || !!FORMAT_CONFIGS[format]?.hasCommander
}

function needsPrinting(c: DeckCard): boolean {
  return !hasPrinting(c)
}

function everyCardOf(deck: DeckLike): DeckCard[] {
  return [
    ...deck.cards,
    ...deck.sideboard,
    ...(deck.commanders ?? []),
    ...(deck.commanderCard ? [deck.commanderCard] : []),
    ...(deck.partnerCard ? [deck.partnerCard] : []),
  ]
}

export function countUnresolved(deck: DeckLike): number {
  const names = new Set<string>()
  for (const c of everyCardOf(deck)) {
    if (needsPrinting(c)) names.add(c.cardName.toLowerCase())
  }
  return names.size
}

const NAMED = 'https://api.scryfall.com/cards/named'

async function lookupPrinting(
  name: string,
  strategy: PrintingStrategy,
  setCode: string | undefined,
): Promise<{ json: ScryfallCardJson | null; fellBack: boolean }> {
  const opts = { persist: true, urgent: true, rejectOnFailure: true }
  if (strategy === 'oldest') {
    const q = encodeURIComponent(`!"${name}" game:paper`)
    const res = await scryfallJson<{ data?: ScryfallCardJson[] }>(
      `https://api.scryfall.com/cards/search?q=${q}&unique=prints&order=released&dir=asc`,
      { urgent: true, rejectOnFailure: true },
    )
    const first = res?.data?.[0]
    if (first) return { json: first, fellBack: false }
  } else if (strategy === 'set' && setCode) {
    const json = await scryfallJson<ScryfallCardJson>(namedCardUrl(name, setCode), opts)
    if (json) return { json, fellBack: false }
    const dflt = await fetchCardJson({ cardName: name }, { urgent: true, rejectOnFailure: true })
    return { json: dflt, fellBack: !!dflt }
  }
  const exact = await fetchCardJson({ cardName: name }, { urgent: true, rejectOnFailure: true })
  if (exact) return { json: exact, fellBack: strategy !== 'default' }
  const fuzzy = await scryfallJson<ScryfallCardJson>(`${NAMED}?fuzzy=${encodeURIComponent(name)}`, opts)
  return { json: fuzzy, fellBack: !!fuzzy }
}

/**
 * Warms the cache of the exact-name lookups the per-card pass will make, with
 * a few /cards/collection requests instead of one rate-limited request per
 * card. For a set, the cards missing from it are then asked by name alone.
 */
async function primeLeftovers(names: string[], opts: ResolveOptions): Promise<void> {
  if (names.length === 0 || opts.strategy === 'oldest') return
  const batch = { urgent: true, signal: opts.signal }
  if (opts.strategy === 'set' && opts.setCode) {
    const setCode = opts.setCode
    await primeCardsByName(names.map((name) => ({ name, setCode })), batch)
    const missing: string[] = []
    for (const name of names) {
      if ((await scryfallCachedJson(namedCardUrl(name, setCode), { persist: true })) === null) missing.push(name)
    }
    await primeCardsByName(missing.map((name) => ({ name })), batch)
    return
  }
  await primeCardsByName(names.map((name) => ({ name })), batch)
}

function mergeDuplicates(cards: DeckCard[]): DeckCard[] {
  const out: DeckCard[] = []
  const index = new Map<string, number>()
  for (const c of cards) {
    const key = `${c.setCode}:${c.cardNumber}:${foldCardName(c.cardName)}`
    const at = index.get(key)
    if (at === undefined) {
      index.set(key, out.length)
      out.push({ ...c })
    } else {
      out[at] = { ...out[at], amount: out[at].amount + c.amount }
    }
  }
  return out
}

export function applyPrintingsByName(
  deck: DeckLike,
  printings: Map<string, { setCode: string; cardNumber: string }>,
): { cards: DeckCard[]; sideboard: DeckCard[]; commanders?: DeckCard[]; commanderCard?: DeckCard; partnerCard?: DeckCard } {
  const apply = (c: DeckCard): DeckCard => {
    if (!needsPrinting(c)) return c
    const p = printings.get(c.cardName.toLowerCase())
    return p ? { ...c, ...p } : c
  }
  return {
    cards: mergeDuplicates(deck.cards.map(apply)),
    sideboard: mergeDuplicates(deck.sideboard.map(apply)),
    commanders: deck.commanders?.map(apply),
    commanderCard: deck.commanderCard ? apply(deck.commanderCard) : undefined,
    partnerCard: deck.partnerCard ? apply(deck.partnerCard) : undefined,
  }
}

/** One entry per card name, a printed one when the deck has it. */
function representatives(deck: DeckLike): Map<string, DeckCard> {
  const reps = new Map<string, DeckCard>()
  for (const c of everyCardOf(deck)) {
    const key = c.cardName.toLowerCase()
    const prev = reps.get(key)
    if (!prev || (needsPrinting(prev) && !needsPrinting(c))) reps.set(key, c)
  }
  return reps
}

export async function resolveDeckPrintings(listed: DeckLike, opts: ResolveOptions): Promise<ResolveResult> {
  opts.onProgress?.(0, representatives(listed).size)
  // La impresión la decide XMage (mismas funciones que sus importadores), así
  // el mazo importado solo lleva impresiones que el servidor conoce. Scryfall
  // queda para la meta (imagen, tipos, legalidades) y como respaldo sin proxy
  // o para cartas que XMage no tiene (validateDeck las marcará UNIMPLEMENTED).
  const toResolve = [...representatives(listed).values()].filter((c) => needsPrinting(c)).map((c) => c.cardName)
  const fromXmage: Map<string, XmagePrinting> | null =
    opts.strategy === 'keep' || toResolve.length === 0 || opts.signal?.aborted
      ? null
      : await xmagePrintingsFor(toResolve, opts.strategy, opts.setCode)

  // after it, because it already told which of those names XMage does not have
  const names = await alternateNameFixes(listed, {
    strategy: opts.strategy === 'keep' ? undefined : opts.strategy,
    setCode: opts.setCode,
    signal: opts.signal,
  })
  const deck = applyRealNames(listed, names.fixes)
  const reps = representatives(deck)
  const unprinted = new Set(everyCardOf(deck).filter(needsPrinting).map((c) => c.cardName.toLowerCase()))
  const total = reps.size
  let done = 0
  opts.onProgress?.(0, total)

  const printings = new Map<string, { setCode: string; cardNumber: string }>()
  const metaByName = new Map<string, CardStripMeta>()
  const fellBack: string[] = []
  const unresolved: string[] = []
  const unanswered = new Set(names.unknown)

  const byName = [...reps.values()]
    .filter((c) => needsPrinting(c) && (opts.strategy === 'keep' || !fromXmage?.has(c.cardName.toLowerCase())))
    .map((c) => c.cardName)
  // those Scryfall did not answer for as a batch a moment ago go straight to their own lookups
  const askable = opts.strategy === 'set' ? byName : byName.filter((name) => !names.unanswered.includes(name))
  if (!opts.signal?.aborted) await primeLeftovers(askable, opts)

  await Promise.all(
    [...reps].map(async ([key, rep]) => {
      const name = rep.cardName
      try {
        if (opts.signal?.aborted) return
        if (!needsPrinting(rep) || opts.strategy === 'keep') {
          // the same card may also be listed without a printing: it gets this one
          if (opts.strategy !== 'keep' && unprinted.has(key)) printings.set(key, { setCode: rep.setCode, cardNumber: rep.cardNumber })
          const json = await fetchCardJson(rep, { fallbackToName: true, urgent: true })
          if (json) metaByName.set(key, stripMetaFromJson(json))
          return
        }
        const xm = fromXmage?.get(key)
        if (xm) {
          printings.set(key, { setCode: xm.setCode, cardNumber: xm.cardNumber })
          const json = await fetchCardJson({ cardName: name, setCode: xm.setCode, cardNumber: xm.cardNumber }, { fallbackToName: true, urgent: true })
          if (json) metaByName.set(key, stripMetaFromJson(json))
          if (opts.strategy === 'set' && opts.setCode && xm.setCode.toUpperCase() !== opts.setCode.toUpperCase()) fellBack.push(name)
          return
        }
        const { json, fellBack: fb } = await lookupPrinting(name, opts.strategy, opts.setCode)
        if (json?.set && json.collector_number) {
          printings.set(key, { setCode: json.set.toUpperCase(), cardNumber: json.collector_number })
          metaByName.set(key, stripMetaFromJson(json))
          if (fb) fellBack.push(name)
        } else {
          unresolved.push(name)
        }
      } catch (err) {
        if (!needsPrinting(rep)) return
        if (err instanceof ScryfallUnavailableError) unanswered.add(name)
        else unresolved.push(name)
      } finally {
        done += 1
        opts.onProgress?.(done, total)
      }
    }),
  )

  return {
    ...applyPrintingsByName(deck, printings),
    metaByName,
    printingsByName: printings,
    resolved: printings.size + names.fixes.filter((f) => !hasPrinting(f.from) && hasPrinting(f.to)).length,
    fellBack: fellBack.sort(),
    unresolved: unresolved.sort(),
    unanswered: [...unanswered].sort(),
    renamed: names.renamed,
    nameFixes: names.fixes,
  }
}

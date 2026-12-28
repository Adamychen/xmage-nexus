import type { DeckCard } from '../lobby/decks'
import { scryfallCachedJson } from '../cards/scryfallClient'
import { findAlternateNames, hasPrinting, isCardName, printingUrl, type AlternateName, type ScryfallCardJson } from '../cards/scryfallCards'
import { deckCardKey } from './deckCardOps'
import { applySuggestions, foldCardName, isSamePrinting, type DeckFix, type DeckLike } from './deckIssues'
import type { StoredStackPiles } from './stackPiles'
import { xmageImplemented, xmagePrintingsByName, xmagePrintingsFor, type XmageStrategy } from './xmageCatalog'

/**
 * Cards listed by the name a reskin shows (Secret Lair, crossovers) instead of the card's own
 * (DCK-35). XMage only knows the card's own name, so a deck has to be renamed before it gets there.
 */

type Printing = { setCode: string; cardNumber: string }
type NamedDeck = Pick<DeckLike, 'cards' | 'sideboard' | 'commanders'> & {
  commanderCard?: DeckCard | null
  partnerCard?: DeckCard | null
  coverCard?: DeckCard | null
}

export interface RenamedCard {
  from: string
  to: string
}

export interface AlternateNameFixes {
  fixes: DeckFix[]
  renamed: RenamedCard[]
  /** Names Scryfall did not answer for. */
  unanswered: string[]
  /** Those of them XMage does not have either: unknown, not missing. */
  unknown: string[]
}

export interface PlacingOptions {
  /** Printing to look for when XMage has the card but none of its reskins; without one, none is chosen. */
  strategy?: XmageStrategy
  setCode?: string
  signal?: AbortSignal
}

function everyEntryOf(deck: NamedDeck): DeckCard[] {
  const slots = [deck.commanderCard, deck.partnerCard, deck.coverCard].filter((c): c is DeckCard => !!c)
  const entries = new Map<string, DeckCard>()
  for (const c of [...deck.cards, ...deck.sideboard, ...(deck.commanders ?? []), ...slots]) entries.set(deckCardKey(c), c)
  return [...entries.values()]
}

/** Whether the listed printing is already known to be a card of that name, without asking anyone. */
async function isKnownByPrinting(card: DeckCard): Promise<boolean> {
  if (!hasPrinting(card)) return false
  const json = await scryfallCachedJson<ScryfallCardJson>(printingUrl(card), { persist: true })
  return !!json && isCardName(json, card.cardName)
}

const plainNumber = (cardNumber: string) => cardNumber.replace(/[★*]/g, '').trim().toLowerCase()

function isIn(printings: Printing[], p: Printing): boolean {
  return printings.some((o) =>
    o.setCode.toUpperCase() === p.setCode.toUpperCase() && plainNumber(o.cardNumber) === plainNumber(p.cardNumber))
}

/** The listed printing, or the reskin the name stands for; null when XMage has the card but not that art. */
function reskinPrinting(listed: DeckCard, alternate: AlternateName, implemented: Printing[] | undefined): Printing | null {
  const own = hasPrinting(listed) ? listed : null
  if (!implemented?.length) return own ?? alternate.printings[0] ?? null
  if (own && isIn(implemented, own)) return own
  return alternate.printings.find((p) => isIn(implemented, p)) ?? own
}

/** The renames `deck` needs so every card goes by its own name, keeping the art the player listed. */
export async function alternateNameFixes(deck: NamedDeck, opts: PlacingOptions = {}): Promise<AlternateNameFixes> {
  const entries = everyEntryOf(deck)
  const implemented = await xmageImplemented(entries.map((c) => c.cardName))
  const suspects: DeckCard[] = []
  for (const c of entries) {
    // a name XMage has is a real card: it wins over an equal alternate name
    if (implemented ? implemented.get(foldCase(c.cardName)) === false : !(await isKnownByPrinting(c))) suspects.push(c)
  }
  const { found, unanswered } = await findAlternateNames(suspects.map((c) => c.cardName), { urgent: true, signal: opts.signal })
  const listed = suspects.flatMap((card) => {
    const alternate = found.get(card.cardName)
    return alternate ? [{ card, alternate }] : []
  })
  const names = [...new Set(listed.map((l) => l.alternate.cardName))]
  const byName = await xmagePrintingsByName(names)
  const placed = listed.map((l) => ({
    ...l,
    printing: reskinPrinting(l.card, l.alternate, byName?.get(foldCase(l.alternate.cardName))),
  }))
  const unplaced = opts.strategy ? placed.filter((p) => !p.printing).map((p) => p.alternate.cardName) : []
  const chosen = await xmagePrintingsFor(unplaced, opts.strategy, opts.setCode)

  const fixes = placed.map(({ card, alternate, printing }): DeckFix => {
    const to = printing ?? chosen?.get(foldCase(alternate.cardName)) ?? { setCode: '', cardNumber: '' }
    return {
      from: { cardName: card.cardName, setCode: card.setCode, cardNumber: card.cardNumber },
      to: { cardName: alternate.cardName, setCode: to.setCode, cardNumber: to.cardNumber },
    }
  })
  const renamed = new Map(fixes.map((f) => [foldCardName(f.from.cardName), { from: f.from.cardName, to: f.to.cardName }]))
  return {
    fixes,
    renamed: [...renamed.values()].sort((a, b) => a.from.localeCompare(b.from)),
    unanswered,
    unknown: implemented ? unanswered : [],
  }
}

/** Key of the XMage catalog answers. */
function foldCase(name: string): string {
  return name.trim().toLowerCase()
}

function fixFor(card: DeckCard, fixes: DeckFix[]): DeckFix | undefined {
  return fixes.find((f) => isSamePrinting(card, f.from))
}

/** Renames the cards and adds the copies of those the list already had under their own name. */
function renameIn(cards: DeckCard[], fixes: DeckFix[]): DeckCard[] {
  const out: DeckCard[] = []
  for (const listed of cards) {
    const card = { ...listed, ...fixFor(listed, fixes)?.to }
    const twin = fixes.some((f) => isSamePrinting(f.to, card)) ? out.findIndex((o) => isSamePrinting(o, card)) : -1
    if (twin >= 0) out[twin] = { ...out[twin], amount: out[twin].amount + card.amount }
    else out.push(card)
  }
  return out
}

/** Piles are assigned by printing and name, so a renamed card has to take its place in them along. */
function renameInPiles(stackPiles: StoredStackPiles, cards: DeckCard[], fixes: DeckFix[]): StoredStackPiles {
  const assign = { ...stackPiles.assign }
  for (const card of cards) {
    const fix = fixFor(card, fixes)
    const from = deckCardKey(card)
    const moved = assign[from]
    if (!fix || moved === undefined) continue
    delete assign[from]
    const to = deckCardKey({ ...card, ...fix.to })
    const there = assign[to]
    if (there === undefined) assign[to] = moved
    else if (typeof there !== 'string' && typeof moved !== 'string') {
      const sum = { ...there }
      for (const [pile, copies] of Object.entries(moved)) sum[pile] = (sum[pile] ?? 0) + copies
      assign[to] = sum
    }
  }
  return { ...stackPiles, assign }
}

/** Applies the renames everywhere a deck names a card: lists, commander slots, cover and piles. */
export function applyRealNames<D extends { cards: DeckCard[]; sideboard: DeckCard[]; stackPiles?: StoredStackPiles }>(
  deck: D,
  fixes: DeckFix[],
): D {
  if (fixes.length === 0) return deck
  const next: D = {
    ...applySuggestions(deck, fixes),
    cards: renameIn(deck.cards, fixes),
    sideboard: renameIn(deck.sideboard, fixes),
  }
  if (deck.stackPiles) next.stackPiles = renameInPiles(deck.stackPiles, deck.cards, fixes)
  return next
}

/** Longest a deck waits for its names on the way in; past it, it goes on as written and is renamed when it is next used. */
const NAMES_TIMEOUT_MS = 6000

/** `alternateNameFixes` for a flow that must go on: bounded in time, and no fixes when anything fails. */
export async function boundedNameFixes(deck: NamedDeck, timeoutMs = NAMES_TIMEOUT_MS): Promise<DeckFix[]> {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<DeckFix[]>((resolve) => {
    timer = setTimeout(() => {
      controller.abort()
      resolve([])
    }, timeoutMs)
  })
  const fixes = alternateNameFixes(deck, { strategy: 'default', signal: controller.signal }).then((r) => r.fixes, () => [])
  try {
    return await Promise.race([fixes, late])
  } finally {
    clearTimeout(timer)
  }
}

/** The deck with every card under its own name, as far as it can be told in time. */
export async function withRealCardNames<D extends NamedDeck & { cards: DeckCard[]; sideboard: DeckCard[]; stackPiles?: StoredStackPiles }>(
  deck: D,
): Promise<D> {
  return applyRealNames(deck, await boundedNameFixes(deck))
}

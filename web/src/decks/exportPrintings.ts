import { withPreferredPrinting } from '../cards/artPreferences'
import type { DeckCard } from '../lobby/decks'
import { deckCardKey } from './deckCardOps'
import type { ExportDeck } from './parseDck'
import { normalizeStackPiles, reconcileStackPiles, type DeckStackPiles, type PileCopies } from './stackPiles'

type PrintingOf = (card: DeckCard) => DeckCard

function mergeSamePrinting(cards: DeckCard[]): DeckCard[] {
  const merged = new Map<string, DeckCard>()
  for (const card of cards) {
    const key = deckCardKey(card)
    const same = merged.get(key)
    if (same) same.amount += card.amount
    else merged.set(key, { ...card })
  }
  return [...merged.values()]
}

function movePiles(deck: ExportDeck, printingOf: PrintingOf): DeckStackPiles | undefined {
  const stored = normalizeStackPiles(deck.stackPiles, deck.cards)
  if (!stored) return undefined
  const { piles, assign: before } = reconcileStackPiles(stored, deck.cards)
  const keys = new Map(deck.cards.map((card) => [deckCardKey(card), deckCardKey(printingOf(card))]))
  const assign: Record<string, PileCopies> = {}
  for (const [oldKey, newKey] of keys) {
    const counts = (assign[newKey] ??= {})
    for (const [pile, copies] of Object.entries(before[oldKey] ?? {})) counts[pile] = (counts[pile] ?? 0) + copies
  }
  return { piles, assign }
}

function mapPrintings(deck: ExportDeck, printingOf: PrintingOf): ExportDeck {
  return {
    ...deck,
    cards: mergeSamePrinting(deck.cards.map(printingOf)),
    sideboard: mergeSamePrinting(deck.sideboard.map(printingOf)),
    commanderCard: deck.commanderCard && printingOf(deck.commanderCard),
    partnerCard: deck.partnerCard && printingOf(deck.partnerCard),
    stackPiles: movePiles(deck, printingOf),
  }
}

export function withChosenPrintings(deck: ExportDeck): ExportDeck {
  return mapPrintings(deck, withPreferredPrinting)
}

export function withoutPrintings(deck: ExportDeck): ExportDeck {
  return mapPrintings(deck, (card) => ({ ...card, setCode: '', cardNumber: '' }))
}

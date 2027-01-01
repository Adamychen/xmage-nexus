import type { MetaDeckItem } from './metaDeckCatalog'
import { BURN, KRENKO, MONO_WHITE_HUMANS } from './starterDeckCatalog'
import { cloneDeckForEdit } from './cloneDeck'
import { getDeckStorage } from './storage'
import type { DeckFormat, DeckV2 } from './types'

const STARTER_DECKS = [BURN, MONO_WHITE_HUMANS, KRENKO]

export const STARTER_DECK_IDS = STARTER_DECKS.map((d) => d.id)

const VALIDATED_FORMAT: Partial<Record<string, DeckFormat>> = { 'meta-pio-mono-white-humans': 'Modern' }

export function starterDeckItems(): MetaDeckItem[] {
  return STARTER_DECKS
}

export async function addStarterDecks(): Promise<DeckV2[]> {
  const storage = getDeckStorage()
  const decks = starterDeckItems().map((item) => {
    const deck = { ...cloneDeckForEdit(item), format: VALIDATED_FORMAT[item.id] ?? item.format }
    return item.format === 'Commander' ? { ...deck, commanderCard: item.cards[0] } : deck
  })
  for (const deck of decks) await storage.put(deck)
  return decks
}

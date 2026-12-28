import { beforeEach, describe, expect, it } from 'vitest'
import type { DeckCard } from '../lobby/decks'
import { resetCardArtPreferences, setCardArtPreference } from '../cards/artPreferences'
import { deckExportText } from './exportDeckFile'
import { parseAnyDeck } from './parseDck'
import type { DeckV2 } from './types'

const card = (cardName: string, setCode: string, cardNumber: string, amount = 1): DeckCard => ({ cardName, setCode, cardNumber, amount })

function deckOf(partial: Partial<DeckV2>): DeckV2 {
  return { id: 'd', name: 'Prints', format: 'Modern', colors: [], cards: [], sideboard: [], createdAt: 0, updatedAt: 0, source: 'custom', ...partial }
}

const nameless = (cards: DeckCard[]) => cards.map((c) => [c.cardName, c.amount])

const mixed = deckOf({
  cards: [
    card('Lightning Bolt', 'M10', '146', 4),
    card('Lim-Dûl\'s Vault', 'ALL', '107', 2),
    card('Fire // Ice', 'MH2', '290', 3),
    card('Ugin, the Ineffable', 'WAR', '2*'),
  ],
  sideboard: [card('Pyroblast', 'ICE', '213', 2), card('Lightning Bolt', 'M10', '146', 1)],
})

beforeEach(() => resetCardArtPreferences())

describe('export with the chosen printings', () => {
  it.each(['dck', 'arena'] as const)('DCK-36: %s and back gives the same deck with the chosen printings', (kind) => {
    setCardArtPreference('Lightning Bolt', 'LEA', '161', true)
    setCardArtPreference('Fire // Ice', 'APC', '128', true)
    setCardArtPreference('Lim-Dûl\'s Vault', 'ME1', '156', true)
    const back = parseAnyDeck(deckExportText(mixed, kind))!

    expect(back.cards).toEqual([
      card('Lightning Bolt', 'LEA', '161', 4),
      card('Lim-Dûl\'s Vault', 'ME1', '156', 2),
      card('Fire // Ice', 'APC', '128', 3),
      card('Ugin, the Ineffable', 'WAR', '2*'),
    ])
    expect(back.sideboard).toEqual([card('Pyroblast', 'ICE', '213', 2), card('Lightning Bolt', 'LEA', '161', 1)])
  })

  it.each(['arena', 'txt', 'dek'] as const)('DCK-36: %s without printings and back gives the same names and amounts', (kind) => {
    setCardArtPreference('Lightning Bolt', 'LEA', '161', true)
    const text = deckExportText(mixed, kind, false)
    const back = parseAnyDeck(text)!

    expect(text).not.toMatch(/M10|LEA|161|MH2/)
    expect(nameless(back.cards)).toEqual(nameless(mixed.cards))
    expect(nameless(back.sideboard)).toEqual(nameless(mixed.sideboard))
  })

  it.each(['dck', 'arena'] as const)('DCK-36: %s never writes a printing the server was not confirmed to have', (kind) => {
    setCardArtPreference('Lightning Bolt', 'SLD', '1011')
    const back = parseAnyDeck(deckExportText(mixed, kind))!

    expect(back.cards).toEqual(mixed.cards)
    expect(back.sideboard).toEqual(mixed.sideboard)
  })

  it.each(['dck', 'arena'] as const)('DCK-36: %s keeps the commander and the partner, once each, with the chosen printing', (kind) => {
    const thrasios = card('Thrasios, Triton Hero', 'C16', '46')
    const tymna = card('Tymna the Weaver', 'C16', '48')
    setCardArtPreference('Thrasios, Triton Hero', '2X2', '277', true)
    const deck = deckOf({ format: 'Commander', cards: [thrasios, tymna, card('Sol Ring', 'C16', '272')], commanderCard: thrasios, partnerCard: tymna })
    const text = deckExportText(deck, kind)
    const back = parseAnyDeck(text)!

    expect(text.match(/Thrasios/g)).toHaveLength(1)
    expect(back.commanders).toEqual([card('Thrasios, Triton Hero', '2X2', '277'), tymna])
    expect(back.cards).toHaveLength(3)
  })

  it('DCK-36: without printings Arena still names the commander once', () => {
    const atraxa = card("Atraxa, Praetors' Voice", 'C16', '28')
    const text = deckExportText(deckOf({ cards: [atraxa, card('Sol Ring', 'C16', '272')], commanderCard: atraxa }), 'arena', false)

    expect(text).toBe("Deck\n1 Sol Ring\n\nCommander\n1 Atraxa, Praetors' Voice\n")
  })

  const split = deckOf({
    cards: [card('Lightning Bolt', 'M10', '146', 2), card('Mountain', 'LEA', '292', 5), card('Lightning Bolt', 'LEA', '161', 1)],
  })

  it('DCK-36: a card split between two printings keeps both lines, or one when the printing is left out or chosen for all', () => {
    expect(deckExportText(split, 'arena')).toBe('Deck\n2 Lightning Bolt (M10) 146\n5 Mountain (LEA) 292\n1 Lightning Bolt (LEA) 161\n')
    expect(deckExportText(split, 'arena', false)).toBe('Deck\n3 Lightning Bolt\n5 Mountain\n')
    expect(deckExportText(split, 'txt')).toBe('3 Lightning Bolt\n5 Mountain\n')
    setCardArtPreference('Lightning Bolt', '2XM', '117', true)
    expect(deckExportText(split, 'arena')).toBe('Deck\n3 Lightning Bolt (2XM) 117\n5 Mountain (LEA) 292\n')
  })

  it('DCK-36: the .dck piles name the cards by the printing their lines carry', () => {
    const deck = deckOf({
      ...split,
      stackPiles: {
        piles: [{ id: 'p1', label: 'Burn' }, { id: 'p2', label: 'Rest' }],
        assign: { 'M10:146:Lightning Bolt': { p1: 2 }, 'LEA:161:Lightning Bolt': { p2: 1 }, 'LEA:292:Mountain': { p2: 4, unsorted: 1 } },
      },
    })
    setCardArtPreference('Lightning Bolt', '2XM', '117', true)
    const text = deckExportText(deck, 'dck')

    expect(text).toContain('LAYOUT MAIN:(1,3)(NONE,false,50)|([2XM:117],[2XM:117])([2XM:117],[LEA:292],[LEA:292],[LEA:292],[LEA:292])([LEA:292])\n')
    expect(text).not.toMatch(/M10|LEA:161/)
    expect(parseAnyDeck(text)!.stackPiles!.assign).toEqual({
      '2XM:117:Lightning Bolt': { p1: 2, p2: 1 },
      'LEA:292:Mountain': { p2: 4, p3: 1 },
    })
  })

  it('DCK-36: exporting leaves the deck as it was', () => {
    const before = structuredClone(split)
    setCardArtPreference('Lightning Bolt', '2XM', '117', true)
    deckExportText(split, 'dck')
    deckExportText(split, 'arena', false)
    expect(split).toEqual(before)
  })
})

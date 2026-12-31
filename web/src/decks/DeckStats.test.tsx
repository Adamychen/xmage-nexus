import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DeckStatsBar, DeckStatsDetails, computeDeckNumbers, type DeckStatsProps } from './DeckStats'
import type { DeckCard } from '../lobby/decks'
import type { CardStripMeta } from './ArenaCardStrip'
import { t } from '../i18n'

const bears: DeckCard = { cardName: 'Grizzly Bears', setCode: 'M10', cardNumber: '1', amount: 2 }
const bolt: DeckCard = { cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 4 }
const sphinx: DeckCard = { cardName: 'Sphinx', setCode: 'M10', cardNumber: '2', amount: 1 }
const hybrid: DeckCard = { cardName: 'Hybrid Thing', setCode: 'M10', cardNumber: '3', amount: 2 }
const mountain: DeckCard = { cardName: 'Mountain', setCode: 'M10', cardNumber: '4', amount: 10 }
const unloaded: DeckCard = { cardName: 'Unloaded Card', setCode: 'M10', cardNumber: '5', amount: 3 }

const metas = new Map<string, CardStripMeta>([
  ['Grizzly Bears', { cmc: 2, manaCost: '{1}{G}', typeLine: 'Creature — Bear' }],
  ['Lightning Bolt', { cmc: 1, manaCost: '{R}', typeLine: 'Instant' }],
  ['Sphinx', { cmc: 7, manaCost: '{5}{U}{U}', typeLine: 'Creature — Sphinx' }],
  ['Hybrid Thing', { cmc: 2, manaCost: '{R/W}', typeLine: 'Instant' }],
  ['Mountain', { cmc: 0, manaCost: '', typeLine: 'Basic Land — Mountain', colorIdentity: ['R'] }],
])

const metaOf = (card: DeckCard) => metas.get(card.cardName)

const deck = [bears, bolt, sphinx, hybrid, mountain, unloaded]

function props(overrides: Partial<DeckStatsProps> = {}): DeckStatsProps {
  return { cards: deck, metaOf, record: null, onOpenInspector: () => {}, ...overrides }
}

describe('DeckStats', () => {
  afterEach(() => {
    cleanup()
  })

  it('DCK-10: the curve counts loaded non-land copies in buckets 0 to 5 and 6+', () => {
    expect(computeDeckNumbers(deck, metaOf).curve).toEqual([0, 4, 4, 0, 0, 0, 1])
  })

  it('DCK-10: bar heights are proportional to the largest bucket', () => {
    render(<DeckStatsDetails {...props()} />)
    const height = (title: string) => screen.getByTitle(title).querySelector('i')!.style.height
    expect(height('1: 4')).toBe('100%')
    expect(height('2: 4')).toBe('100%')
    expect(height('6+: 1')).toBe('25%')
    expect(height('0: 0')).toBe('0%')
  })

  it('DCK-10: the closed bar shows spells, lands and the average mana value', () => {
    const onToggle = vi.fn()
    const { container } = render(<DeckStatsBar {...props()} open={false} onToggle={onToggle} />)
    expect([...container.querySelectorAll('.deck-stats-line b')].map((el) => el.textContent)).toEqual(['9', '10', '2.11'])
    expect(container.querySelector('.deck-stats-details')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: t('decks', 'deck_stats') }))
    expect(onToggle).toHaveBeenCalledTimes(1)
  })

  it('DCK-10: mana symbols ignore generic mana and give hybrid symbols half to each colour', () => {
    expect(computeDeckNumbers(deck, metaOf).pips).toEqual({ W: 1, U: 2, B: 0, R: 5, G: 2 })
    expect(computeDeckNumbers([hybrid], metaOf).pips).toEqual({ W: 1, U: 0, B: 0, R: 1, G: 0 })
  })

  it('DCK-10: each colour shows its symbols beside the lands that make it', () => {
    const { container } = render(<DeckStatsDetails {...props()} />)
    const red = container.querySelector('[data-colour="R"]')!
    expect(red.querySelector('b')?.textContent).toBe('5')
    expect(red.textContent).toContain(t('decks', 'stats_n_lands', { n: 10 }))
    expect(container.querySelector('[data-colour="B"]')).toBeNull()
  })

  it('DCK-10: the games played with the deck show the win rate and the latest results', () => {
    const record = { wins: 3, losses: 1, winRate: 75, recent: ['win', 'loss', 'win', 'win'] as const }
    const { container, rerender } = render(<DeckStatsDetails {...props({ record: { ...record, recent: [...record.recent] } })} />)
    expect(container.querySelector('.deck-record b')?.textContent).toBe('75%')
    expect(container.querySelectorAll('.deck-results i')).toHaveLength(4)
    expect(container.querySelectorAll('.deck-results .is-loss')).toHaveLength(1)
    rerender(<DeckStatsDetails {...props()} />)
    expect(screen.getByText(t('decks', 'stats_no_games'))).toBeTruthy()
  })

  it('DCK-11: a card still loading is left out of the numbers and counted on its own line', () => {
    render(<DeckStatsDetails {...props()} />)
    expect(screen.getByText(t('decks', 'stats_loading', { n: 3 }))).toBeTruthy()
    expect(computeDeckNumbers(deck, metaOf).averageMv).toBe('2.11')
  })

  it('DCK-11: no loading line when every card is loaded', () => {
    render(<DeckStatsDetails {...props({ cards: [bears, bolt, mountain] })} />)
    expect(screen.queryByText(t('decks', 'stats_loading', { n: 3 }))).toBeNull()
  })

  it('DCK-11: a card whose meta has only its name is counted as loading, not in the numbers', () => {
    const nameOnly = (card: DeckCard) => (card === unloaded ? { name: card.cardName } : metaOf(card))
    const numbers = computeDeckNumbers([bolt, unloaded], nameOnly)
    expect(numbers.loading).toBe(3)
    expect(numbers.averageMv).toBe('1.00')
    expect(numbers.spells).toBe(4)
  })

  it('DCK-10: the full stats button opens the deck inspector', () => {
    const onOpenInspector = vi.fn()
    render(<DeckStatsDetails {...props({ onOpenInspector })} />)
    fireEvent.click(screen.getByRole('button', { name: t('decks', 'stats_full') }))
    expect(onOpenInspector).toHaveBeenCalledTimes(1)
  })
})

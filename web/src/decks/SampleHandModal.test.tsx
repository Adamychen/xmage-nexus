import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import {
  SampleHandModal,
  buildDeckInstances,
  castableByTurn,
  shuffleDeck,
} from './SampleHandModal'
import type { DeckCard } from '../lobby/decks'
import { t } from '../i18n'
import type { CardStripMeta } from './ArenaCardStrip'

describe('SampleHandModal functions', () => {
  afterEach(() => {
    cleanup()
  })

  const cards: DeckCard[] = [
    { cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 4 },
    { cardName: 'Mountain', setCode: 'LEA', cardNumber: '292', amount: 20 },
  ]
  const metaMap = new Map<string, CardStripMeta>([
    ['M10/146', { manaCost: '{R}', typeLine: 'Instant' }],
    ['LEA/292', { manaCost: '', typeLine: 'Basic Land — Mountain' }],
  ])

  it('builds individual card instances correctly', () => {
    const instances = buildDeckInstances(cards, metaMap)
    expect(instances).toHaveLength(24)
    expect(instances.filter((c) => c.isLand)).toHaveLength(20)
    expect(instances.filter((c) => !c.isLand)).toHaveLength(4)
  })

  it('shuffles deck preserving total card count', () => {
    const instances = buildDeckInstances(cards, metaMap)
    const shuffled = shuffleDeck(instances)
    expect(shuffled).toHaveLength(24)
  })

  const open = () => render(<SampleHandModal deckName="Burn Deck" cards={cards} metaMap={metaMap} onClose={vi.fn()} />)
  const hand = () => document.querySelectorAll('.sample-hand-card')
  const library = () => screen.getByTestId('sample-hand-stats').textContent
  const keep = () => screen.getByRole('button', { name: t('dialogs', 'mulligan_keep_hand') }) as HTMLButtonElement
  const mulligan = () => fireEvent.click(document.querySelector('.mulligan-bar-option')!)

  it('deals an opening hand of 7 cards', () => {
    open()
    expect(screen.getByText('Burn Deck')).toBeTruthy()
    expect(screen.getByText(t('dialogs', 'mulligan_opening_hand'))).toBeTruthy()
    expect(hand()).toHaveLength(7)
    expect(library()).toContain(`${t('board', 'zone_library')}: 17`)
  })

  it('keeps the hand and draws a card each turn', () => {
    open()
    fireEvent.click(keep())
    fireEvent.click(screen.getByRole('button', { name: t('game', 'draw_card') }))
    expect(hand()).toHaveLength(8)
    expect(library()).toContain(`${t('board', 'zone_library')}: 16`)
    expect(screen.getByRole('heading').textContent).toBe(`${t('game', 'turn')} 2`)
  })

  it('a mulligan deals 7 again and keeps only after choosing one card for the bottom', () => {
    open()
    mulligan()
    expect(hand()).toHaveLength(7)
    expect(keep().disabled).toBe(true)
    fireEvent.click(hand()[0])
    expect(keep().disabled).toBe(false)
    fireEvent.click(keep())
    expect(hand()).toHaveLength(6)
    expect(library()).toContain(`${t('board', 'zone_library')}: 18`)
  })

  it('counts the spells castable with the lands of the hand by each turn', () => {
    const [bolt] = buildDeckInstances(cards, metaMap)
    const land = buildDeckInstances(cards, metaMap).find((c) => c.isLand)!
    expect(castableByTurn([bolt, land]).map((next) => next.cards.length)).toEqual([1, 1, 1])
    expect(castableByTurn([bolt])[0].cards).toHaveLength(0)
  })
})

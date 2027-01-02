import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QuickAddCard } from './QuickAddCard'
import { t } from '../i18n'

const search = vi.hoisted(() => ({
  queries: [] as string[],
  cards: Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, name: `Goblin ${i}`, setCode: 'M10', cardNumber: String(i), manaCost: '{R}' })),
}))

vi.mock('./scryfallSearch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./scryfallSearch')>()),
  useScryfallSearch: (query: string) => {
    search.queries.push(query)
    return { cards: query ? search.cards : [], loading: false, error: null }
  },
}))

vi.mock('./useXmageImplemented', () => ({
  useXmageUnimplemented: (names: string[]) => new Set(names.filter((name) => name === 'Goblin 1').map((name) => name.toLowerCase())),
}))

function open() {
  const onAdd = vi.fn()
  const onMoreFilters = vi.fn()
  render(<QuickAddCard format="Modern" countMap={new Map()} onAdd={onAdd} onMoreFilters={onMoreFilters} />)
  return { onAdd, onMoreFilters, field: screen.getByTestId('quick-add') as HTMLInputElement }
}

describe('QuickAddCard', () => {
  afterEach(() => {
    cleanup()
    search.queries.length = 0
  })

  it('DCK-38: looks up from the second letter, in the format of the deck, and lists six', () => {
    const { field } = open()
    fireEvent.change(field, { target: { value: 'g' } })
    expect(search.queries.every((q) => q === '')).toBe(true)
    fireEvent.change(field, { target: { value: 'gob' } })
    expect(search.queries.at(-1)).toContain('gob')
    expect(search.queries.at(-1)).toContain('modern')
    expect(screen.getAllByText(/^Goblin \d$/)).toHaveLength(6)
  })

  it('DCK-38: Enter adds the first card and a click adds that card', () => {
    const { field, onAdd } = open()
    fireEvent.change(field, { target: { value: 'gob' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(onAdd).toHaveBeenLastCalledWith(search.cards[0])
    fireEvent.click(screen.getByText('Goblin 3'))
    expect(onAdd).toHaveBeenLastCalledWith(search.cards[3])
  })

  it('DCK-38: a card the server does not have says so before it is added, and only that one', () => {
    const { field, onAdd } = open()
    fireEvent.change(field, { target: { value: 'gob' } })
    const warnings = screen.getAllByText(t('decks', 'card_not_implemented_short'))
    expect(warnings).toHaveLength(1)
    const hit = warnings[0].closest('button')!
    expect(hit.textContent).toContain('Goblin 1')
    expect(hit.title).toContain(t('decks', 'card_not_implemented'))
    fireEvent.click(hit)
    expect(onAdd, 'it can still be added, as in the catalogue').toHaveBeenLastCalledWith(search.cards[1])
  })

  it('DCK-38: Escape closes the list, and More filters opens the catalogue', () => {
    const { field, onMoreFilters } = open()
    fireEvent.change(field, { target: { value: 'gob' } })
    fireEvent.click(screen.getByText(t('decks', 'quick_more')))
    expect(onMoreFilters).toHaveBeenCalledTimes(1)
    fireEvent.change(field, { target: { value: 'gobl' } })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByText('Goblin 0')).toBeNull()
  })
})

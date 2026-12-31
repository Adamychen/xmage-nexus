import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DeckBox } from './DeckBox'
import type { DeckV2 } from './types'
import MenuItem from '../ui/MenuItem'

const artState = vi.hoisted(() => ({ url: null as string | null }))

vi.mock('./useCardArtUrl', () => ({
  useCardArtUrl: () => artState.url,
}))

const deck = (over: Partial<DeckV2> = {}): DeckV2 => ({
  id: 'c1',
  name: 'Mi Burn',
  format: 'Freeform',
  colors: ['R'],
  cards: [{ cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 60 }],
  sideboard: [],
  createdAt: 1,
  updatedAt: 2,
  source: 'custom',
  ...over,
}) as DeckV2

afterEach(() => {
  cleanup()
  artState.url = null
})

const menu = <MenuItem role="menuitem">Rename</MenuItem>

describe('DeckBox', () => {
  it('DCK-23: a click on the cover opens the deck', () => {
    const onOpen = vi.fn()
    render(<DeckBox deck={deck()} menu={menu} onOpen={onOpen} />)
    fireEvent.click(screen.getByRole('button', { name: 'Mi Burn' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('DCK-23: a right click opens the menu of the deck without opening the deck', () => {
    const onOpen = vi.fn()
    render(<DeckBox deck={deck()} menu={menu} onOpen={onOpen} />)
    fireEvent.contextMenu(screen.getByRole('button', { name: 'Mi Burn' }), { clientX: 40, clientY: 50 })
    expect(screen.getByRole('menu', { name: 'Mi Burn' })).not.toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Rename' }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('DCK-23: the three dots open the same menu, and Escape closes it and gives the focus back', () => {
    render(<DeckBox deck={deck()} menu={menu} onOpen={() => {}} />)
    const more = screen.getByTestId('deckbox-menu')
    more.focus()
    fireEvent.click(more)
    expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toBeNull()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(more)
  })

  it('the star marks a favourite without opening the deck', () => {
    const onOpen = vi.fn()
    const onToggleFavorite = vi.fn()
    render(<DeckBox deck={deck({ favorite: true })} menu={menu} onOpen={onOpen} onToggleFavorite={onToggleFavorite} />)
    const star = screen.getByTestId('deckbox-quick-fav')
    expect(star.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(star)
    expect(onToggleFavorite).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('shows the art of the cover card, and the initials when there is none', () => {
    artState.url = 'https://img.test/art.jpg'
    const { rerender, container } = render(<DeckBox deck={deck()} menu={menu} onOpen={() => {}} />)
    expect(container.querySelector('.deck-box-art img')?.getAttribute('src')).toBe('https://img.test/art.jpg')
    artState.url = null
    rerender(<DeckBox deck={deck({ name: 'Otro Mazo' })} menu={menu} onOpen={() => {}} />)
    expect(container.querySelector('.deck-box-art img')).toBeNull()
    expect(container.querySelector('.deck-box-art-fallback')?.textContent).toBe('OM')
  })
})

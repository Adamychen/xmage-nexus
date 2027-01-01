import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import HandRow from './HandRow'
import { getState, setState } from '../state/state'
import { normalizeHandRow } from './cardOverlays'
import type { CardView } from '../net/types'

const hand = {
  a: { name: 'Opt', manaValue: 1, cardTypes: ['INSTANT'], rules: ['Scry 1.'] } as CardView,
  b: { name: 'Forest', manaValue: 0, cardTypes: ['LAND'], rules: ['{T}: Add {G}.'] } as CardView,
}

describe('HandRow', () => {
  it('normalizes the row flag', () => {
    expect(normalizeHandRow(true)).toBe(true)
    expect(normalizeHandRow(false)).toBe(false)
    expect(normalizeHandRow('yes')).toBe(false)
  })

  it('HND-7: lists every card of the hand as readable text in rendered mode and flags playable ones', () => {
    setState({ settings: { ...getState().settings, cardRender: 'rendered', handRail: false, handRow: true, handRailWidth: 240 } })
    const clicked: string[] = []
    const { container } = render(<HandRow cards={hand} playableIds={new Set(['a'])} onCardClick={(id) => clicked.push(id)} />)
    expect(screen.getByText('Scry 1.')).toBeTruthy()
    expect(container.querySelectorAll('.hand-row-card').length).toBe(2)
    expect(container.querySelector('[data-hand-id="a"]')?.className).toContain('playable')
    expect(container.querySelector('[data-hand-id="b"]')?.className).not.toContain('playable')
    ;(container.querySelector('[data-hand-id="a"]') as HTMLElement).click()
    expect(clicked).toEqual(['a'])
  })

  it('renders nothing for an empty hand', () => {
    const { container } = render(<HandRow cards={{}} />)
    expect(container.firstChild).toBeNull()
  })
})

describe('HandRow on the board', () => {
  it('HND-7: the board leaves the row its height while it holds a card, and gets it back after', () => {
    setState({ settings: { ...getState().settings, cardRender: 'image', handRow: true, handRailWidth: 120 } })
    const board = (cards: Record<string, CardView>) => <div className="board-wrap"><div><HandRow cards={cards} /></div></div>
    const { container, rerender } = render(board(hand))
    const wrap = container.querySelector<HTMLElement>('.board-wrap')!
    const row = container.querySelector<HTMLElement>('.hand-row')!
    expect(wrap.style.getPropertyValue('--hand-reserve')).toBe(row.style.height)
    expect(parseFloat(row.style.height)).toBeGreaterThan(0)
    rerender(board({}))
    expect(wrap.style.getPropertyValue('--hand-reserve')).toBe('')
  })

  it.each(['image', 'rendered'] as const)('HND-7: pointing at a card tells the board which one, %s cards', (cardRender) => {
    setState({ settings: { ...getState().settings, cardRender, handRow: true } })
    const seen: Array<string | undefined> = []
    const { container } = render(<HandRow cards={hand} onHover={(card) => seen.push(card?.name)} />)
    const card = container.querySelector('[data-hand-id="a"]')!
    fireEvent.mouseEnter(card)
    fireEvent.mouseLeave(card)
    expect(seen).toEqual(['Opt', undefined])
  })
})

describe('HandRow draw slide', () => {
  it('animates only a card drawn after the hand is on screen', () => {
    setState({ settings: { ...getState().settings, cardRender: 'image', handRow: true, effects: true } })
    const { container, rerender } = render(<HandRow cards={hand} />)
    expect(container.querySelectorAll('.draw-slide, .draw-fade').length).toBe(0)
    const drawn = { ...hand, c: { name: 'Island', manaValue: 0, cardTypes: ['LAND'], rules: [] } as CardView }
    rerender(<HandRow cards={drawn} />)
    expect(container.querySelector('[data-hand-id="c"]')?.className).toContain('draw-')
    expect(container.querySelector('[data-hand-id="a"]')?.className).not.toContain('draw-')
  })
})

describe('HandRow, the commander at the end', () => {
  const commander = {
    id: 'cmd-atraxa',
    card: { name: "Atraxa, Praetors' Voice", manaValue: 4, cardTypes: ['CREATURE'] } as CardView,
    tax: 0,
    companion: false,
  }

  it('BRD-34: the uncast commander is drawn at the end of the hand row', () => {
    const { container } = render(<HandRow cards={hand} trailing={[commander]} />)
    expect(container.querySelector('[data-trailing-id="cmd-atraxa"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="commander-tax"]'), 'a first cast shows no tax').toBeNull()
  })

  it('BRD-34: a click on it casts it', () => {
    const cast: string[] = []
    const { container } = render(<HandRow cards={hand} trailing={[commander]} onTrailingClick={(id) => cast.push(id)} />)
    ;(container.querySelector('[data-trailing-id="cmd-atraxa"] .card-slot') as HTMLElement).click()
    expect(cast).toEqual(['cmd-atraxa'])
  })
})

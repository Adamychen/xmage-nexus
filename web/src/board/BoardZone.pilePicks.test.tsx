// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GameView, PermanentView } from '../net/types'
import { parseFeedback } from '../game/feedback'
import { advanceTargetPicks } from '../game/targetPicks'
import { makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import { setState } from '../state/store'
import BoardZone from './BoardZone'
import { TargetPicksContext, type TargetPicksControl } from './targetPicksContext'

const soldier = (id: string, extra: Partial<PermanentView> = {}) =>
  makePermanent({ id, name: 'Soldier', isToken: true, cardTypes: ['Creature', 'Token'], power: '1', toughness: '1', ...extra })
const forest = (id: string, extra: Partial<PermanentView> = {}) => makePermanent({ id, name: 'Forest', cardTypes: ['Land'], ...extra })
const ids = (n: number) => Array.from({ length: n }, (_, i) => `s${i}`)

interface Ask { chosen?: string[]; offered: string[]; count?: number; stack?: Record<string, unknown> }

function renderAsked(cards: PermanentView[], { chosen = [], offered, count = 4, stack = {} }: Ask) {
  const player = makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, battlefield: Object.fromEntries(cards.map((c) => [c.id, c])) as never })
  const game = makeGameView({ players: [player], stack: stack as never })
  const feedback = parseFeedback('GAME_TARGET', 'g1', {
    message: count === 1 ? 'Select a token' : `Select tokens (selected ${chosen.length} of ${count})`,
    options: { possibleTargets: offered.filter((id) => !chosen.includes(id)), chosenTargets: chosen },
  })!
  setState({ game: game as never, feedback })
  const control: TargetPicksControl = { picks: advanceTargetPicks(null, feedback, game as GameView)!, pick: vi.fn(), giveBack: vi.fn() }
  const onCardClick = vi.fn()
  const view = render(
    <TargetPicksContext.Provider value={control}>
      <BoardZone player={player} targetIds={new Set(feedback.options.map((o) => o.id))} onCardClick={onCardClick} />
    </TargetPicksContext.Provider>,
  )
  const half = (pick: 'source' | 'chosen') => view.container.querySelector<HTMLElement>(`.stack-group[data-pick="${pick}"]`)
  return { ...view, control, onCardClick, half }
}

describe('BoardZone target picks', () => {
  afterEach(() => {
    cleanup()
    setState({ game: null, gameId: null, feedback: null })
  })

  it('TGT-13: copies the question offers stay one pile, and a click on it asks for one of them', () => {
    const { container, half, control, onCardClick } = renderAsked(ids(8).map((id) => soldier(id)), { offered: ids(8) })
    expect(container.querySelectorAll('.stack-group')).toHaveLength(1)
    expect(half('source')?.dataset.count).toBe('8')
    fireEvent.click(half('source')!.querySelector('.card-slot:last-of-type')!)
    expect(control.pick).toHaveBeenCalledExactlyOnceWith(ids(8))
    expect(onCardClick).not.toHaveBeenCalled()
  })

  it('TGT-13: the chosen copies are a marked pile right after theirs, and a click on it gives one back', () => {
    const { half, control } = renderAsked(ids(8).map((id) => soldier(id)), { offered: ids(8), chosen: ['s0', 's1'] })
    expect(half('source')?.dataset.count).toBe('6')
    expect(half('chosen')?.dataset.count).toBe('2')
    expect(half('source')!.nextElementSibling).toBe(half('chosen'))
    expect(half('chosen')!.querySelectorAll('[data-state="chosen"]')).toHaveLength(2)
    expect(half('chosen')!.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(half('chosen')!)
    expect(control.giveBack).toHaveBeenCalledOnce()
    expect(control.pick).not.toHaveBeenCalled()
  })

  it('TGT-13: a pile that runs down to its last copy is still a pile', () => {
    const { container, half } = renderAsked(ids(4).map((id) => soldier(id)), { offered: ids(4), chosen: ['s0', 's1', 's2'] })
    expect(half('source')?.dataset.count).toBe('1')
    expect(container.querySelectorAll('.bz-band > .card-slot')).toHaveLength(0)
  })

  it('TGT-13: a copy the question does not offer is not in the pile of the ones it does', () => {
    const { container, half } = renderAsked(ids(7).map((id) => soldier(id)), { offered: ids(4) })
    const piles = [...container.querySelectorAll<HTMLElement>('.stack-group')]
    expect(piles.map((pile) => pile.dataset.count)).toEqual(['4', '3'])
    expect(half('source')).toBe(piles[0])
    expect(piles[1].dataset.pick).toBeUndefined()
  })

  it('TGT-13: a copy a spell points at, and one that reads differently, are cards of their own', () => {
    const cards = ids(6).map((id) => soldier(id, id === 's1' ? { rules: ['Flying'] } : {}))
    const { container, half } = renderAsked(cards, { offered: ids(6), stack: { shock: { id: 'shock', name: 'Shock', targets: ['s0'] } } })
    expect(half('source')?.dataset.count).toBe('4')
    const alone = [...container.querySelectorAll<HTMLElement>('.bz-band > .card-slot')].map((el) => el.dataset.cardId)
    expect(alone.sort()).toEqual(['s0', 's1'])
  })

  it('TGT-13: a land with a counter is not hidden in the pile of the ones without', () => {
    const cards = ids(4).map((id) => forest(id, id === 's2' ? { counters: [{ name: 'flood', count: 1 }] } : {}))
    const { half, container } = renderAsked(cards, { offered: ids(4) })
    expect(half('source')?.dataset.count).toBe('3')
    expect(container.querySelector('.stack-group [data-card-id="s2"]')).toBeNull()
  })

  it('TGT-13: with a single target the pile stays whole and offers the copy on top first', () => {
    const { container, half, control } = renderAsked(ids(5).map((id) => soldier(id)), { offered: ids(5), count: 1 })
    expect(container.querySelector('.stack-pick-room')).toBeNull()
    fireEvent.click(half('source')!)
    expect(control.pick).toHaveBeenCalledExactlyOnceWith([...ids(5)].reverse())
  })
})

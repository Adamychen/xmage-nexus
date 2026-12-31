// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MatchesSection from './MatchesSection'
import { matchHistoryStore } from '../system/matchHistory'

vi.mock('../net/commands', () => ({ getFinishedMatches: vi.fn().mockResolvedValue([]), replayGame: vi.fn() }))

const DAY = 86_400_000

const record = (n: number, over: Record<string, unknown> = {}) => ({
  endedAt: Date.now() - n * DAY,
  gameId: `game${n}xxxx`,
  deckName: 'Burn',
  format: 'Constructed - Modern',
  opponents: ['Bob'],
  result: 'win' as const,
  turns: 5,
  life: 10,
  ...over,
})

const renderSection = () => render(<MatchesSection users={[]} username="Ann" onInspectUser={vi.fn()} />)
const rowTitles = () => Array.from(document.querySelectorAll('.match-title')).map((el) => el.textContent)

describe('MatchesSection', () => {
  beforeEach(async () => {
    await matchHistoryStore.clear()
  })
  afterEach(cleanup)

  it('LBY-43: without recorded games it says where they are kept and leads to the server matches', async () => {
    renderSection()
    await waitFor(() => expect(screen.getByText(/Aún no hay partidas/)).not.toBeNull())
    expect(screen.getByText(/se guardan en este navegador/)).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver partidas del servidor' }))
    expect(screen.getByRole('tab', { name: 'Partidas del servidor' }).getAttribute('aria-selected')).toBe('true')
  })

  it('LBY-43: shows the games by day with the totals, and filters them by result', async () => {
    await matchHistoryStore.add(record(0))
    await matchHistoryStore.add(record(1, { result: 'loss', deckName: 'Elves', opponents: ['Cy'], turns: 8 }))
    await matchHistoryStore.add(record(1, { gameId: 'other', turns: 8 }))
    renderSection()

    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))
    expect(Array.from(document.querySelectorAll('.history-day h2')).map((el) => el.textContent)).toEqual(['Hoy', 'Ayer'])
    const summary = document.querySelector('.history-summary')?.textContent
    expect(summary).toContain('67%')
    expect(summary).toContain('2 ganadas, 1 perdidas')
    expect(summary).toContain('7 turnos')

    fireEvent.click(screen.getByRole('tab', { name: 'Derrotas' }))
    expect(rowTitles()).toEqual(['Elves'])
  })

  it('LBY-43: opens the details of a game with every player and only the data that was recorded', async () => {
    await matchHistoryStore.add(record(0, { opponents: ['Bob', 'Cy', 'Dee'], result: 'loss', life: 0 }))
    renderSection()
    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(1))
    fireEvent.click(document.querySelector('.match-row')!)

    const dialog = within(screen.getByTestId('match-details'))
    for (const name of ['Ann', 'Bob', 'Cy', 'Dee']) expect(dialog.getByRole('button', { name })).toBeDefined()
    expect(document.querySelectorAll('.match-details-score')).toHaveLength(1)
    expect(document.querySelector('.match-details li.is-winner')).toBeNull()
  })

  it('LBY-43: names the opponent as the winner of a duel that was lost', async () => {
    await matchHistoryStore.add(record(0, { result: 'loss' }))
    renderSection()
    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(1))
    fireEvent.click(document.querySelector('.match-row')!)
    expect(document.querySelector('.match-details li.is-winner')?.textContent).toContain('Bob')
  })

  it('LBY-43: shows the win rates by deck and switches the grouping', async () => {
    await matchHistoryStore.add(record(1))
    await matchHistoryStore.add(record(2, { result: 'loss', deckName: 'Elves', opponents: ['Cy'] }))
    await matchHistoryStore.add(record(3))
    renderSection()
    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))
    fireEvent.click(screen.getByRole('tab', { name: '% de victorias' }))

    expect(rowTitles()).toEqual(['Burn', 'Elves'])
    expect(document.querySelector('.win-rate')?.textContent).toContain('100%')
    fireEvent.click(screen.getByRole('tab', { name: 'Por rival' }))
    expect(rowTitles()).toEqual(['Bob', 'Cy'])
  })
})

import { afterEach, beforeEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import EndedMatchesBar from './EndedMatchesBar'
import { upsertMatch } from '../state/matches'
import { getState, setState } from '../state/state'
import { reset } from '../state/store'

beforeEach(() => {
  reset()
  setState({ phase: 'lobby' })
})
afterEach(cleanup)

it('GME-6: the lobby tells of a match that ended meanwhile and opens its result', () => {
  upsertMatch('A', { tableName: 'Table A' })
  const { container } = render(<EndedMatchesBar />)
  expect(container.firstChild).toBeNull()
  cleanup()
  upsertMatch('A', { ended: { won: false, matchInfo: 'Ana won the match' } as never })
  render(<EndedMatchesBar />)
  expect(screen.getByTestId('ended-match-A').textContent).toContain('Table A')
  fireEvent.click(screen.getByTestId('btn-ended-match'))
  expect(getState().phase).toBe('game')
  expect(getState().gameEnd?.matchInfo).toBe('Ana won the match')
})

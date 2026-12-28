import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import MatchSwitcher, { matchLabel } from './MatchSwitcher'
import { upsertMatch } from '../state/matches'
import { getState, setState } from '../state/state'
import { reset } from '../state/store'
import { setLanguage } from '../i18n'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import { confirmDialog } from '../ui/confirmDialog'
import { useNarrowScreen } from './useNarrowScreen'

vi.mock('../ui/confirmDialog', () => ({ confirmDialog: vi.fn().mockResolvedValue(true) }))
vi.mock('./useNarrowScreen', () => ({ useNarrowScreen: vi.fn() }))
vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  joinGame: vi.fn().mockResolvedValue({ ok: true }),
  getGameChatId: vi.fn().mockResolvedValue(undefined),
  stopWatching: vi.fn().mockResolvedValue({ ok: true }),
  leaveChat: vi.fn().mockResolvedValue({ ok: true }),
}))

const against = (...names: string[]) => makeGameView({
  players: [
    makePlayer({ playerId: 'me', name: 'Alice', controlled: true }),
    ...names.map((name) => makePlayer({ playerId: name, name, controlled: false })),
  ],
})

beforeEach(() => {
  reset()
  setLanguage('en')
  vi.clearAllMocks()
  vi.mocked(useNarrowScreen).mockReturnValue(false)
  setState({ phase: 'game', gameId: 'A', game: against('Bob') })
  upsertMatch('A', {})
})
afterEach(cleanup)

describe('MatchSwitcher', () => {
  it('GME-3: no switcher with a single game', () => {
    const { container } = render(<MatchSwitcher />)
    expect(container.firstChild).toBeNull()
  })

  it('GME-3: a watched game offers the way back to the only game in progress', () => {
    setState({ gameId: 'W' })
    render(<MatchSwitcher />)
    expect(screen.getByTestId('match-tab-A')).toBeDefined()
  })

  it('GME-3: a duel is named after the opponent and a bigger game after its table', () => {
    upsertMatch('B', { view: against('Ana'), tableName: 'Table B' })
    upsertMatch('C', { view: against('Ana', 'Eva', 'Leo'), tableName: 'Commander night' })
    expect(matchLabel(getState().matches.B)).toBe('vs Ana')
    expect(matchLabel(getState().matches.C)).toBe('Commander night')
    render(<MatchSwitcher />)
    expect(screen.getByTestId('match-tab-A').textContent).toContain('vs Bob')
  })

  it('GME-5: a waiting game says so', () => {
    upsertMatch('B', { view: against('Ana'), waiting: 'prompt' })
    render(<MatchSwitcher />)
    expect(screen.getByRole('button', { name: /vs Ana.*your turn/i })).toBe(screen.getByTestId('match-tab-B'))
    expect(screen.getByTestId('match-tab-A').textContent).not.toMatch(/your turn/i)
  })

  it('GME-6: a finished game says so', () => {
    upsertMatch('B', { view: against('Ana'), ended: { won: true } as never })
    render(<MatchSwitcher />)
    expect(screen.getByTestId('match-tab-B').textContent).toMatch(/finished/i)
  })

  it('GME-3: clicking a tab switches without asking, and the current one does nothing', () => {
    upsertMatch('B', { view: against('Ana') })
    render(<MatchSwitcher />)
    expect(screen.getByTestId('match-tab-A').getAttribute('aria-current')).toBe('true')
    fireEvent.click(screen.getByTestId('match-tab-A'))
    expect(getState().gameId).toBe('A')
    fireEvent.click(screen.getByTestId('match-tab-B'))
    expect(getState().gameId).toBe('B')
    expect(confirmDialog).not.toHaveBeenCalled()
  })

  it('GME-3: narrow screens get one button with a menu', () => {
    vi.mocked(useNarrowScreen).mockReturnValue(true)
    upsertMatch('B', { view: against('Ana'), waiting: 'prompt' })
    render(<MatchSwitcher />)
    const button = screen.getByTestId('match-switcher-btn')
    expect(button.textContent).toContain('2')
    expect(button.getAttribute('aria-label')).toMatch(/games in progress.*2.*your turn/i)
    expect(screen.queryByTestId('match-tab-B')).toBeNull()
    fireEvent.click(button)
    fireEvent.click(screen.getByTestId('match-tab-B'))
    expect(getState().gameId).toBe('B')
  })
})

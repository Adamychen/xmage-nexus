import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react'
import FinishedMatchesPanel, {
  parseMatchResult,
  formatMatchDuration,
  formatRelativeTime,
} from './FinishedMatchesPanel'
import type { MatchView, UsersView } from '../net/types'
import * as commands from '../net/commands'
import { t, setLanguage } from '../i18n'

vi.mock('../net/commands', () => ({
  getFinishedMatches: vi.fn(),
  replayGame: vi.fn(),
}))

const mockMatches: MatchView[] = [
  {
    tableId: 't1',
    matchId: 'm1',
    matchName: 'Standard Bo3 Match',
    gameType: 'Two Player Duel',
    deckType: 'Constructed - Standard',
    games: ['g1', 'g2'],
    result: 'Alice [2-1], Bob [1-2]',
    players: 'Alice, Bob',
    startTime: Date.now() - 1000 * 60 * 20,
    endTime: Date.now() - 1000 * 60 * 5,
    rated: true,
    replayAvailable: true,
  },
  {
    tableId: 't2',
    matchId: 'm2',
    matchName: 'Draft Finals',
    gameType: 'Two Player Duel',
    deckType: 'Limited - Booster Draft',
    games: ['g3'],
    result: 'Chandra [2-0], Jace [quit]',
    players: 'Chandra, Jace [quit]',
    startTime: Date.now() - 1000 * 60 * 45,
    endTime: Date.now() - 1000 * 60 * 30,
    rated: false,
    isTournament: true,
    replayAvailable: true,
  },
  {
    tableId: 't3',
    matchId: 'm3',
    matchName: 'Commander Pod',
    gameType: 'Commander',
    deckType: 'Constructed - Commander',
    games: [],
    result: 'Ari [2-0], Bea [1-1], Cid [1-1], Dora [0-2]',
    players: 'Ari, Bea, Cid, Dora [quit]',
    startTime: Date.now() - 1000 * 60 * 90,
    endTime: Date.now() - 1000 * 60 * 60,
    rated: false,
    replayAvailable: false,
  },
]

const roomUsers: UsersView[] = [
  {
    userName: 'Alice',
    avatarId: 10,
    flagName: 'es',
    constructedRating: 1650,
    limitedRating: 1500,
    generalRating: 1600,
    matchHistory: '10',
    matchQuitRatio: 0,
    tourneyHistory: '0',
    tourneyQuitRatio: 0,
    infoGames: '',
    infoPing: '30ms',
  },
  {
    userName: 'Bob',
    avatarId: 20,
    flagName: 'us',
    constructedRating: 1550,
    limitedRating: 1500,
    generalRating: 1550,
    matchHistory: '5',
    matchQuitRatio: 0,
    tourneyHistory: '0',
    tourneyQuitRatio: 0,
    infoGames: '',
    infoPing: '45ms',
  },
]

const mockUsers = new Map(roomUsers.map((u) => [u.userName.toLowerCase(), u]))

const rowOf = (text: string) => {
  const row = screen.getAllByText(text)[0].closest<HTMLElement>('.match-row')
  if (!row) throw new Error(`no row with ${text}`)
  return row
}

describe('FinishedMatchesPanel helpers', () => {
  it('parses standard match result and determines winner', () => {
    const scores = parseMatchResult('Alice [2-1], Bob [1-2]', 'Alice, Bob')
    expect(scores).toHaveLength(2)
    expect(scores[0]).toEqual({
      name: 'Alice',
      wins: 2,
      losses: 1,
      draws: 0,
      isWinner: true,
    })
    expect(scores[1]).toEqual({
      name: 'Bob',
      wins: 1,
      losses: 2,
      draws: 0,
    })
  })

  it('parses quit status from players string', () => {
    const scores = parseMatchResult('', 'Alice, Bob [quit]')
    expect(scores).toHaveLength(2)
    expect(scores[1].quit).toBe(true)
  })

  it('LBY-11: parses a multiplayer pod with every player and a single winner', () => {
    const scores = parseMatchResult(
      'Ari [2-0], Bea [1-1], Cid [1-1], Dora [0-2]',
      'Ari, Bea, Cid, Dora',
    )
    expect(scores).toHaveLength(4)
    expect(scores.map((s) => s.name)).toEqual(['Ari', 'Bea', 'Cid', 'Dora'])
    expect(scores.filter((s) => s.isWinner)).toHaveLength(1)
    expect(scores[0]).toMatchObject({ name: 'Ari', wins: 2, losses: 0, isWinner: true })
  })

  it('LBY-11: parses [wins-draws-losses] when the match had draws', () => {
    const scores = parseMatchResult('Ari [1-2-3], Bea [1-0-3]', 'Ari, Bea')
    expect(scores[0]).toMatchObject({ name: 'Ari', wins: 1, draws: 2, losses: 3 })
    expect(scores[1]).toMatchObject({ name: 'Bea', wins: 1, draws: 0, losses: 3 })
  })

  it('LBY-11: merges quit markers from the players string into the result scores', () => {
    const scores = parseMatchResult('Ari [2-0], Bea [0-2], Cid [1-1]', 'Ari, Bea [timer], Cid')
    expect(scores[1]).toMatchObject({ name: 'Bea', quit: true, timeoutType: 'timer' })
    expect(scores[0].quit).toBeUndefined()
    expect(scores[2].quit).toBeUndefined()
  })

  it('formats match duration properly', () => {
    const start = 1000000
    const end = 1000000 + 1000 * 60 * 14 + 1000 * 25 // 14m 25s
    expect(formatMatchDuration(start, end)).toBe('14m 25s')
  })

  it('formats relative time properly', () => {
    const now = Date.now()
    expect(formatRelativeTime(now - 1000 * 30)).toBe('Hace un momento')
    expect(formatRelativeTime(now - 1000 * 60 * 10).toLowerCase()).toBe('hace 10m')
  })
})

describe('FinishedMatchesPanel component', () => {
  beforeEach(() => {
    setLanguage('es')
    vi.mocked(commands.getFinishedMatches).mockResolvedValue(mockMatches)
    vi.mocked(commands.replayGame).mockResolvedValue({ ok: true } as never)
  })

  afterEach(() => {
    cleanup()
  })

  it('shows each match with its winner, format, tags and score', async () => {
    render(<FinishedMatchesPanel roomId="room-1" users={mockUsers} />)

    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))
    const alice = rowOf('Standard')
    expect(alice.querySelector('.match-title')?.textContent).toBe('Alice vs Bob')
    expect(alice.querySelector('.match-line')?.textContent).toContain(t('lobby', 'tag_rated'))
    expect(alice.querySelector('.match-result')?.textContent).toBe('2-1')
    expect(alice.querySelectorAll('.is-winner')).toHaveLength(1)
    expect(document.querySelectorAll('.match-line')[1].textContent).toContain(t('lobby', 'tournament_badge'))
    expect(document.querySelector('.ui-empty')).toBeNull()
  })

  it('LBY-11: renders every player of a multiplayer match', async () => {
    render(<FinishedMatchesPanel roomId="room-1" users={mockUsers} />)

    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))
    const pod = rowOf('Commander')
    expect(pod.querySelectorAll('.match-people img')).toHaveLength(4)
    fireEvent.click(pod)

    const dialog = within(screen.getByTestId('match-details'))
    for (const name of ['Ari', 'Bea', 'Cid', 'Dora']) expect(dialog.getByRole('button', { name })).toBeDefined()
    expect(document.querySelectorAll('.match-details li.is-winner')).toHaveLength(1)
    expect(document.querySelectorAll('.match-details .player-quit-tag')).toHaveLength(1)
  })

  it('says so when there are no finished matches', async () => {
    vi.mocked(commands.getFinishedMatches).mockResolvedValue([])
    render(<FinishedMatchesPanel roomId="room-1" users={mockUsers} />)

    await waitFor(() => expect(screen.getByText(t('lobby', 'matches_empty'))).toBeDefined())
    expect(document.querySelector('.match-row')).toBeNull()
  })

  it('filters matches by search query', async () => {
    render(<FinishedMatchesPanel roomId="room-1" users={mockUsers} />)
    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))

    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'Chandra' } })
    expect(document.querySelectorAll('.match-row')).toHaveLength(1)
    expect(document.querySelector('.match-title')?.textContent).toContain('Chandra')

    fireEvent.change(search, { target: { value: 'nobody' } })
    expect(screen.getByText(t('lobby', 'history_no_match'))).toBeDefined()
  })

  it('filters by rated, tournament and the matches of the player', async () => {
    render(<FinishedMatchesPanel roomId="room-1" users={mockUsers} username="bob" />)
    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))
    const titles = () => Array.from(document.querySelectorAll('.match-title')).map((el) => el.textContent)

    fireEvent.click(screen.getByRole('tab', { name: t('lobby', 'tag_rated') }))
    expect(titles()).toEqual(['Alice vs Bob'])
    fireEvent.click(screen.getByRole('tab', { name: t('lobby', 'tournament_badge') }))
    expect(titles()).toEqual(['Chandra vs Jace'])
    fireEvent.click(screen.getByRole('tab', { name: t('lobby', 'history_filter_mine') }))
    expect(titles()).toEqual(['Alice vs Bob'])
  })

  it('plays the replay of a game from the match details', async () => {
    render(<FinishedMatchesPanel roomId="room-1" users={mockUsers} />)
    await waitFor(() => expect(document.querySelectorAll('.match-row')).toHaveLength(3))

    fireEvent.click(rowOf('Standard'))
    fireEvent.click(screen.getByRole('button', { name: /Repetición J1/i }))
    expect(commands.replayGame).toHaveBeenCalledWith('g1')
  })
})

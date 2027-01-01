import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import GameEndDialog from './GameEndDialog'
import { watchGame } from '../net/commands'
import { setState, getState } from '../state/state'
import { reset } from '../state/store'
import { upsertMatch } from '../state/matches'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'

vi.mock('../net/commands', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../net/commands')>()
  return {
    ...mod,
    watchGame: vi.fn().mockResolvedValue({ ok: true }),
    sendPlayerAction: vi.fn().mockResolvedValue({ ok: true }),
    quitMatch: vi.fn().mockResolvedValue({ ok: true }),
    joinGame: vi.fn().mockResolvedValue({ ok: true }),
    getGameChatId: vi.fn().mockResolvedValue(undefined),
  }
})

describe('GameEndDialog', () => {
  beforeEach(() => {
    reset()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders nothing when gameEnd is null', () => {
    const { container } = render(<GameEndDialog />)
    expect(container.firstChild).toBeNull()
  })

  it('renders victory dialog for human player who won', () => {
    setState({
      game: makeGameView({
        players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })],
      }),
      gameEnd: {
        won: true,
        gameInfo: 'Hero has won the game',
        matchInfo: 'Hero won the match!',
        matchView: { endTime: '2026-08-29T23:50:00Z' },
      },
    })

    render(<GameEndDialog />)
    expect(screen.getByText('¡Victoria!')).toBeDefined()
    expect(screen.getAllByText(/Hero/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Volver al lobby/i })).toBeDefined()
  })

  it('renders defeat dialog for human player who lost', () => {
    setState({
      game: makeGameView({
        players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })],
      }),
      gameEnd: {
        won: false,
        gameInfo: 'Opponent has won the game',
        matchInfo: 'Opponent won the match!',
        wins: 0,
        loses: 0,
        winsNeeded: 2,
        matchView: { result: 'Opponent [2-0], Hero [0-2]', endTime: '2026-08-29T23:50:00Z' },
      },
    })

    render(<GameEndDialog />)
    expect(screen.getByText('Derrota')).toBeDefined()
    expect(screen.getByText(/Marcador: 0–2/i)).toBeDefined()
  })

  describe('the result it shows', () => {
    const me = makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })
    const rival = makePlayer({ playerId: 'p-rival', name: 'Rival' })
    const tone = () => screen.getByTestId('end-cinematic').className

    it('GME-8: a draw is shown as a draw', () => {
      setState({
        game: makeGameView({ players: [me, rival] }),
        gameEnd: { won: false, gameInfo: 'Game is a draw on Turn 9.', matchInfo: 'You need one more win to win the match.', players: [me, rival] },
      })
      render(<GameEndDialog />)
      expect(screen.getByRole('heading', { name: 'Empate' })).toBeDefined()
      expect(screen.getByText('La partida termina en empate en el turno 9')).toBeDefined()
      expect(tone()).toContain('neutral')
    })

    it('GME-8: it is neutral until the server sends the result', () => {
      setState({
        game: makeGameView({ players: [me, rival] }),
        gameEnd: { gameInfo: 'Player Hero is the winner', matchInfo: 'Player Hero is the winner' },
      })
      render(<GameEndDialog />)
      expect(screen.getByRole('heading', { name: 'Partida finalizada' })).toBeDefined()
      expect(tone()).toContain('neutral')
    })

    it.each([
      [true, '¡Victoria!', 'victory'],
      [false, 'Derrota', 'defeat'],
    ])('GME-8: the player still sees the result once the match is over and the board is gone (won: %s)', (won, title, expected) => {
      setState({
        game: null,
        gameEnd: { won, matchInfo: `${won ? 'You' : 'Rival'} won the match!`, matchView: { endTime: '2026-12-31T10:00:00Z' }, players: [me, rival] },
      })
      render(<GameEndDialog />)
      expect(screen.getByRole('heading', { name: title })).toBeDefined()
      expect(tone()).toContain(expected)
    })
  })

  it('renders spectator notification with winner badge and return to lobby button', () => {
    setState({
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-alice', name: 'Alice', controlled: false }),
          makePlayer({ playerId: 'p-bob', name: 'Bob', controlled: false }),
        ],
      }),
      gameEnd: {
        gameInfo: 'Alice has won the game',
        matchInfo: 'Alice won the match!',
        won: false,
        matchView: { endTime: '2026-08-29T23:50:00Z' },
      },
    })

    render(<GameEndDialog />)
    expect(screen.getByText('Partida finalizada')).toBeDefined()
    expect(screen.getByText('Alice')).toBeDefined()
    expect(screen.queryByText(/Marcador:/i)).toBeNull()

    const btn = screen.getByRole('button', { name: /Volver al lobby/i })
    expect(btn).toBeDefined()
    fireEvent.click(btn)
  })

  it('renders winner badge for the "Player X is the winner" server form', () => {
    setState({
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-a', name: 'qa-vfy-A2', controlled: false }),
          makePlayer({ playerId: 'p-b', name: 'qa-vfy-B2', controlled: false }),
        ],
      }),
      gameEnd: {
        gameInfo: 'Player qa-vfy-B2 is the winner',
        won: false,
      },
    })

    render(<GameEndDialog />)
    expect(screen.getByText('Partida finalizada')).toBeDefined()
    expect(screen.getByText('qa-vfy-B2')).toBeDefined()
  })

  it('renders the local "you" winner for the "You have won the game" server form', () => {
    setState({
      game: makeGameView({
        players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })],
      }),
      gameEnd: {
        won: true,
        gameInfo: 'You have won the game',
        matchInfo: 'You need one more win to win the match.',
      },
    })

    render(<GameEndDialog />)
    expect(screen.getByText('Tú')).toBeDefined()
    expect(screen.queryByText(/You have/)).toBeNull()
  })

  it('renders nothing when sideboardScreen is active (does not block sideboard)', () => {
    setState({
      game: makeGameView({
        players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })],
      }),
      gameEnd: {
        won: false,
        gameInfo: 'Hero lost the game',
        matchInfo: 'Match continues',
      },
      sideboardScreen: {
        deckName: 'Hero Deck',
        maindeck: [],
        sideboard: [],
        tableId: 't-1',
        parentTableId: null,
        timeLeft: 180,
        limited: false,
      },
    })

    const { container } = render(<GameEndDialog />)
    expect(container.firstChild).toBeNull()
  })

  it('renders close button when match continues and clicking it clears gameEnd', () => {
    setState({
      game: makeGameView({
        players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })],
      }),
      gameEnd: {
        won: false,
        gameInfo: 'Hero lost the game',
        matchInfo: 'Match continues',
      },
    })

    const { getByRole } = render(<GameEndDialog />)
    const closeBtn = getByRole('button', { name: /Cerrar|Close/i })
    expect(closeBtn).toBeDefined()
    fireEvent.click(closeBtn)
  })

  it('offers leaving to the lobby when the match continues (Commander goes on without me)', async () => {
    const { sendPlayerAction, quitMatch } = await import('../net/commands')
    setState({
      phase: 'game',
      gameId: 'g-cont',
      game: makeGameView({
        players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })],
      }),
      gameEnd: {
        won: false,
        gameInfo: 'Hero lost the game',
        matchInfo: 'Match continues',
      },
    })

    render(<GameEndDialog />)
    fireEvent.click(screen.getByRole('button', { name: /Volver al lobby/i }))
    await vi.waitFor(() => expect(getState().phase).toBe('lobby'))
    expect(sendPlayerAction).toHaveBeenCalledWith('CONCEDE', 'g-cont')
    expect(quitMatch).toHaveBeenCalledWith('g-cont')
  })

  it('GME-1: after a won game of a match that goes on, Close leads to sideboarding though the loser is marked as left', () => {
    const me = makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })
    const rival = makePlayer({ playerId: 'p-rival', name: 'Rival', hasLeft: true })
    const pending = {
      deckName: 'Bolt', maindeck: [], sideboard: [], tableId: 't-1', parentTableId: null, timeLeft: 180, limited: false,
    }
    setState({
      phase: 'game',
      gameId: 'g-won',
      game: makeGameView({ players: [me, rival] }),
      gameEnd: {
        won: true,
        gameInfo: 'You won the game on turn 12.',
        matchInfo: 'You need one more win to win the match.',
        wins: 1,
        winsNeeded: 2,
        players: [me, rival],
      },
      pendingSideboardScreen: pending,
    })

    render(<GameEndDialog />)
    fireEvent.click(screen.getByRole('button', { name: /Cerrar|Close/i }))
    expect(getState().gameEnd).toBeNull()
    expect(getState().sideboardScreen).toEqual(pending)
    expect(getState().phase).toBe('game')
  })

  it('GME-1: offers returning to the lobby without conceding when the server ended the match', async () => {
    const { sendPlayerAction, quitMatch } = await import('../net/commands')
    vi.mocked(sendPlayerAction).mockClear()
    vi.mocked(quitMatch).mockClear()
    const me = makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })
    const rival = makePlayer({ playerId: 'p-rival', name: 'Rival', hasLeft: true })
    setState({
      phase: 'game',
      gameId: 'g-alone',
      game: makeGameView({ players: [me, rival] }),
      gameEnd: {
        won: true,
        gameInfo: 'You won the game on turn 5.',
        matchInfo: 'You won the match!',
        matchView: { endTime: '2026-12-12T10:23:08Z' },
        players: [me, rival],
      },
    })

    render(<GameEndDialog />)
    expect(screen.queryByRole('button', { name: /^(Cerrar|Close)$/i })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Volver al lobby/i }))
    await vi.waitFor(() => expect(getState().phase).toBe('lobby'))
    expect(quitMatch).toHaveBeenCalledWith('g-alone')
    expect(sendPlayerAction).not.toHaveBeenCalledWith('CONCEDE', 'g-alone')
  })

  it('shows follow button when the table already has a newer game (B.10)', () => {
    setState({
      gameId: 'g-1',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-alice', name: 'Alice', controlled: false }),
          makePlayer({ playerId: 'p-bob', name: 'Bob', controlled: false }),
        ],
      }),
      gameEnd: {
        gameInfo: 'Alice has won the game',
        matchInfo: 'Alice won the match!',
        won: false,
        matchView: { endTime: '2026-08-29T23:50:00Z' },
      },
      lobby: {
        type: 'lobby',
        tables: [{ tableId: 't-1', games: ['g-1', 'g-2'] }],
        users: [],
        serverMessages: [],
      } as unknown as never,
    })

    render(<GameEndDialog />)
    expect(screen.getByText(/La partida cambió/i)).toBeDefined()
    const follow = screen.getByRole('button', { name: /Seguir partida/i })
    expect(follow).toBeDefined()
    fireEvent.click(follow)
    expect(watchGame).toHaveBeenCalledWith('g-2')
  })

  it('hides follow button when the watched game is the only one (B.10)', () => {
    setState({
      gameId: 'g-1',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-alice', name: 'Alice', controlled: false }),
          makePlayer({ playerId: 'p-bob', name: 'Bob', controlled: false }),
        ],
      }),
      gameEnd: {
        gameInfo: 'Alice has won the game',
        matchInfo: 'Alice won the match!',
        won: false,
        matchView: { endTime: '2026-08-29T23:50:00Z' },
      },
      lobby: {
        type: 'lobby',
        tables: [{ tableId: 't-1', games: ['g-1'] }],
        users: [],
        serverMessages: [],
      } as unknown as never,
    })

    render(<GameEndDialog />)
    expect(screen.queryByRole('button', { name: /Seguir partida/i })).toBeNull()
    expect(screen.getByRole('button', { name: /Volver al lobby/i })).toBeDefined()
  })

  it.each([
    ['the first game of a best-of-three lost', 0, 'Rival [1-0], Hero [0-1]', '0–1'],
    ['one game each', 1, 'Hero [1-1], Rival [1-1]', '1–1'],
    ['a draw in the match', 1, 'Rival [1-1-1], Hero [1-1-1]', '1–1'],
    ['a draw and no game lost', 1, 'Hero [1-1-0], Rival [0-1-1]', '1–0'],
    ['a rival whose name ends like mine', 1, 'SuperHero [0-1], Hero [1-0]', '1–0'],
  ])('GME-9: the score counts the games I lost: %s', (_case, wins, result, score) => {
    setState({
      game: makeGameView({ players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })] }),
      gameEnd: { won: false, wins, loses: 0, winsNeeded: 2, matchView: { result, endTime: null } },
    })
    render(<GameEndDialog />)
    expect(screen.getByText(new RegExp(`Marcador: ${score} `))).toBeDefined()
  })

  describe('with another game in progress', () => {
    const over = { won: true, matchInfo: 'Hero won the match!', matchView: { endTime: '2026-08-29T23:50:00Z' } }
    const game = makeGameView({ players: [makePlayer({ playerId: 'p-hero', name: 'Hero', controlled: true })] })

    it('GME-6: the end dialog offers the other game, the one that waits first', () => {
      upsertMatch('B', { tableName: 'Table B' })
      upsertMatch('C', { tableName: 'Table C', waiting: 'prompt' })
      setState({ game, gameEnd: over as never })
      render(<GameEndDialog />)
      const go = screen.getByTestId('end-go-to-game')
      expect(go.textContent).toContain('Table C')
      fireEvent.click(go)
      expect(getState().gameId).toBe('C')
      expect(getState().gameEnd).toBeNull()
    })

    it('GME-6: it offers no finished game, and nothing while the match goes on', () => {
      upsertMatch('B', { tableName: 'Table B', ended: over as never })
      setState({ game, gameEnd: over as never })
      const first = render(<GameEndDialog />)
      expect(screen.queryByTestId('end-go-to-game')).toBeNull()
      first.unmount()
      upsertMatch('B', { ended: null })
      setState({ gameEnd: { won: true, matchView: {}, wins: 1, winsNeeded: 2 } as never })
      render(<GameEndDialog />)
      expect(screen.queryByTestId('end-go-to-game')).toBeNull()
    })
  })
})

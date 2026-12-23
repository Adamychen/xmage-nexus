import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as cmds from '../net/commands'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import type { GameView } from '../net/types'
import { soundManager } from '../audio/soundManager'
import { getState, setState } from './state'
import { loadActiveGame } from './persistence'
import { noteSideboardSubmitted } from './events/sideboard'
import { parkGame, switchToGame } from './matches'
import { handleMessage, reset, returnToLobby } from './store'
import { addLog } from './state'

vi.mock('../net/commands', async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>()
  return Object.fromEntries(Object.entries(real).map(([name, value]) => [
    name,
    typeof value === 'function' ? vi.fn().mockResolvedValue({ ok: true }) : value,
  ]))
})
vi.mock('../cards/cardImages', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  awaitCardMeta: vi.fn().mockResolvedValue(null),
}))

let messageId = 0

function event(method: string, objectId: string | null, data: unknown = {}) {
  handleMessage({ type: 'event', method, messageId: ++messageId, objectId, data } as never)
}

function view(overrides: Partial<GameView> = {}, me: Record<string, unknown> = {}): GameView {
  return makeGameView({
    turn: 3,
    step: 'UPKEEP',
    myPlayerId: 'me',
    canPlayObjects: { objects: {} },
    players: [
      makePlayer({ playerId: 'me', name: 'Alice', controlled: true, hasPriority: true, ...me }),
      makePlayer({ playerId: 'opp', name: 'Ana', controlled: false, hasPriority: false }),
    ],
    ...overrides,
  })
}

function start(gameId: string, tableId: string) {
  event('START_GAME', gameId, { gameId, currentTableId: tableId, parentTableId: null })
}

function open(gameId: string, tableId: string, v = view()) {
  start(gameId, tableId)
  event('GAME_INIT', gameId, { gameView: v })
}

const sent = (name: keyof typeof cmds) => vi.mocked(cmds[name] as (...args: unknown[]) => unknown).mock.calls

beforeEach(() => {
  reset()
  messageId = 0
  vi.clearAllMocks()
  setState({
    phase: 'lobby',
    settings: { ...getState().settings, smartStops: true, phaseStops: { yourTurn: {}, opponentTurn: {} }, autoSubmitSideboard: false },
  })
  open('A', 't-a')
})

describe('a new game', () => {
  it('GME-4: a game from another table is joined without taking the screen', () => {
    vi.clearAllMocks()
    start('B', 't-b')
    expect(getState().gameId).toBe('A')
    expect(getState().phase).toBe('game')
    expect(getState().matches.B.tableId).toBe('t-b')
    expect(sent('joinGame')).toEqual([['B']])
  })

  it('GME-4: the next game of the match on screen takes the screen', () => {
    start('A2', 't-a')
    expect(getState().gameId).toBe('A2')
    expect(Object.keys(getState().matches)).toEqual(['A2'])
  })

  it('GME-4: the next game of a match off screen stays off screen', () => {
    open('B', 't-b')
    start('B2', 't-b')
    expect(getState().gameId).toBe('A')
    expect(Object.keys(getState().matches).sort()).toEqual(['A', 'B2'])
  })

  it('GME-4: with no live game on screen a new game opens', () => {
    event('END_GAME_INFO', 'A', { won: true, matchView: { endTime: 1 } })
    expect(getState().matches.A).toBeUndefined()
    start('B', 't-b')
    expect(getState().gameId).toBe('B')
  })

  it('GME-4: a watched game gets no entry', () => {
    reset()
    setState({ phase: 'lobby' })
    event('WATCHGAME', 'W', { currentTableId: 't-w' })
    event('GAME_UPDATE', 'W', { gameView: view({}, { controlled: false }) })
    expect(getState().gameId).toBe('W')
    expect(getState().matches).toEqual({})
  })

  it('GME-4: a new game off screen gets the mana payment and remembered answer settings', () => {
    vi.clearAllMocks()
    open('B', 't-b')
    expect(sent('sendManaPaymentMode').length).toBeGreaterThan(0)
    expect(sent('sendManaPaymentMode').every(([, gameId]) => gameId === 'B')).toBe(true)
  })
})

describe('a game off screen', () => {
  beforeEach(() => {
    open('B', 't-b')
    vi.clearAllMocks()
  })

  it('GME-5: a prompt off screen marks the game and leaves the board alone', () => {
    const play = vi.spyOn(soundManager, 'play')
    const { game, feedback } = getState()
    const prompt = { message: 'Choose a target', targets: ['opp'], gameView: view() }
    event('GAME_TARGET', 'B', prompt)
    event('GAME_TARGET', 'B', prompt)
    expect(getState().matches.B.waiting).toBe('prompt')
    expect(getState().game).toBe(game)
    expect(getState().feedback).toBe(feedback)
    expect(play.mock.calls.filter(([key]) => key === 'prompt_open')).toHaveLength(1)
    play.mockRestore()
  })

  it('GME-5: an empty priority window off screen is passed by smart stops', () => {
    event('GAME_SELECT', 'B', { message: 'Priority', gameView: view() })
    expect(sent('sendPlayerBoolean')).toEqual([[false, 'B']])
    expect(getState().matches.B.waiting).toBeNull()
  })

  it('GME-5: an answer given in another window clears the mark', () => {
    setState({ settings: { ...getState().settings, smartStops: false } })
    event('GAME_SELECT', 'B', { message: 'Priority', gameView: view() })
    expect(getState().matches.B.waiting).toBe('prompt')
    event('GAME_UPDATE', 'B', { gameView: view() })
    expect(getState().matches.B.waiting).toBe('prompt')
    event('GAME_UPDATE', 'B', { gameView: view({}, { hasPriority: false }) })
    expect(getState().matches.B.waiting).toBeNull()
  })

  it('GME-5: an update keeps the mark of a prompt that is not a priority window', () => {
    event('GAME_TARGET', 'B', { message: 'Choose a target', targets: ['opp'], gameView: view() })
    event('GAME_UPDATE', 'B', { gameView: view({}, { hasPriority: false }) })
    expect(getState().matches.B.waiting).toBe('prompt')
    event('GAME_UPDATE', 'B', { gameView: view({ turn: 4 }) })
    expect(getState().matches.B.waiting).toBeNull()
  })

  it('GME-5: a rollback vote off screen waits for its game', () => {
    const request = {
      title: 'Rollback', message: 'Allow?', gameId: 'B', relatedUserName: 'Ana',
      button1Text: 'Accept', button1Action: 'ADD_PERMISSION_TO_ROLLBACK_TURN',
      button2Text: 'Deny', button2Action: 'DENY_PERMISSION_TO_ROLLBACK_TURN',
    }
    event('USER_REQUEST_DIALOG', 'B', request)
    expect(getState().matches.B.request).toEqual(request)
    expect(getState().matches.B.waiting).toBe('prompt')
    expect(getState().userRequest).toBeNull()
    expect(getState().rollbackVote).toBeNull()
  })

  it('GME-5: sideboarding off screen marks the game', async () => {
    event('SIDEBOARD', 't-b', { currentTableId: 't-b', time: 180, deck: { name: 'D', cards: {}, sideboard: {} } })
    await Promise.resolve()
    expect(getState().matches.B.waiting).toBe('sideboard')
    expect(getState().sideboardScreen).toBeNull()
    expect(getState().pendingSideboardScreen).toBeNull()
  })

  it('GME-5: automatic sideboard submission works off screen', async () => {
    setState({ settings: { ...getState().settings, autoSubmitSideboard: true } })
    event('SIDEBOARD', 't-b', { currentTableId: 't-b', time: 180, deck: { name: 'D', cards: {}, sideboard: {} } })
    await vi.waitFor(() => expect(sent('submitDeck')).toHaveLength(1))
    expect(sent('submitDeck')[0][0]).toBe('t-b')
    expect(getState().matches.B.waiting).toBeNull()
    expect(getState().sideboardScreen).toBeNull()
  })

  it('GME-6: a match that ends off screen is kept as finished', () => {
    event('GAME_TARGET', 'B', { message: 'Choose a target', targets: ['opp'], gameView: view() })
    event('GAME_OVER', 'B', { message: 'Ana won', winnerName: 'Ana' })
    const end = { won: false, matchInfo: 'Ana won the match', matchView: { endTime: 1 } }
    event('END_GAME_INFO', 'B', end)
    expect(getState().matches.B.ended).toEqual(end)
    expect(getState().matches.B.waiting).toBeNull()
    expect(getState().gameId).toBe('A')
    expect(getState().gameEnd).toBeNull()
  })

  it('GME-6: a game that ends off screen while its match goes on is not finished', () => {
    event('END_GAME_INFO', 'B', { won: false, matchView: {}, wins: 0, winsNeeded: 2 })
    expect(getState().matches.B.ended).toBeNull()
  })
})

describe('switching games', () => {
  const never = () => new Promise<never>(() => {})

  beforeEach(() => {
    open('B', 't-b', view({ turn: 7 }))
    vi.clearAllMocks()
    vi.mocked(cmds.joinGame).mockResolvedValue({ ok: true } as never)
    vi.mocked(cmds.getGameChatId).mockImplementation(async (gameId) => `chat-${gameId}`)
  })

  it('GME-3: switching never concedes', async () => {
    await switchToGame('B')
    await switchToGame('A')
    expect(sent('quitMatch')).toEqual([])
    expect(sent('sendPlayerAction').filter(([action]) => action === 'CONCEDE')).toEqual([])
    expect(Object.keys(getState().matches).sort()).toEqual(['A', 'B'])
  })

  it('GME-3: switching shows the other board at once and joins its game', () => {
    vi.mocked(cmds.joinGame).mockImplementation(never)
    const board = getState().matches.B.view
    void switchToGame('B')
    expect(getState().gameId).toBe('B')
    expect(getState().phase).toBe('game')
    expect(getState().game).toBe(board)
    expect(getState().game?.turn).toBe(7)
    expect(sent('joinGame')).toEqual([['B']])
    expect(loadActiveGame()?.gameId).toBe('B')
  })

  it('GME-3: leaving a pending decision marks the game that is left', async () => {
    event('GAME_TARGET', 'A', { message: 'Choose a target', targets: ['opp'], gameView: view() })
    expect(getState().feedback).not.toBeNull()
    await switchToGame('B')
    expect(getState().matches.A.waiting).toBe('prompt')
    expect(getState().matches.B.waiting).toBeNull()
  })

  it('GME-3: leaving a game with nothing pending does not mark it', async () => {
    event('GAME_UPDATE', 'A', { gameView: view({}, { hasPriority: false }) })
    await switchToGame('B')
    expect(getState().matches.A.waiting).toBeNull()
  })

  it("GME-3: coming back restores that game's log", async () => {
    addLog('partida', 'Alice plays Forest', 'A')
    await switchToGame('B')
    expect(getState().log.some((e) => e.text === 'Alice plays Forest')).toBe(false)
    await switchToGame('A')
    expect(getState().log.some((e) => e.text === 'Alice plays Forest')).toBe(true)
  })

  it('GME-3: nothing of the previous board stays open', async () => {
    event('GAME_TARGET', 'A', { message: 'Choose a target', targets: ['opp'], gameView: view() })
    setState({
      userRequest: { title: 'x', message: '', buttons: [] }, viewer: { title: 'x', cards: [] },
      playerMenu: { playerId: 'opp', x: 0, y: 0 }, waitingFor: 'Ana', playableIds: ['c'], rollbackDialogOpen: true,
    })
    await switchToGame('B')
    const s = getState()
    for (const key of ['feedback', 'combat', 'userRequest', 'viewer', 'playerMenu', 'rollbackVote', 'libraryPlan', 'waitingFor', 'gameEnd'] as const) {
      expect(s[key], key).toBeNull()
    }
    expect(s.playableIds).toEqual([])
    expect(s.rollbackDialogOpen).toBe(false)
  })

  it('GME-3: a request left open is still there on the way back', async () => {
    const userRequest = { title: 'Show hand', message: '', gameId: 'A', buttons: [] }
    setState({ userRequest })
    await switchToGame('B')
    expect(getState().matches.A.waiting).toBe('prompt')
    await switchToGame('A')
    expect(getState().userRequest).toEqual(userRequest)
  })

  it('GME-3: a game the server no longer has goes away', async () => {
    vi.mocked(cmds.joinGame).mockResolvedValue({ ok: false } as never)
    await switchToGame('B')
    expect(getState().matches.B).toBeUndefined()
    expect(getState().matches.A).toBeDefined()
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeTruthy()
  })

  it('GME-3: late replies of a game already left are ignored', async () => {
    let refuseB: (reply: unknown) => void = () => {}
    let chatB: (id: string) => void = () => {}
    vi.mocked(cmds.joinGame).mockImplementation((id) => (id === 'B' ? new Promise((r) => { refuseB = r }) : Promise.resolve({ ok: true })) as never)
    vi.mocked(cmds.getGameChatId).mockImplementation((id) => (id === 'B' ? new Promise((r) => { chatB = r }) : Promise.resolve('chat-A')))
    const toB = switchToGame('B')
    await switchToGame('A')
    refuseB({ ok: false })
    chatB('chat-B')
    await toB
    await vi.waitFor(() => expect(getState().gameChatId).toBe('chat-A'))
    expect(getState().gameId).toBe('A')
    expect(getState().phase).toBe('game')
    expect(sent('joinChat')).not.toContainEqual(['chat-B'])
  })

  it('GME-3: switching to a game in sideboarding opens it with the time left', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      event('SIDEBOARD', 't-b', { currentTableId: 't-b', time: 180, deck: { name: 'D', cards: {}, sideboard: {} } })
      await vi.waitFor(() => expect(getState().matches.B.sideboard).not.toBeNull())
      vi.setSystemTime(Date.now() + 30_000)
      await switchToGame('B')
      expect(getState().sideboardScreen?.tableId).toBe('t-b')
      expect(getState().sideboardScreen?.timeLeft).toBe(150)
    } finally {
      vi.useRealTimers()
    }
  })

  it('GME-3: a sideboard left open waits for the player to come back', async () => {
    event('SIDEBOARD', 't-a', { currentTableId: 't-a', time: 180, deck: { name: 'D', cards: {}, sideboard: {} } })
    await vi.waitFor(() => expect(getState().sideboardScreen).not.toBeNull())
    await switchToGame('B')
    expect(getState().sideboardScreen).toBeNull()
    expect(getState().matches.A.waiting).toBe('sideboard')
    await switchToGame('A')
    expect(getState().sideboardScreen?.tableId).toBe('t-a')
  })

  it('GME-3: a sideboard already sent is not asked for again', async () => {
    event('SIDEBOARD', 't-a', { currentTableId: 't-a', time: 180, deck: { name: 'D', cards: {}, sideboard: {} } })
    await vi.waitFor(() => expect(getState().sideboardScreen).not.toBeNull())
    noteSideboardSubmitted(getState().sideboardScreen!)
    await switchToGame('B')
    expect(getState().matches.A.waiting).toBeNull()
    expect(getState().matches.A.sideboard).toBeNull()
  })

  it('GME-5: a sideboard that resolves after switching away does not open over the other game', async () => {
    event('SIDEBOARD', 't-a', { currentTableId: 't-a', time: 180, deck: { name: 'D', cards: {}, sideboard: {} } })
    await switchToGame('B')
    await vi.waitFor(() => expect(getState().matches.A.sideboard).not.toBeNull())
    expect(getState().sideboardScreen).toBeNull()
    expect(getState().matches.A.waiting).toBe('sideboard')
  })

  it('GME-3: a request that waited opens with its game', async () => {
    event('USER_REQUEST_DIALOG', 'B', { title: 'Show hand', message: 'Allow?', gameId: 'B', button1Text: 'Yes', button1Action: 'X' })
    await switchToGame('B')
    expect(getState().userRequest?.title).toBe('Show hand')
    expect(getState().matches.B.request).toBeNull()
  })

  it('GME-6: opening a finished game shows its end dialog without joining', async () => {
    const end = { won: false, matchInfo: 'Ana won the match', matchView: { endTime: 1 } }
    event('END_GAME_INFO', 'B', end)
    vi.clearAllMocks()
    await switchToGame('B')
    expect(getState().gameEnd).toEqual(end)
    expect(getState().game?.turn).toBe(7)
    expect(sent('joinGame')).toEqual([])
    await switchToGame('A')
    expect(getState().matches.B).toBeUndefined()
  })

  it('GME-3: switching away from a watched game stops watching it', async () => {
    parkGame()
    event('WATCHGAME', 'W', { currentTableId: 't-w' })
    event('GAME_UPDATE', 'W', { gameView: view({}, { controlled: false }) })
    await switchToGame('B')
    expect(sent('stopWatching')).toEqual([['W']])
    expect(getState().gameId).toBe('B')
  })

  it('GME-7: going to the lobby keeps the game', () => {
    parkGame()
    expect(getState().phase).toBe('lobby')
    expect(getState().gameId).toBeNull()
    expect(getState().matches.A).toBeDefined()
    expect(sent('quitMatch')).toEqual([])
    expect(sent('sendPlayerAction')).toEqual([])
    expect(loadActiveGame()).toBeNull()
  })

  it('GME-7: a parked game does not pull the player back', () => {
    parkGame()
    event('GAME_UPDATE', 'A', { gameView: view() })
    event('GAME_INIT', 'A', { gameView: view() })
    start('A', 't-a')
    expect(getState().phase).toBe('lobby')
  })

  it('GME-3: leaving a match removes it', () => {
    returnToLobby()
    expect(getState().matches.A).toBeUndefined()
    expect(getState().matches.B).toBeDefined()
  })
})

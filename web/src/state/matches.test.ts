import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as cmds from '../net/commands'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import type { GameView } from '../net/types'
import { soundManager } from '../audio/soundManager'
import { getState, setState } from './state'
import { loadActiveGame } from './persistence'
import { noteSideboardDraft, noteSideboardSubmitted } from './events/sideboard'
import { parkGame, switchToGame, upsertMatch } from './matches'
import { applyGameplayPreset, handleMessage, reset, returnToLobby, setSetting } from './store'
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

  it('GME-5, SET-17: the own upkeep off screen is passed with a spell in hand, and main 1 waits for the player', () => {
    const shock = { basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [{ id: 'c', value: 'Cast Shock' }], other: [] }
    const mine = (step: string) => view({ step, canPlayObjects: { objects: { shock } } }, { isActive: true })
    event('GAME_SELECT', 'B', { message: 'Priority', gameView: mine('UPKEEP') })
    event('GAME_SELECT', 'B', { message: 'Priority', gameView: mine('DRAW') })
    expect(sent('sendPlayerBoolean')).toEqual([[false, 'B'], [false, 'B']])
    expect(getState().matches.B.waiting).toBeNull()
    event('GAME_SELECT', 'B', { message: 'Priority', gameView: mine('PRECOMBAT_MAIN') })
    expect(sent('sendPlayerBoolean')).toHaveLength(2)
    expect(getState().matches.B.waiting).toBe('prompt')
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
    event('GAME_OVER', 'B', { message: 'Player Ana is the winner' })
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
    vi.mocked(cmds.gamePresence).mockResolvedValueOnce('gone')
    expect(await switchToGame('B')).toBe(false)
    expect(getState().matches.B).toBeUndefined()
    expect(getState().matches.A).toBeDefined()
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeTruthy()
  })

  it('GME-3: a link failure keeps the game to try again', async () => {
    event('GAME_ASK', 'B', { gameView: view(), message: 'Draw a card?' })
    vi.mocked(cmds.joinGame).mockRejectedValueOnce(new Error('socket closed'))
    expect(await switchToGame('B')).toBe(false)
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeTruthy()
    expect(getState().matches.B.waiting).toBe('prompt')
    expect(getState().leftGames.B).toBeUndefined()
  })

  it('GME-3: a match between games is not taken for gone', async () => {
    event('END_GAME_INFO', 'B', { won: false, matchView: {}, wins: 0, winsNeeded: 2 })
    vi.mocked(cmds.gamePresence).mockResolvedValue('gone')
    expect(await switchToGame('B')).toBe(true)
    expect(getState().gameId).toBe('B')
    vi.mocked(cmds.gamePresence).mockResolvedValue('here')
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

describe('a setting changed while a game is off screen', () => {
  const changeEverySetting = () => {
    const { settings } = getState()
    setSetting('manaPayment', { ...settings.manaPayment, auto: !settings.manaPayment.auto })
    setSetting('holdPriority', !settings.holdPriority)
    setSetting('autoAnswers', [{ id: 'r', pattern: 'Pay?', answer: true, key: 'Pay?' }])
    setSetting('phaseStops', { yourTurn: { upkeep: true }, opponentTurn: {} } as never)
  }
  const gamesSent = (name: 'sendManaPaymentMode' | 'sendPlayerAction', action?: string) =>
    sent(name).filter(([sentAction]) => !action || sentAction === action).map(([, gameId]) => gameId).sort()

  it('SET-19: reaches a game parked while its player is in the lobby', () => {
    parkGame()
    vi.clearAllMocks()
    changeEverySetting()
    expect(gamesSent('sendManaPaymentMode')).toEqual(['A'])
    expect(gamesSent('sendPlayerAction', 'HOLD_PRIORITY')).toEqual(['A'])
    expect(gamesSent('sendPlayerAction', 'REQUEST_AUTO_ANSWER_TEXT_YES')).toEqual(['A'])
    expect(sent('updatePreferences').length).toBeGreaterThan(0)
  })

  it('SET-19: reaches the game on screen and the one at another table', () => {
    open('B', 't-b')
    vi.clearAllMocks()
    changeEverySetting()
    expect(gamesSent('sendManaPaymentMode')).toEqual(['A', 'B'])
    expect(gamesSent('sendPlayerAction', 'HOLD_PRIORITY')).toEqual(['A', 'B'])
    expect(gamesSent('sendPlayerAction', 'REQUEST_AUTO_ANSWER_TEXT_YES')).toEqual(['A', 'B'])
  })

  it('SET-19: a preset reaches a parked game too, with the preferences sent once', () => {
    parkGame()
    vi.clearAllMocks()
    applyGameplayPreset('manual')
    expect(new Set(gamesSent('sendManaPaymentMode'))).toEqual(new Set(['A']))
    expect(gamesSent('sendPlayerAction', 'UNHOLD_PRIORITY')).toEqual(['A'])
    expect(sent('updatePreferences')).toHaveLength(1)
  })

  it('SET-19: a watched game gets nothing', () => {
    reset()
    setState({ phase: 'lobby' })
    event('WATCHGAME', 'W', { currentTableId: 't-w' })
    event('GAME_INIT', 'W', { gameView: view({}, { controlled: false }) })
    vi.clearAllMocks()
    changeEverySetting()
    applyGameplayPreset('manual')
    expect(sent('sendManaPaymentMode')).toEqual([])
    expect(sent('sendPlayerAction')).toEqual([])
    expect(sent('updatePreferences')).toEqual([])
  })

  it('SET-19: a game that is over gets nothing', () => {
    parkGame()
    event('GAME_OVER', 'A', { gameView: view() })
    vi.clearAllMocks()
    changeEverySetting()
    expect(sent('sendManaPaymentMode')).toEqual([])
    expect(sent('sendPlayerAction')).toEqual([])
    expect(sent('updatePreferences')).toEqual([])
  })
})

describe('the lobby list', () => {
  const table = (overrides: Record<string, unknown> = {}) => ({
    tableId: 't-b', tableName: 'Table B', tableState: 'DUELING', isTournament: false, games: ['B1', 'B'],
    seats: [{ playerName: 'alice' }, { playerName: 'Ana' }], ...overrides,
  })
  const lobby = (...tables: unknown[]) => handleMessage({ type: 'lobby', roomId: 'r', tables, users: [] } as never)
  const tableA = table({ tableId: 't-a', tableName: 'Table A', games: ['A'] })

  beforeEach(() => {
    setState({ conn: { username: 'Alice' } as never })
    vi.clearAllMocks()
    vi.mocked(cmds.joinGame).mockResolvedValue({ ok: true } as never)
  })

  it('GME-7: after a reload the other games come back with their alert', () => {
    lobby(tableA, table())
    lobby(tableA, table())
    expect(sent('joinGame')).toEqual([['B']])
    expect(getState().matches.B).toMatchObject({ tableId: 't-b', tableName: 'Table B', waiting: null })
    event('GAME_ASK', 'B', { message: 'Mulligan?', gameView: view() })
    expect(getState().matches.B.waiting).toBe('prompt')
    expect(getState().gameId).toBe('A')
  })

  it('GME-7: the game being reopened after a reload is not joined twice', () => {
    setState({ phase: 'lobby', gameId: null, game: null, matches: {}, resumingGameId: 'A' })
    lobby(tableA)
    expect(sent('joinGame')).toEqual([])
    event('GAME_INIT', 'A', { gameView: view() })
    expect(getState().gameId).toBe('A')
    expect(getState().phase).toBe('game')
  })

  it('GME-7: a table I only host, a tournament and a game I left are not listed', () => {
    lobby(
      tableA,
      table({ tableId: 't-h', games: ['H'], controllerName: 'Alice', seats: [{ playerName: 'Ana' }, { playerName: 'Bob' }] }),
      table({ tableId: 't-t', games: ['T'], isTournament: true }),
    )
    expect(Object.keys(getState().matches)).toEqual(['A'])
    returnToLobby()
    lobby(tableA)
    expect(getState().matches).toEqual({})
  })

  it('GME-7: a match that just ended does not come back from a late lobby list', () => {
    event('END_GAME_INFO', 'A', { won: true, matchView: { endTime: 1 } })
    lobby(tableA)
    expect(getState().matches).toEqual({})
  })

  it('GME-7: a game whose table is gone from the lobby goes away', () => {
    lobby(tableA, table())
    lobby(tableA)
    expect(Object.keys(getState().matches)).toEqual(['A'])
  })

  it('GME-7: a game that just started survives a lobby list without it', () => {
    start('N', 't-n')
    lobby(tableA)
    expect(getState().matches.N).toBeDefined()
  })

  it('GME-6: a finished match stays although its table is gone', () => {
    lobby(tableA, table())
    event('END_GAME_INFO', 'B', { won: false, matchView: { endTime: 1 } })
    lobby(tableA)
    expect(getState().matches.B.ended).not.toBeNull()
  })

  it('GME-7: a multiplayer game I was eliminated from is not listed after a reload', () => {
    const others = ['o1', 'o2', 'o3'].map((id) => makePlayer({ playerId: id, name: id, controlled: false }))
    const out = makePlayer({ playerId: 'me', name: 'Alice', controlled: true, hasLeft: true })
    lobby(tableA, table(), table({ tableId: 't-d', games: ['D'] }))
    event('GAME_UPDATE', 'B', { gameView: view({ players: [out, ...others] }) })
    event('GAME_UPDATE', 'D', { gameView: view({ players: [out, others[0]] }) })
    expect(Object.keys(getState().matches).sort()).toEqual(['A', 'D'])
  })
})

describe('leaving one game never gives up another', () => {
  it('GME-7: returning to the lobby from a game keeps the seat at a waiting table', () => {
    setState({ stagingTableId: 't-b' })
    returnToLobby()
    expect(sent('leaveTable')).toEqual([])
    expect(getState().stagingTableId).toBe('t-b')
  })

  it('GME-7: a waiting table whose game starts off screen is no longer a waiting table', () => {
    setState({ stagingTableId: 't-b', stagingIsTournament: false })
    start('B', 't-b')
    expect(getState().gameId).toBe('A')
    expect(getState().stagingTableId).toBeNull()
    returnToLobby()
    expect(sent('leaveTable')).toEqual([])
    expect(getState().matches.B).toBeDefined()
  })
})

describe('which game opens', () => {
  it('GME-4: the game of the waiting room opens although an old game is still being reopened', () => {
    reset()
    setState({ phase: 'staging', stagingTableId: 't-n', resumingGameId: 'old' })
    open('N', 't-n')
    expect(getState().phase).toBe('game')
    expect(getState().gameId).toBe('N')
    expect(getState().resumingGameId).toBeNull()
  })

  it('GME-4: a game the lobby list named first still opens from its waiting room', () => {
    reset()
    setState({ phase: 'staging', stagingTableId: 't-n' })
    upsertMatch('N', { tableId: 't-n', inLobby: true })
    open('N', 't-n')
    expect(getState().gameId).toBe('N')
  })

  it('GME-4: the next game of the match on screen opens although the lobby list named it first', () => {
    upsertMatch('A2', { tableId: 't-a', inLobby: true })
    open('A2', 't-a')
    expect(getState().gameId).toBe('A2')
    expect(Object.keys(getState().matches)).toEqual(['A2'])
  })

  it('GME-4: a finished match on screen does not hold a new game back', () => {
    upsertMatch('A', { ended: { won: true } as never })
    open('C', 't-c')
    expect(getState().gameId).toBe('C')
  })
})

describe('a request off screen', () => {
  const rollback = { gameId: 'B', title: 'Rollback', message: 'Rollback 1 turn?', relatedUserName: 'Ana', button1Text: 'Accept', button1Action: 'ADD_PERMISSION_TO_ROLLBACK_TURN', button2Text: 'Deny', button2Action: 'DENY_PERMISSION_TO_ROLLBACK_TURN' }
  beforeEach(() => open('B', 't-b'))

  it('GME-5: an open vote stops the automatic pass, as on screen', () => {
    event('USER_REQUEST_DIALOG', 'B', rollback)
    event('GAME_SELECT', 'B', { gameView: view(), message: 'Upkeep', options: {} })
    expect(sent('sendPlayerBoolean')).toEqual([])
    expect(getState().matches.B.waiting).toBe('prompt')
  })

  it('GME-5: a vote left open on screen stops the automatic pass too', async () => {
    await switchToGame('B')
    event('USER_REQUEST_DIALOG', 'B', rollback)
    await switchToGame('A')
    vi.clearAllMocks()
    event('GAME_SELECT', 'B', { gameView: view(), message: 'Upkeep', options: {} })
    expect(sent('sendPlayerBoolean')).toEqual([])
    expect(getState().matches.B.waiting).toBe('prompt')
  })

  it('GME-5: an answered prompt or a new turn does not clear the mark of a request', () => {
    event('USER_REQUEST_DIALOG', 'B', { title: 'Hand', message: 'Show your hand?', button1Text: 'Yes', button1Action: 'X' })
    event('GAME_SELECT', 'B', { gameView: view(), message: 'Upkeep', options: {} })
    expect(sent('sendPlayerBoolean')).toHaveLength(1)
    event('GAME_UPDATE', 'B', { gameView: view({ turn: 4 }, { hasPriority: false }) })
    expect(getState().matches.B.waiting).toBe('prompt')
  })
})

describe('sideboarding and going to another game', () => {
  it('GME-3: the changes made to the deck are still there on the way back', async () => {
    open('B', 't-b')
    const screen = { deckName: 'D', maindeck: [], sideboard: [], tableId: 't-a', parentTableId: null, timeLeft: 100, receivedAt: Date.now(), limited: false }
    setState({ sideboardScreen: screen })
    const draft = { main: [{ cardName: 'Island', setCode: 'IKO', cardNumber: '263', amount: 3 }], side: [] }
    noteSideboardDraft(screen, draft)
    await switchToGame('B')
    await switchToGame('A')
    expect(getState().sideboardScreen?.draft).toEqual(draft)
  })
})

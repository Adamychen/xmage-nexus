import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canUndoMana, undoMana, MANA_UNDO_ANSWER_MS, MANA_UNDO_REFRESH_MS } from './manaUndo'
import { getState, setState } from './state'
import { handleMessage, reset } from './store'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import * as cmds from '../net/commands'
import type { GameView, PlayerView } from '../net/types'
import type { RollbackVote } from './rollbackVote'

vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  sendPlayerAction: vi.fn().mockResolvedValue({ ok: true }),
  sendPlayerUUID: vi.fn().mockResolvedValue({ ok: true }),
  sendPlayerBoolean: vi.fn().mockResolvedValue({ ok: true }),
}))

const GAME = 'g-1'
const EMPTY_POOL = { red: 0, green: 0, blue: 0, white: 0, black: 0, colorless: 0 }

function view(me: Partial<PlayerView> = {}, game: Partial<GameView> = {}): GameView {
  return makeGameView({
    turn: 3,
    step: 'PRECOMBAT_MAIN',
    players: [
      makePlayer({
        playerId: 'me', name: 'Me', controlled: true, hasPriority: true, isActive: true, statesSavedSize: 2,
        manaPool: { ...EMPTY_POOL, green: 3 }, ...me,
      }),
      makePlayer({ playerId: 'opp', name: 'Opp', controlled: false, hasPriority: false, statesSavedSize: 2, manaPool: { ...EMPTY_POOL, red: 1 } }),
    ],
    ...game,
  })
}

const tapped = () => view()
const restored = () => view({ statesSavedSize: -1, manaPool: EMPTY_POOL })

let messageId = 0
function receive(method: string, gameView: GameView, objectId = GAME) {
  messageId += 1
  handleMessage({ type: 'event', method, objectId, messageId, data: method === 'GAME_SELECT' ? { gameView, message: 'Play spells and abilities', options: {} } : gameView } as never)
}

const flush = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  reset()
  vi.clearAllMocks()
  messageId = 0
  const game = tapped()
  setState({ phase: 'game', gameId: GAME, game, priorityRequest: game, settings: { ...getState().settings, smartStops: true } })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('MNA-19: when the undo is offered', () => {
  it('MNA-19: with own floating mana, own priority and an empty stack', () => {
    expect(canUndoMana(getState())).toBe(true)
  })

  const vote = (over: Partial<RollbackVote>): RollbackVote => ({
    gameId: GAME, outcome: 'voting', hidden: false, myVote: 'accepted', ...over,
  } as unknown as RollbackVote)

  const hidden: Array<[string, () => void]> = [
    ['nothing saved to go back to (-1)', () => setState({ game: view({ statesSavedSize: -1 }) })],
    ['a saved state of zero', () => setState({ game: view({ statesSavedSize: 0 }) })],
    ['no floating mana', () => setState({ game: view({ manaPool: EMPTY_POOL }) })],
    ['something on the stack', () => setState({ game: view({}, { stack: { s1: { id: 's1', name: 'Shock' } } as unknown as GameView['stack'] }) })],
    ['priority elsewhere', () => setState({ game: view({ hasPriority: false }) })],
    ['a spectator', () => setState({ game: view({ controlled: false }) })],
    ['no game', () => setState({ game: null })],
    ['no game id', () => setState({ gameId: null })],
    ['a payment or any other prompt open', () => setState({ feedback: { method: 'GAME_PLAY_MANA', mode: 'mana', gameId: GAME } as never })],
    ['attackers being chosen', () => setState({ combat: { mode: 'attack', selectable: ['a1'], chosen: [] } as never })],
    ['a request dialog open', () => setState({ userRequest: { title: 'x' } as never })],
    ['a rollback vote on screen', () => setState({ rollbackVote: vote({}) })],
    ['a rollback vote put aside but still open', () => setState({ rollbackVote: vote({ hidden: true }) })],
    ['a finished game', () => setState({ gameEnd: {} as never })],
  ]
  it.each(hidden)('MNA-19: not with %s', (_, arrange) => {
    arrange()
    expect(canUndoMana(getState())).toBe(false)
  })

  it('MNA-19: the opponent having something saved is not mine to undo', () => {
    setState({ game: view({ statesSavedSize: -1 }) })
    expect(getState().game?.players?.[1].statesSavedSize).toBe(2)
    expect(canUndoMana(getState())).toBe(false)
  })
})

describe('MNA-19: what one press does', () => {
  it('MNA-19: the view the server answers with is the old one, so a fresh one is asked for', async () => {
    void undoMana()
    await flush()
    expect(cmds.sendPlayerAction).toHaveBeenCalledWith('UNDO', GAME)
    expect(cmds.sendPlayerUUID).not.toHaveBeenCalled()
    expect(getState().manaUndo).toEqual({ gameId: GAME, asked: false })

    receive('GAME_UPDATE', tapped())
    // The id of the game is no card, player or target: the server asks for priority again with the real state.
    expect(cmds.sendPlayerUUID).toHaveBeenCalledWith(GAME, GAME)
    expect(getState().manaUndo).toEqual({ gameId: GAME, asked: true })

    receive('GAME_SELECT', restored())
    expect(getState().game?.players?.[0].manaPool.green).toBe(0)
    expect(getState().manaUndo).toBeNull()
    expect(canUndoMana(getState())).toBe(false)
    expect(cmds.sendPlayerUUID).toHaveBeenCalledTimes(1)
  })

  it('MNA-19: nothing else is sent when the answer already is the restored state', async () => {
    void undoMana()
    await flush()
    receive('GAME_UPDATE', restored())
    expect(getState().manaUndo).toBeNull()
    await vi.advanceTimersByTimeAsync(MANA_UNDO_ANSWER_MS + MANA_UNDO_REFRESH_MS)
    expect(cmds.sendPlayerUUID).not.toHaveBeenCalled()
  })

  it('MNA-19: a tap still on its way does not count as the answer', async () => {
    void undoMana()
    await flush()
    receive('GAME_SELECT', tapped())
    expect(getState().manaUndo).toEqual({ gameId: GAME, asked: false })
    expect(cmds.sendPlayerUUID).not.toHaveBeenCalled()
    receive('GAME_UPDATE', tapped())
    expect(cmds.sendPlayerUUID).toHaveBeenCalledTimes(1)
  })

  it('MNA-19: a second press while the first is being answered sends nothing', async () => {
    void undoMana()
    void undoMana()
    await flush()
    expect(cmds.sendPlayerAction).toHaveBeenCalledTimes(1)
  })

  it('MNA-19: a press that is no longer allowed sends nothing', async () => {
    setState({ game: view({ hasPriority: false }) })
    void undoMana()
    await flush()
    expect(cmds.sendPlayerAction).not.toHaveBeenCalled()
  })

  it('MNA-19: the server staying silent is asked once, and the button comes back', async () => {
    void undoMana()
    await flush()
    await vi.advanceTimersByTimeAsync(MANA_UNDO_ANSWER_MS)
    expect(cmds.sendPlayerUUID).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(MANA_UNDO_REFRESH_MS)
    expect(getState().manaUndo).toBeNull()
    expect(canUndoMana(getState())).toBe(true)
    expect(cmds.sendPlayerUUID).toHaveBeenCalledTimes(1)
  })

  it('MNA-19: a fresh view that changed nothing leaves the button as it was', async () => {
    void undoMana()
    await flush()
    receive('GAME_UPDATE', tapped())
    receive('GAME_SELECT', tapped())
    expect(getState().manaUndo).toBeNull()
    expect(canUndoMana(getState())).toBe(true)
  })

  it('MNA-19: nothing is asked once the player has gone on to something else', async () => {
    void undoMana()
    await flush()
    setState({ feedback: { method: 'GAME_TARGET', mode: 'target', gameId: GAME } as never })
    await vi.advanceTimersByTimeAsync(MANA_UNDO_ANSWER_MS)
    expect(cmds.sendPlayerUUID).not.toHaveBeenCalled()
    expect(getState().manaUndo).toBeNull()
  })

  it('MNA-19: switching to another game leaves the first one alone', async () => {
    void undoMana()
    await flush()
    setState({ gameId: 'g-2', manaUndo: null })
    expect(canUndoMana(getState())).toBe(true)
    await vi.advanceTimersByTimeAsync(MANA_UNDO_ANSWER_MS)
    expect(cmds.sendPlayerUUID).not.toHaveBeenCalled()
    expect(getState().manaUndo).toBeNull()
  })

  it('MNA-19: a refused send says so and gives the button back', async () => {
    vi.mocked(cmds.sendPlayerAction).mockResolvedValueOnce({ ok: false, error: 'nope' } as never)
    await undoMana()
    expect(getState().error).toBe('nope')
    expect(getState().manaUndo).toBeNull()
  })

  it('MNA-19: smart stops pass nothing on the old view nor on the restored one', async () => {
    const withLands = (g: GameView) => ({ ...g, canPlayObjects: { objects: { h1: { basicCastAbilities: ['a'] } } }, myHand: { h1: { id: 'h1', name: 'Bear' } } }) as unknown as GameView
    void undoMana()
    await flush()
    receive('GAME_UPDATE', withLands(tapped()))
    receive('GAME_SELECT', withLands(restored()))
    await flush()
    expect(cmds.sendPlayerBoolean).not.toHaveBeenCalled()
  })
})

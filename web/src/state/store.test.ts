import { beforeEach, describe, expect, it, vi } from 'vitest'
import { joinGame, sendManaPaymentMode, sendPlayerAction, sendPlayerBoolean, sendPlayerUUID, updatePreferences } from '../net/commands'
import { makeCard, makeGameView, makePermanent, makePlayer, minimalGameView, playerGameView } from '../__fixtures__/gameViews'
import { DEFAULT_PHASE_STOPS, clonePhaseStops, togglePhaseStop } from '../game/phaseStops'
import { getState, setState, addLog } from './state'
import { applyGameplayPreset, handleMessage, maybeAutoPass, reset, setSetting, returnToLobby, enterTableChat, exitTableChat, openStagingTable, leaveStagingTable, enterTournamentChat, exitTournamentChat } from './store'
import { handleWatchGame } from './events/game'
import { t } from '../i18n'
import { getTableChatId, getTournamentChatId, joinChat, leaveChat, leaveTable } from '../net/commands'
import { loadActiveGame, loadGameplayPreset, loadPhaseStops, saveGameplayPreset } from './persistence'

vi.mock('../net/commands', () => ({
  setGateway: vi.fn(),
  getGateway: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  getGameTypes: vi.fn(),
  getPlayerTypes: vi.fn(),
  getDeckTypes: vi.fn(),
  getRoomChatId: vi.fn(),
  getGameChatId: vi.fn().mockResolvedValue(undefined),
  getTableChatId: vi.fn().mockResolvedValue(undefined),
  getTournamentChatId: vi.fn().mockResolvedValue(undefined),
  joinChat: vi.fn(),
  leaveChat: vi.fn(),
  sendChatMessage: vi.fn(),
  createTable: vi.fn(),
  joinTable: vi.fn(),
  startMatch: vi.fn(),
  watchTable: vi.fn(),
  watchGame: vi.fn(),
  joinGame: vi.fn(),
  stopWatching: vi.fn(),
  leaveTable: vi.fn(),
  removeTable: vi.fn(),
  submitDeck: vi.fn().mockResolvedValue({ ok: true }),
  updateDeck: vi.fn(),
  updatePreferences: vi.fn().mockResolvedValue({ ok: true }),
  quitMatch: vi.fn(),
  sendPlayerAction: vi.fn(),
  sendPlayerBoolean: vi.fn(),
  sendPlayerInteger: vi.fn(),
  sendPlayerString: vi.fn(),
  sendPlayerUUID: vi.fn(),
  sendManaPaymentMode: vi.fn(),
}))

describe('handleMessage', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('GAME_UPDATE sets the game and switches to phase "game"', () => {
    const game = minimalGameView
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: game })
    expect(getState().phase).toBe('game')
    expect(getState().game).toBe(game)
    expect(getState().gameId).toBe('g-1')
  })

  it('HND-10: clears switchedHandKey when the controlled hand leaves the GameView', () => {
    const withHand = makeGameView({
      opponentHands: { Bob: { 'oh-1': { id: 'oh-1', name: 'Lightning Bolt' } } },
    })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: withHand })
    setState({ switchedHandKey: 'Bob' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 2, objectId: 'g-1', data: withHand })
    expect(getState().switchedHandKey).toBe('Bob')

    const withoutHand = makeGameView({ opponentHands: {} })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 3, objectId: 'g-1', data: withoutHand })
    expect(getState().switchedHandKey).toBeNull()
  })

  it('unwraps GAME_UPDATE_AND_INFORM gameView data', () => {
    const game = makeGameView({ phase: 'COMBAT' })
    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE_AND_INFORM',
      messageId: 1,
      objectId: 'g-inform',
      data: { gameView: game, message: 'Waiting for Alice' },
    })
    expect(getState().game).toBe(game)
    expect(getState().gameId).toBe('g-inform')
  })

  it('attributes a new stack spell to the previous frame priority player across GAME_UPDATEs', () => {
    const alice = makePlayer({ playerId: 'p-a', name: 'Alice' })
    const before = makeGameView({ players: [alice], priorityPlayerName: 'Alice', stack: {} })
    const after = makeGameView({
      players: [alice],
      priorityPlayerName: 'Alice',
      stack: { 's-1': makeCard({ name: 'Lightning Bolt', mageObjectType: 'SPELL', id: 's-1' }) },
    })

    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-watch', data: before })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 2, objectId: 'g-watch', data: after })

    expect(getState().game?.stack?.['s-1']?.controllerName).toBe('Alice')
  })

  it('SET-11: GAME_INIT pushes the Settings stops to the server and keeps no per-game copy', () => {
    const custom = clonePhaseStops(DEFAULT_PHASE_STOPS)
    custom.opponentTurn.main1 = false
    setSetting('smartStops', false)
    setSetting('phaseStops', custom)
    const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })
    const game = makeGameView({ players: [me] })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-stops', data: game })
    expect(getState().settings.phaseStops).toEqual(custom)
    expect('phaseStops' in getState()).toBe(false)
    expect(updatePreferences).toHaveBeenCalledWith({ phases: custom, confirmEmptyManaPool: getState().settings.manaPayment.confirmEmptyPool, appearance: expect.any(String) })
    setSetting('phaseStops', clonePhaseStops(DEFAULT_PHASE_STOPS))
    setSetting('smartStops', true)
  })

  it('SET-11: a game rejoined without GAME_INIT still runs on the Settings stops', () => {
    const none = { yourTurn: {}, opponentTurn: {} } as ReturnType<typeof clonePhaseStops>
    for (const k of Object.keys(DEFAULT_PHASE_STOPS.yourTurn)) {
      none.yourTurn[k] = false
      none.opponentTurn[k] = false
    }
    setSetting('phaseStops', none)
    const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })
    setState({ resumingGameId: 'g-rejoin' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 7, objectId: 'g-rejoin', data: makeGameView({ players: [me], turn: 4 }) })
    expect(getState().phase).toBe('game')
    expect(getState().settings.phaseStops).toEqual(none)
    setSetting('phaseStops', clonePhaseStops(DEFAULT_PHASE_STOPS))
  })

  it('SET-11: changing a stop mid-game saves it in Settings and pushes it to the running game', () => {
    const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-live', data: makeGameView({ players: [me] }) })
    setSetting('smartStops', false)
    setSetting('phaseStops', clonePhaseStops(DEFAULT_PHASE_STOPS))
    vi.mocked(updatePreferences).mockClear()
    const next = togglePhaseStop(getState().settings.phaseStops, 'yourTurn', 'upkeep')
    setSetting('phaseStops', next)
    expect(loadPhaseStops().yourTurn.upkeep).toBe(false)
    expect(updatePreferences).toHaveBeenCalledWith({ phases: next, confirmEmptyManaPool: getState().settings.manaPayment.confirmEmptyPool, appearance: expect.any(String) })
    setSetting('phaseStops', clonePhaseStops(DEFAULT_PHASE_STOPS))
    setSetting('smartStops', true)
  })

  it('SET-11: every push carries the stops and the empty-pool confirmation together', () => {
    // XMage replaces the whole UserData: a push with one of them alone resets the other
    const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-both', data: makeGameView({ players: [me] }) })
    setSetting('smartStops', false)
    const stops = togglePhaseStop(clonePhaseStops(DEFAULT_PHASE_STOPS), 'opponentTurn', 'draw')
    setSetting('phaseStops', stops)
    vi.mocked(updatePreferences).mockClear()
    setSetting('manaPayment', { ...getState().settings.manaPayment, confirmEmptyPool: false })
    expect(updatePreferences).toHaveBeenCalledWith({ phases: stops, confirmEmptyManaPool: false, appearance: expect.any(String) })
    vi.mocked(updatePreferences).mockClear()
    const more = togglePhaseStop(stops, 'yourTurn', 'endStep')
    setSetting('phaseStops', more)
    expect(updatePreferences).toHaveBeenCalledWith({ phases: more, confirmEmptyManaPool: false, appearance: expect.any(String) })
    setSetting('manaPayment', { ...getState().settings.manaPayment, confirmEmptyPool: true })
    setSetting('phaseStops', clonePhaseStops(DEFAULT_PHASE_STOPS))
    setSetting('smartStops', true)
  })

  describe('the payment preferences reach the running game wherever they are changed', () => {
    const inGame = (controlled: boolean) => {
      const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled })
      handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-mana', data: makeGameView({ players: [me] }) })
      vi.clearAllMocks()
    }
    const toggle = (key: 'auto' | 'restricted' | 'useFirstAbility' | 'confirmEmptyPool' | 'smart') => {
      const { manaPayment } = getState().settings
      setSetting('manaPayment', { ...manaPayment, [key]: !manaPayment[key] })
    }

    beforeEach(() => {
      setSetting('manaPayment', { auto: true, restricted: true, useFirstAbility: false, confirmEmptyPool: true, smart: true })
    })

    it('MNA-4: sends the mode that changed, and only that one', () => {
      inGame(true)
      toggle('auto')
      expect(vi.mocked(sendManaPaymentMode).mock.calls).toEqual([['MANA_AUTO_PAYMENT_OFF', 'g-mana']])
      vi.clearAllMocks()
      toggle('restricted')
      expect(vi.mocked(sendManaPaymentMode).mock.calls).toEqual([['MANA_AUTO_PAYMENT_RESTRICTED_OFF', 'g-mana']])
      vi.clearAllMocks()
      toggle('useFirstAbility')
      expect(vi.mocked(sendManaPaymentMode).mock.calls).toEqual([['USE_FIRST_MANA_ABILITY_ON', 'g-mana']])
    })

    it('MNA-4: sends no mode for the two options that are not one', () => {
      inGame(true)
      toggle('smart')
      toggle('confirmEmptyPool')
      expect(sendManaPaymentMode).not.toHaveBeenCalled()
    })

    it('MNA-4: a spectator sends nothing, from a switch or from a preset', () => {
      inGame(false)
      toggle('auto')
      applyGameplayPreset('manual')
      expect(sendManaPaymentMode).not.toHaveBeenCalled()
      expect(updatePreferences).not.toHaveBeenCalled()
      expect(sendPlayerAction).not.toHaveBeenCalled()
    })

    it('SET-20: hold priority is decided by the client and sends nothing', () => {
      inGame(true)
      setSetting('holdPriority', true)
      setSetting('holdPriority', false)
      expect(sendPlayerAction).not.toHaveBeenCalled()
    })
  })

  it('starts stack attribution fresh on GAME_INIT of another game', () => {
    const alice = makePlayer({ playerId: 'p-a', name: 'Alice' })
    const gameOne = makeGameView({ players: [alice], priorityPlayerName: 'Alice', stack: {} })
    const spell = makeCard({ name: 'Bolt', mageObjectType: 'SPELL', id: 's-x' })
    const gameTwo = makeGameView({ players: [alice], priorityPlayerName: '', stack: { 's-x': spell } })

    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-one', data: gameOne })
    handleMessage({ type: 'disconnected' })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 2, objectId: 'g-two', data: gameTwo })

    expect(getState().gameId).toBe('g-two')
    expect(getState().game?.stack?.['s-x']?.controllerName).toBeUndefined()
  })

  it('does not create a blocking feedback dialog for GAME_SELECT priority', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 1,
      objectId: 'g-select',
      data: { gameView: makeGameView({}), message: 'Play spells and abilities', options: {} },
    })
    expect(getState().feedback).toBeNull()
  })

  it('ignores a game view OLDER than the current one (no pisa el estado con turnos pasados)', () => {
    const t3 = makeGameView({ turn: 3, phase: 'COMBAT', step: 'DECLARE_ATTACKERS' })
    const t1 = makeGameView({ turn: 1, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: t3 })
    handleMessage({ type: 'event', method: 'GAME_UPDATE_AND_INFORM', messageId: 2, objectId: 'g-1', data: { gameView: t1 } })
    expect(getState().game).toBe(t3)
  })

  it('CMB-7: accepts an extra combat: the step goes back within the same turn (board no longer freezes)', () => {
    const endCombat = makeGameView({ turn: 4, phase: 'COMBAT', step: 'END_COMBAT' })
    const extraCombat = makeGameView({ turn: 4, phase: 'COMBAT', step: 'DECLARE_ATTACKERS' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 10, objectId: 'g-1', data: endCombat })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 11, objectId: 'g-1', data: extraCombat })
    expect(getState().game).toBe(extraCombat)
  })

  it('CMB-7: accepts the combat damage steps after blockers', () => {
    const blockers = makeGameView({ turn: 2, phase: 'COMBAT', step: 'DECLARE_BLOCKERS' })
    const damage = makeGameView({ turn: 2, phase: 'COMBAT', step: 'COMBAT_DAMAGE' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 5, objectId: 'g-1', data: blockers })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 6, objectId: 'g-1', data: damage })
    expect(getState().game).toBe(damage)
  })

  it('drops a replayed view with an older messageId of the same game', () => {
    const newer = makeGameView({ turn: 2, phase: 'COMBAT', step: 'DECLARE_BLOCKERS' })
    const older = makeGameView({ turn: 2, phase: 'COMBAT', step: 'DECLARE_ATTACKERS' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 9, objectId: 'g-1', data: newer })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 7, objectId: 'g-1', data: older })
    expect(getState().game).toBe(newer)
  })

  it('a re-attach (`connected`) mid-game keeps the board and the event order of the same XMage session', () => {
    const blockers = makeGameView({ turn: 6, phase: 'COMBAT', step: 'DECLARE_BLOCKERS' })
    const extraCombat = makeGameView({ turn: 6, phase: 'COMBAT', step: 'BEGIN_COMBAT' })
    const newer = makeGameView({ turn: 6, phase: 'COMBAT', step: 'DECLARE_ATTACKERS' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 400, objectId: 'g-1', data: blockers })
    handleMessage({ type: 'connected', message: 'Connected (attached to existing session)' })
    expect(getState().phase).toBe('game')
    expect(getState().game).toBe(blockers)
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 3, objectId: 'g-1', data: extraCombat })
    expect(getState().game).toBe(blockers)
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 401, objectId: 'g-1', data: newer })
    expect(getState().game).toBe(newer)
  })

  it('a GAME_INIT of a new server session re-bases the order: its low ids are not dropped as stale', () => {
    const before = makeGameView({ turn: 5, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN' })
    const restored = makeGameView({ turn: 5, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN' })
    const next = makeGameView({ turn: 5, phase: 'COMBAT', step: 'DECLARE_ATTACKERS' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 800, objectId: 'g-1', data: before })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 4, objectId: 'g-1', data: restored })
    expect(getState().game).toBe(restored)
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 6, objectId: 'g-1', data: next })
    expect(getState().game).toBe(next)
  })

  it('`connected` outside a game still lands in the lobby', () => {
    setState({ phase: 'connecting' })
    handleMessage({ type: 'connected', message: 'Connected' })
    expect(getState().phase).toBe('lobby')
  })

  it('reemplaza la vista si el mismo turno+paso trae estado nuevo (carta movida)', () => {
    const first = makeGameView({ turn: 2, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN' })
    const second = makeGameView({ turn: 2, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', myHand: { 'h-1': makeCard({ name: 'Bolt' }) } })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: first })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 2, objectId: 'g-1', data: second })
    expect(getState().game).toBe(second)
  })

  it('START_GAME sets phase "game", the gameId and joins the game (sin esperar los 10s)', () => {
    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-42',
      data: { gameId: 'g-42', tableName: 'Test table' },
    })
    expect(getState().phase).toBe('game')
    expect(getState().gameId).toBe('g-42')
    expect(joinGame).toHaveBeenCalledWith('g-42')
  })

  it('START_GAME con el mismo gameId no re-une la partida (evita join duplicado)', () => {
    handleMessage({ type: 'event', method: 'START_GAME', messageId: 1, objectId: 'g-1', data: { gameId: 'g-1' } })
    handleMessage({ type: 'event', method: 'START_GAME', messageId: 2, objectId: 'g-1', data: { gameId: 'g-1' } })
    expect(joinGame).toHaveBeenCalledTimes(1)
  })

  it('START_GAME limpia del log los eventos de la partida anterior (feed por partida)', () => {
    addLog('partida', 'evento de la partida vieja')
    expect(getState().log.some((e) => e.text === 'evento de la partida vieja' && e.channel === 'game')).toBe(true)

    handleMessage({ type: 'event', method: 'START_GAME', messageId: 1, objectId: 'g-new', data: { gameId: 'g-new' } })

    const gameEntries = getState().log.filter((e) => e.channel === 'game')
    expect(gameEntries.some((e) => e.text === 'evento de la partida vieja')).toBe(false)
    expect(gameEntries.some((e) => /Iniciar Partida/.test(e.text))).toBe(true)
  })

  it('WATCHGAME limpia del log los eventos de la partida anterior (feed por partida)', () => {
    addLog('partida', 'evento de la partida vieja')
    expect(getState().log.some((e) => e.text === 'evento de la partida vieja' && e.channel === 'game')).toBe(true)

    handleMessage({ type: 'event', method: 'WATCHGAME', messageId: 1, objectId: 'g-new', data: null })

    const gameEntries = getState().log.filter((e) => e.channel === 'game')
    expect(gameEntries.some((e) => e.text === 'evento de la partida vieja')).toBe(false)
    expect(gameEntries.some((e) => /mirando la partida/.test(e.text))).toBe(true)
  })

  it('WATCHGAME conserva el feed al re-enganchar la MISMA partida (A.7)', () => {
    setState({ gameId: 'g-same' } as never)
    addLog('partida', 'evento previo de la misma partida')
    handleMessage({ type: 'event', method: 'WATCHGAME', messageId: 1, objectId: 'g-same', data: null })
    const gameEntries = getState().log.filter((e) => e.channel === 'game')
    expect(gameEntries.some((e) => e.text === 'evento previo de la misma partida')).toBe(true)
  })

  it('START_GAME conserva el feed al re-enganchar la MISMA partida (A.7)', () => {
    setState({ gameId: 'g-same' } as never)
    addLog('partida', 'evento previo de la misma partida')
    handleMessage({ type: 'event', method: 'START_GAME', messageId: 1, objectId: 'g-same', data: { gameId: 'g-same' } })
    const gameEntries = getState().log.filter((e) => e.channel === 'game')
    expect(gameEntries.some((e) => e.text === 'evento previo de la misma partida')).toBe(true)
  })

  it('aplica el replay de una partida re-unida aunque phase sea lobby (restore tras recarga)', () => {
    const game = makeGameView({})
    setState({ phase: 'lobby', resumingGameId: 'g-restore' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-restore', data: game })
    expect(getState().phase).toBe('game')
    expect(getState().gameId).toBe('g-restore')
    expect(getState().game).toBe(game)
    expect(getState().resumingGameId).toBeNull()
  })

  it('ignora eventos de partida en lobby si no son de una partida en restauración', () => {
    const game = makeGameView({})
    setState({ phase: 'lobby' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-vieja', data: game })
    expect(getState().game).toBeNull()
    expect(getState().phase).toBe('lobby')
  })

  it('result with ok:false sets the error', () => {
    handleMessage({ type: 'result', action: 'someAction', ok: false, error: 'table full' })
    expect(getState().error).toBe('La mesa ya está completa')
  })

  it('result with ok:false for delegated join actions with FAILED generic does not set global error', () => {
    handleMessage({ type: 'result', action: 'joinTable', ok: false, error: 'FAILED' })
    expect(getState().error).toBeNull()
  })

  it('result with ok:false for delegated join actions with detail still sets global error', () => {
    handleMessage({ type: 'result', action: 'joinTable', ok: false, error: 'table full' })
    expect(getState().error).toBe('La mesa ya está completa')
  })

  it('result with ok:true does not set an error', () => {
    handleMessage({ type: 'result', action: 'joinTable', ok: true })
    expect(getState().error).toBeNull()
  })

  it('CHATMESSAGE appends to chat messages and the log', () => {
    handleMessage({
      type: 'event',
      method: 'CHATMESSAGE',
      messageId: 1,
      objectId: 'c-1',
      data: { chatId: 'c-1', username: 'Alice', message: 'hi there' },
    })
    expect(getState().chatMessages).toHaveLength(1)
    expect(getState().chatMessages[0].username).toBe('Alice')
    expect(getState().chatMessages[0].message).toBe('hi there')
    const lastLog = getState().log[getState().log.length - 1]
    expect(lastLog.from).toBe('Alice')
    expect(lastLog.text).toBe('hi there')
  })

  it('PRM-16: a spectator, who has no seat to answer with, gets the mulligan kept for them', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_ASK',
      messageId: 1,
      objectId: 'g-1',
      data: { question: 'Do you want to keep your hand? (Mulligan)', options: ['Keep hand', 'Mulligan'], gameId: 'g-1' },
    })
    expect(sendPlayerBoolean).toHaveBeenCalledWith(false, 'g-1')
    expect(getState().feedback).toBeNull()
  })

  it('PRM-16: the opening hand is asked to the player who sits at the table, whatever the automation says', () => {
    setSetting('autoStartingPlayer', true)
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: playerGameView })
    handleMessage({
      type: 'event',
      method: 'GAME_ASK',
      messageId: 2,
      objectId: 'g-1',
      data: { question: 'Do you want to keep your hand? (Mulligan)', options: ['Keep hand', 'Mulligan'], gameId: 'g-1' },
    })
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
    expect(getState().feedback?.method).toBe('GAME_ASK')
  })

  it('PRM-16: with the setting on, the starting player prompt is answered with the first option the server offers', () => {
    setSetting('autoStartingPlayer', true)
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: playerGameView })
    handleMessage({
      type: 'event',
      method: 'GAME_TARGET',
      messageId: 2,
      objectId: 'g-1',
      data: { message: 'Select a starting player', targets: ['p1', 'p2'] },
    })
    expect(sendPlayerUUID).toHaveBeenCalledWith('p1', 'g-1')
  })

  it('PRM-16: with the setting off, the player at the table answers the starting player prompt themselves', () => {
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 1, objectId: 'g-1', data: playerGameView })
    handleMessage({
      type: 'event',
      method: 'GAME_TARGET',
      messageId: 2,
      objectId: 'g-1',
      data: { message: 'Select a starting player', targets: ['p1', 'p2'] },
    })
    expect(sendPlayerUUID).not.toHaveBeenCalled()
    expect(getState().feedback?.method).toBe('GAME_TARGET')
  })

  it('GAME_ASK with a non-mulligan question does not auto-answer', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_ASK',
      messageId: 1,
      data: { question: 'Choose a card from your hand', options: [] },
    })
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('GAME_TARGET starting player auto-resolves and keeps the feedback until the next ask', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_TARGET',
      messageId: 1,
      objectId: 'g-1',
      data: { message: 'Select a starting player', targets: ['p1', 'p2'] },
    })
    expect(sendPlayerUUID).toHaveBeenCalledWith('p1', 'g-1')
    // el feedback se MANTIENE: es la barrera que evita que el auto-pase mande
    // booleanos en la ventana del sorteo (respuesta inválida para un ask de
    // target → el servidor re-dispara y acaba la partida)
    expect(getState().feedback?.method).toBe('GAME_TARGET')
    // el ask del mulligan (espectador) cierra el prompt
    handleMessage({
      type: 'event',
      method: 'GAME_ASK',
      messageId: 2,
      objectId: 'g-1',
      data: { question: 'Mulligan?', options: ['Keep hand', 'Mulligan'] },
    })
    expect(getState().feedback).toBeNull()
  })

  it('an ask with no game to answer in sends nothing', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_ASK',
      messageId: 1,
      data: { question: 'Mulligan?', options: ['Keep hand', 'Mulligan'] },
    })
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('lobby updates the lobby state', () => {
    const lobby = {
      type: 'lobby' as const,
      tables: [],
      users: { numberActiveGames: 1, numberGameThreads: 1, numberMaxGames: 100, usersView: [] },
      serverMessages: [],
    }
    handleMessage(lobby)
    expect(getState().lobby).toBe(lobby)
  })

  it('disconnected resets back to idle', () => {
    handleMessage({ type: 'event', method: 'START_GAME', messageId: 1, data: { gameId: 'g-1' } })
    handleMessage({ type: 'disconnected', reason: 'bye' })
    expect(getState().phase).toBe('idle')
    expect(getState().game).toBeNull()
    expect(getState().gameId).toBeNull()
  })
})

describe('maybeAutoPass', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('regression: does not crash when players is undefined', () => {
    const game = { ...makeGameView({}), players: undefined as unknown as ReturnType<typeof makeGameView>['players'] }
    expect(() => maybeAutoPass(game)).not.toThrow()
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

})

describe('maybeAutoPass with smart stops', () => {
  const mana = { basicManaAbilities: [{ id: 'm', value: '{T}: Add {R}.' }], basicPlayAbilities: [], basicCastAbilities: [], other: [] }
  const cast = { basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [{ id: 'c', value: 'Cast Shock' }], other: [] }
  const me = (isActive = false) => makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true, isActive })

  function select(game: ReturnType<typeof makeGameView>) {
    setState({ game, priorityRequest: game })
    return game
  }

  beforeEach(() => {
    reset()
    vi.clearAllMocks()
    setSetting('smartStops', true)
    handleMessage({ type: 'event', method: 'START_GAME', messageId: 1, objectId: 'g-1', data: { gameId: 'g-1' } })
    setState({ settings: { ...getState().settings, phaseStops: { yourTurn: {}, opponentTurn: {} } } })
  })

  it('passes a window where only mana sources are available when no stop is set', () => {
    const game = select(makeGameView({
      step: 'UPKEEP',
      players: [me()],
      canPlayObjects: { objects: { mountain: mana } },
      myHand: { 'h-1': makeCard({ name: 'Grizzly Bears', parentId: 'h-1' }) },
    }))
    maybeAutoPass(game)
    expect(sendPlayerBoolean).toHaveBeenCalledWith(false, 'g-1')
  })

  it('holds an empty window on a step the player marked as a stop', () => {
    setState({ settings: { ...getState().settings, phaseStops: { yourTurn: { upkeep: true }, opponentTurn: {} } } })
    maybeAutoPass(select(makeGameView({ step: 'UPKEEP', players: [me(true)], canPlayObjects: { objects: { mountain: mana } } })))
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('stops for a land drop on a step with no stop set', () => {
    const land = { basicManaAbilities: [], basicPlayAbilities: [{ id: 'p', value: 'Play Forest' }], basicCastAbilities: [], other: [] }
    maybeAutoPass(select(makeGameView({ step: 'PRECOMBAT_MAIN', players: [me(true)], canPlayObjects: { objects: { forest: land } } })))
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('stops when a spell can be cast', () => {
    const game = select(makeGameView({ step: 'UPKEEP', players: [me()], canPlayObjects: { objects: { mountain: mana, shock: cast } } }))
    maybeAutoPass(game)
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('passes with an empty hand (classic auto-pass never did)', () => {
    const game = select(makeGameView({ step: 'END_TURN', players: [me()], myHand: {} }))
    maybeAutoPass(game)
    expect(sendPlayerBoolean).toHaveBeenCalledTimes(1)
  })

  it('answers each GAME_SELECT once and never on the GAME_UPDATEs around it', () => {
    const request = select(makeGameView({ step: 'DRAW', players: [me()] }))
    maybeAutoPass(request)
    maybeAutoPass(request)
    expect(sendPlayerBoolean).toHaveBeenCalledTimes(1)
    const update = makeGameView({ step: 'PRECOMBAT_MAIN', players: [me(true)] })
    setState({ game: update })
    maybeAutoPass(update)
    expect(sendPlayerBoolean).toHaveBeenCalledTimes(1)
    maybeAutoPass(select(makeGameView({ step: 'PRECOMBAT_MAIN', players: [me(true)] })))
    expect(sendPlayerBoolean).toHaveBeenCalledTimes(2)
  })

  it('does not answer a request the player already answered by hand', () => {
    select(makeGameView({ step: 'PRECOMBAT_MAIN', players: [me(true)], canPlayObjects: { objects: { shock: cast } } }))
    maybeAutoPass(getState().game!)
    const next = makeGameView({ step: 'BEGIN_COMBAT', players: [me(true)] })
    setState({ game: next })
    maybeAutoPass(next)
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('passes a combat step with nothing to declare', () => {
    setState({ combat: { mode: 'attack', selectable: [], special: false, chosen: [] } })
    maybeAutoPass(select(makeGameView({ step: 'DECLARE_ATTACKERS', players: [me(true)] })))
    expect(sendPlayerBoolean).toHaveBeenCalledWith(false, 'g-1')
  })

  it('never passes combat decisions or prompts', () => {
    setState({ combat: { mode: 'block', selectable: ['c1'], special: false, chosen: [] } })
    maybeAutoPass(select(makeGameView({ players: [me()] })))
    setState({ combat: null, feedback: { method: 'GAME_ASK', gameId: 'g-1', title: '', message: 'Pay?', mode: 'boolean', options: [], min: 0, max: 0 } })
    maybeAutoPass(select(makeGameView({ players: [me()] })))
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it.each([
    { kind: 'attackers', step: 'DECLARE_ATTACKERS', active: true, options: { possibleAttackers: [], queryType: 'SELECT' }, group: { attackers: { gob: {} } } },
    { kind: 'blockers', step: 'DECLARE_BLOCKERS', active: false, options: { possibleBlockers: [], queryType: 'SELECT' }, group: { attackers: { foe: {} }, blockers: { gob: {} } } },
  ])('CMB-12: a declaration of $kind with nobody left to pick stays open for the player to confirm', ({ step, active, options, group }) => {
    setState({ combat: null })
    const view = makeGameView({ step, players: [me(active)], combat: [group] as unknown as ReturnType<typeof makeGameView>['combat'] })
    handleMessage({ type: 'event', method: 'GAME_SELECT', messageId: 2, objectId: 'g-1', data: { gameView: view, message: 'Select', options } })
    expect(getState().feedback?.mode).toBe('combat')
    expect(getState().combat?.chosen).toEqual(['gob'])
    maybeAutoPass(getState().game!)
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('does nothing when the controlled player has no priority', () => {
    const game = select(makeGameView({
      players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: false })],
    }))
    maybeAutoPass(game)
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('does not pass when smart stops are off (classic auto-pass was removed)', () => {
    setSetting('smartStops', false)
    const game = select(makeGameView({ step: 'END_TURN', players: [me()] }))
    maybeAutoPass(game)
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('nunca pasa la prioridad del jugador controlado (Mindslaver)', () => {
    const game = select(makeGameView({
      phase: 'PRECOMBAT_MAIN',
      players: [
        makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true }),
        makePlayer({ playerId: 'p2', name: 'Bob', isActive: true, hasPriority: true }),
      ],
      opponentHands: { Bob: { 'oh-1': { id: 'oh-1', name: 'Lightning Bolt' } } },
      activePlayerName: 'Bob',
      priorityPlayerName: 'Bob',
      myHand: { 'h-1': makeCard({ name: 'Counterspell', parentId: 'h-1' }) },
    }))
    maybeAutoPass(game)
    expect(sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('marks the GAME_SELECT view as the priority request', () => {
    const view = makeGameView({ step: 'UPKEEP', players: [me()] })
    handleMessage({ type: 'event', method: 'GAME_SELECT', messageId: 2, objectId: 'g-1', data: { gameView: view, message: 'Pass priority' } })
    expect(getState().priorityRequest).toBe(getState().game)
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 3, objectId: 'g-1', data: { gameView: { ...view, gameCycle: 7 } } })
    expect(getState().priorityRequest).not.toBe(getState().game)
  })
})

describe('playables consolidados', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  const select = () =>
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 1,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true })],
          myHand: { 'h-1': makeCard({ name: 'Lightning Bolt', parentId: 'h-1' }) },
          canPlayObjects: { objects: { 'h-1': {} } },
        }),
      },
    })

  it('GAME_SELECT with playables sets them', () => {
    select()
    expect(getState().playableIds).toEqual(['h-1'])
  })

  it('GAME_UPDATE without canPlayObjects keeps the last playables (no flicker)', () => {
    select()
    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 2,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true })],
        }),
      },
    })
    expect(getState().playableIds).toEqual(['h-1'])
  })

  it('regression: un GAME_UPDATE con hasPriority=false en la MISMA ventana conserva los playables', () => {
    select()
    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 2,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: false })],
        }),
      },
    })
    expect(getState().playableIds).toEqual(['h-1'])
  })

  it('un cambio de fase (nueva ventana) sin canPlayObjects limpia los playables', () => {
    select()
    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 2,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          phase: 'END',
          players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: false })],
        }),
      },
    })
    expect(getState().playableIds).toEqual([])
  })

  it('an empty GAME_SELECT is authoritative (playables were used)', () => {
    select()
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 3,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true })],
        }),
      },
    })
    expect(getState().playableIds).toEqual([])
  })

  it('GAME_PLAY_MANA lists battlefield mana sources', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_PLAY_MANA',
      messageId: 1,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          players: [
            makePlayer({
              playerId: 'p1',
              name: 'Alice',
              controlled: true,
              hasPriority: true,
              battlefield: { 'p-untapped': makePermanent({ name: 'Mountain', parentId: 'p-untapped' }) },
            }),
          ],
          canPlayObjects: { objects: { 'p-untapped': {} } },
        }),
      },
    })
    expect(getState().playableIds).toEqual(['p-untapped'])
  })

  it('GAME_SELECT lists battlefield mana sources and hand cards for floating mana during priority', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 1,
      objectId: 'g-1',
      data: {
        message: 'Select a card or ability to play',
        gameView: makeGameView({
          players: [
            makePlayer({
              playerId: 'p1',
              name: 'Alice',
              controlled: true,
              hasPriority: true,
              battlefield: { 'p-mountain': makePermanent({ name: 'Mountain', parentId: 'p-mountain' }) },
            }),
          ],
          myHand: { 'h-bolt': makeCard({ name: 'Lightning Bolt', parentId: 'h-bolt' }) },
          canPlayObjects: { objects: { 'p-mountain': {}, 'h-bolt': {} } },
        }),
      },
    })
    expect(getState().playableIds).toEqual(['p-mountain', 'h-bolt'])
  })

  it('offers basic lands in your precombat main with an empty stack (contraste)', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 1,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          phase: 'PRECOMBAT_MAIN',
          players: [
            makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true, isActive: true }),
          ],
          myHand: { 'h-land': makeCard({ name: 'Mountain', parentId: 'h-land' }) },
        }),
      },
    })
    expect(getState().playableIds).toEqual(['h-land'])
  })

  it('regression: NO ofrece tierras con un hechizo en la pila (split second: pila no vacía)', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 1,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          phase: 'PRECOMBAT_MAIN',
          players: [
            makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true, isActive: true }),
          ],
          myHand: {
            'h-land': makeCard({ name: 'Mountain', parentId: 'h-land' }),
            'h-bolt': makeCard({ name: 'Lightning Bolt', parentId: 'h-bolt' }),
          },
          stack: { 's-1': makeCard({ name: 'Sudden Shock', parentId: 's-1' }) },
        }),
      },
    })
    expect(getState().playableIds).toEqual([])
  })

  it('a GAME_SELECT clears a stale GAME_TARGET dialog', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_TARGET',
      messageId: 1,
      objectId: 'g-1',
      data: { message: 'Choose target', cardsView1: { 'p-1': {} } },
    })
    expect(getState().feedback?.method).toBe('GAME_TARGET')
    handleMessage({
      type: 'event',
      method: 'GAME_SELECT',
      messageId: 2,
      objectId: 'g-1',
      data: {
        gameView: makeGameView({
          players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true })],
        }),
      },
    })
    expect(getState().feedback).toBeNull()
  })
})

describe('SIDEBOARD event', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('parses SIDEBOARD data and sets sideboardScreen state', async () => {
    // Mock awaitCardMeta to resolve immediately
    vi.doMock('../cards/cardImages', () => ({
      awaitCardMeta: vi.fn().mockResolvedValue({ name: 'Grizzly Bears', typeLine: 'Creature', manaCost: '{1}{G}', imageUrl: null }),
    }))

    handleMessage({
      type: 'event',
      method: 'SIDEBOARD',
      messageId: 1,
      objectId: 'table-1',
      data: {
        deck: {
          name: 'Test Deck',
          cards: {
            'inst-1': { id: 'inst-1', expansionSetCode: 'IMA', cardNumber: '165' },
            'inst-2': { id: 'inst-2', expansionSetCode: 'M10', cardNumber: '147' },
          },
          sideboard: {
            'inst-3': { id: 'inst-3', expansionSetCode: 'M21', cardNumber: '59' },
          },
        },
        currentTableId: 'table-1',
        time: 120,
        flag: false,
      },
    })

    // Wait for async card resolution (depende de red: Scryfall puede tardar >1s)
    await vi.waitFor(
      () => {
        expect(getState().sideboardScreen).not.toBeNull()
      },
      { timeout: 15_000 }
    )

    const screen = getState().sideboardScreen!
    expect(screen.deckName).toBe('Test Deck')
    expect(screen.tableId).toBe('table-1')
    expect(screen.timeLeft).toBe(120)
    expect(screen.limited).toBe(false)
    expect(screen.maindeck).toHaveLength(2)
    expect(screen.sideboard).toHaveLength(1)
    expect(screen.maindeck[0].instanceId).toBe('inst-1')
    expect(screen.maindeck[0].setCode).toBe('IMA')
  })

  it('clears sideboardScreen on START_GAME', () => {
    setState({ sideboardScreen: { deckName: 'D', maindeck: [], sideboard: [], tableId: 't', parentTableId: null, timeLeft: 60, limited: false } })
    handleMessage({ type: 'event', method: 'START_GAME', messageId: 1, objectId: 'g-1', data: { gameId: 'g-1' } })
    expect(getState().sideboardScreen).toBeNull()
  })

  it('clears sideboardScreen on disconnect', () => {
    setState({ sideboardScreen: { deckName: 'D', maindeck: [], sideboard: [], tableId: 't', parentTableId: null, timeLeft: 60, limited: false } })
    handleMessage({ type: 'disconnected', reason: 'bye' })
    expect(getState().sideboardScreen).toBeNull()
  })
})

describe('phaseStops', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('SET-15: a player who has set nothing stops on no step by hand, and lets smart stops decide', () => {
    expect(getState().settings.gameplayPreset).toBe('simple')
    expect(getState().settings.smartStops).toBe(true)
    const stops = getState().settings.phaseStops
    for (const key of ['upkeep', 'draw', 'main1', 'beginCombat', 'endCombat', 'main2', 'endStep']) {
      expect(stops.yourTurn[key]).toBe(false)
      expect(stops.opponentTurn[key]).toBe(false)
    }
  })

  it('phase stops are independent for your turn and opponent turn', () => {
    const stops = clonePhaseStops(DEFAULT_PHASE_STOPS)
    const toggled = togglePhaseStop(stops, 'opponentTurn', 'main1')
    expect(toggled.opponentTurn.main1).toBe(false)
    expect(toggled.yourTurn.main1).toBe(true)
    expect(stops.opponentTurn.main1).toBe(true)
  })
})

describe('active game persistence in store', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('saves active game ID when START_GAME is received', () => {
    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-persist-1',
      data: { gameId: 'g-persist-1', tableName: 'Table 1' },
    })
    expect(loadActiveGame()?.gameId).toBe('g-persist-1')
  })

  it('saves active game ID when GAME_INIT is received with objectId', () => {
    handleMessage({
      type: 'event',
      method: 'GAME_INIT',
      messageId: 1,
      objectId: 'g-init-99',
      data: minimalGameView,
    })
    expect(loadActiveGame()?.gameId).toBe('g-init-99')
  })

  it('clears active game ID when match ends (END_GAME_INFO with matchOver)', () => {
    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-over-1',
      data: { gameId: 'g-over-1' },
    })
    expect(loadActiveGame()?.gameId).toBe('g-over-1')

    handleMessage({
      type: 'event',
      method: 'END_GAME_INFO',
      messageId: 2,
      objectId: 'g-over-1',
      data: { matchInfo: 'Alice won the match', matchView: { endTime: 12345 } },
    })
    expect(loadActiveGame()).toBeNull()
  })

  it('clears active game on store reset()', () => {
    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-reset-1',
      data: { gameId: 'g-reset-1' },
    })
    expect(loadActiveGame()?.gameId).toBe('g-reset-1')
    reset()
    expect(loadActiveGame()).toBeNull()
  })

  it('rejects stale events from previous/orphan gameId while in an active game', () => {
    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-active-2',
      data: {
        gameId: 'g-active-2',
        gameView: makeGameView({ turn: 3, step: 'PRECOMBAT_MAIN' }),
      },
    })
    expect(getState().gameId).toBe('g-active-2')
    expect(getState().game?.turn).toBe(3)

    // Stale lingering packet from previous game 'g-active-1' arrives
    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 2,
      objectId: 'g-active-1',
      data: {
        gameView: makeGameView({ turn: 1, step: 'UPKEEP' }),
      },
    })

    // Active game remains on g-active-2 (turn 3), NOT overwritten by g-active-1
    expect(getState().gameId).toBe('g-active-2')
    expect(getState().game?.turn).toBe(3)
  })

  it('B.10: el GAME_INIT de la partida nueva tras seguir un Bo3 sustituye la vista anterior', () => {
    setState({
      phase: 'game',
      gameId: 'g-b10-1',
      game: makeGameView({ turn: 1, step: 'PRECOMBAT_MAIN' }),
    })

    handleWatchGame('g-b10-2')
    expect(getState().phase).toBe('spectating_pending')
    expect(getState().game).toBeNull()

    const fresh = makeGameView({ turn: 1, step: undefined })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 2, objectId: 'g-b10-2', data: fresh })

    expect(getState().phase).toBe('game')
    expect(getState().game).toBe(fresh)
    expect(getState().gameId).toBe('g-b10-2')
  })

  it('espectador que se une a mitad de partida: el GAME_INIT cacheado del arranque (turn 0) se descarta hasta el primer update real', () => {
    handleWatchGame('g-spec-cache')
    expect(getState().phase).toBe('spectating_pending')

    // Vista cacheada del servidor: turn 0, tablero vacío (la firma de la vista
    // por defecto generada en startGame y devuelta por la caché del watcher).
    handleMessage({
      type: 'event',
      method: 'GAME_INIT',
      messageId: 1,
      objectId: 'g-spec-cache',
      data: makeGameView({ turn: 0, phase: null, step: null }),
    })
    expect(getState().phase).toBe('spectating_pending')
    expect(getState().game).toBeNull()

    // Primer update real del motor: estado completo actual.
    const live = makeGameView({ turn: 4, step: 'DECLARE_ATTACKERS' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 2, objectId: 'g-spec-cache', data: live })
    expect(getState().phase).toBe('game')
    expect(getState().game).toBe(live)
  })

  it('LBY-33: the dropped start-of-game view is the proof that the watched game is running', () => {
    handleWatchGame('g-spec-proof')
    expect(getState().watchedGameRunning).toBeNull()

    const cached = makeGameView({ turn: 0, phase: null, step: null })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-spec-proof', data: cached })
    expect(getState().game).toBeNull()
    expect(getState().watchedGameRunning).toBe('g-spec-proof')

    const live = makeGameView({ turn: 4, step: 'DECLARE_ATTACKERS' })
    handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: 2, objectId: 'g-spec-proof', data: live })
    expect(getState().phase).toBe('game')
    expect(getState().watchedGameRunning).toBeNull()
  })

  it('LBY-33: leaving the room forgets the proof, so watching again starts from nothing', () => {
    handleWatchGame('g-spec-leave')
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-spec-leave', data: makeGameView({ turn: 0, phase: null, step: null }) })
    expect(getState().watchedGameRunning).toBe('g-spec-leave')

    returnToLobby()
    expect(getState().watchedGameRunning).toBeNull()
  })

  it('espectador desde el arranque: los updates de mulligan (turn 0, no GAME_INIT) sí se aplican', () => {
    handleWatchGame('g-spec-fresh')
    expect(getState().phase).toBe('spectating_pending')

    const mulliganState = makeGameView({ turn: 0, phase: null, step: null })
    handleMessage({ type: 'event', method: 'GAME_UPDATE_AND_INFORM', messageId: 1, objectId: 'g-spec-fresh', data: { gameView: mulliganState, message: 'Waiting for Alice' } })
    expect(getState().phase).toBe('game')
    expect(getState().game).toBe(mulliganState)
  })

  it('al entrar al juego espectado limpia la resolución de torneo (no reabre el cuadro al volver al lobby)', () => {
    setState({ spectateTournament: { tournamentId: 't-9', tableId: 'table-9' } })
    handleWatchGame('g-tt-1')
    expect(getState().spectateTournament).toBeNull()
  })

  it('Bo3: la vista de la 2ª partida no se descarta por comparar con la de la 1ª', () => {
    setState({
      phase: 'game',
      gameId: 'g-bo3-1',
      game: makeGameView({
        turn: 1,
        step: 'PRECOMBAT_MAIN',
        players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
      }),
    })

    const fresh = makeGameView({
      turn: 1,
      step: undefined,
      players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
    })
    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-bo3-2',
      data: { gameId: 'g-bo3-2', gameView: fresh },
    })

    expect(getState().gameId).toBe('g-bo3-2')
    expect(getState().game?.step).toBeUndefined()
  })

  it('F1: el GAME_INIT de la partida 2 tras el sideboard sustituye la vista congelada de la 1ª', () => {
    setState({
      phase: 'game',
      gameId: 'g-f1-1',
      gameEnd: { matchInfo: 'You lost the game', matchView: { endTime: null } },
      game: makeGameView({
        turn: 2,
        step: 'DECLARE_BLOCKERS',
        players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
      }),
    })

    const fresh = makeGameView({
      turn: 1,
      step: undefined,
      players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
    })
    handleMessage({
      type: 'event',
      method: 'GAME_INIT',
      messageId: 1,
      objectId: 'g-f1-2',
      data: { gameView: fresh },
    })

    expect(getState().phase).toBe('game')
    expect(getState().gameId).toBe('g-f1-2')
    expect(getState().game).toBe(fresh)
  })

  it('F1 orden real: el GAME_INIT de la 2ª partida tras su START_GAME también sustituye la vista vieja', () => {
    setState({
      phase: 'game',
      gameId: 'g-f1b-1',
      gameEnd: { matchInfo: 'You lost the game', matchView: { endTime: null } },
      game: makeGameView({
        turn: 2,
        step: 'DECLARE_BLOCKERS',
        players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
      }),
    })

    handleMessage({
      type: 'event',
      method: 'START_GAME',
      messageId: 1,
      objectId: 'g-f1b-2',
      data: { gameId: 'g-f1b-2' },
    })
    expect(getState().gameId).toBe('g-f1b-2')
    expect(getState().game?.turn).toBe(2)

    const fresh = makeGameView({
      turn: 1,
      step: undefined,
      players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
    })
    handleMessage({
      type: 'event',
      method: 'GAME_INIT',
      messageId: 2,
      objectId: 'g-f1b-2',
      data: { gameView: fresh },
    })

    expect(getState().phase).toBe('game')
    expect(getState().gameId).toBe('g-f1b-2')
    expect(getState().game).toBe(fresh)
  })

  it('F1 guard intacto: un GAME_UPDATE trailing de otra partida y uno anterior de la misma siguen descartándose', () => {
    setState({
      phase: 'game',
      gameId: 'g-x-1',
      game: makeGameView({
        turn: 3,
        step: 'PRECOMBAT_MAIN',
        players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
      }),
    })

    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 1,
      objectId: 'g-x-0',
      data: {
        gameView: makeGameView({
          turn: 1,
          step: 'UPKEEP',
          players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
        }),
      },
    })
    expect(getState().gameId).toBe('g-x-1')
    expect(getState().game?.turn).toBe(3)

    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 2,
      objectId: 'g-x-1',
      data: {
        gameView: makeGameView({
          turn: 1,
          step: 'UPKEEP',
          players: [makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })],
        }),
      },
    })
    expect(getState().gameId).toBe('g-x-1')
    expect(getState().game?.turn).toBe(3)
    expect(getState().game?.step).toBe('PRECOMBAT_MAIN')
  })

  it('returnToLobby leaves gameChat and clears game chat messages', () => {
    setState({
      phase: 'game',
      gameId: 'g-chat-1',
      gameChatId: 'chat-game-1',
      roomChatId: 'chat-room-global',
      chatMessages: [
        { chatId: 'chat-room-global', username: 'Alice', message: 'Lobby hello' },
        { chatId: 'chat-game-1', username: 'Bob', message: 'In-game message' },
      ],
    })

    returnToLobby()

    expect(leaveChat).toHaveBeenCalledWith('chat-game-1')
    expect(getState().phase).toBe('lobby')
    expect(getState().gameChatId).toBeNull()
    // Preserved only lobby room chat messages
    expect(getState().chatMessages).toEqual([
      { chatId: 'chat-room-global', username: 'Alice', message: 'Lobby hello' },
    ])
  })

  it('ignores CHATMESSAGE from game chats when currently in the lobby', () => {
    setState({
      phase: 'lobby',
      roomChatId: 'chat-room-global',
      chatMessages: [],
    })

    // Stray game message arrives while in lobby
    handleMessage({
      type: 'event',
      method: 'CHATMESSAGE',
      messageId: 1,
      objectId: 'chat-game-old',
      data: {
        chatId: 'chat-game-old',
        username: 'OldOpponent',
        message: 'GG',
      },
    })

    expect(getState().chatMessages).toEqual([])
  })

  it('drops in-flight GAME_UPDATE frames arriving after returnToLobby, keeping phase in lobby', () => {
    setState({
      phase: 'game',
      gameId: 'g-spectate-1',
      game: makeGameView({}),
    })

    // User clicks exit once
    returnToLobby()
    expect(getState().phase).toBe('lobby')
    expect(getState().gameId).toBeNull()

    // In-flight GAME_UPDATE arrives from the socket buffer
    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 42,
      objectId: 'g-spectate-1',
      data: makeGameView({ turn: 5 }),
    })

    // Phase must REMAIN 'lobby', not resurrected to 'game'
    expect(getState().phase).toBe('lobby')
    expect(getState().gameId).toBeNull()
    expect(getState().game).toBeNull()
  })

  it('GME-2: a game view of the game I left does not reopen it while I am in another table waiting room', () => {
    setState({
      phase: 'game',
      gameId: 'g-old',
      game: makeGameView({}),
    })

    returnToLobby()
    openStagingTable('t-new')
    expect(getState().phase).toBe('staging')

    handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: 43,
      objectId: 'g-old',
      data: makeGameView({ turn: 23 }),
    })

    expect(getState().phase).toBe('staging')
    expect(getState().stagingTableId).toBe('t-new')
    expect(getState().gameId).toBeNull()
  })

  it('GAME_OVER sets gameEnd for spectators so end game notification is visible', () => {
    setState({
      phase: 'game',
      gameId: 'g-spectate-2',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-alice', name: 'Alice', controlled: false }),
          makePlayer({ playerId: 'p-bob', name: 'Bob', controlled: false }),
        ],
      }),
    })

    handleMessage({
      type: 'event',
      method: 'GAME_OVER',
      messageId: 50,
      objectId: 'g-spectate-2',
      data: { message: 'Alice has won the game' },
    })

    const end = getState().gameEnd
    expect(end).not.toBeNull()
    expect(end?.gameInfo).toBe('Alice has won the game')
    expect(end?.matchView?.endTime).toBeDefined()
  })

  it('LBY-43: END_GAME_INFO records a played game in the local match history, not a draw nor a spectated one', async () => {
    const { matchHistoryStore } = await import('../system/matchHistory')
    await matchHistoryStore.clear()
    setState({
      phase: 'game',
      gameId: 'g-hist-1',
      game: makeGameView({
        turn: 7,
        players: [
          makePlayer({ playerId: 'p-a', name: 'Alice', controlled: true, life: 9 }),
          makePlayer({ playerId: 'p-b', name: 'Bob', controlled: false }),
        ],
      }),
    })
    handleMessage({
      type: 'event',
      method: 'END_GAME_INFO',
      messageId: 60,
      objectId: 'g-hist-1',
      data: { won: false, gameInfo: 'You lost the game on turn 7.', matchInfo: 'You need one more win to win the match.' },
    })
    await vi.waitFor(async () => {
      const list = await matchHistoryStore.list()
      expect(list).toHaveLength(1)
      expect(list[0]).toMatchObject({ gameId: 'g-hist-1', result: 'loss', opponents: ['Bob'], turns: 7, life: 9 })
    })

    handleMessage({
      type: 'event',
      method: 'END_GAME_INFO',
      messageId: 62,
      objectId: 'g-hist-1',
      data: { won: true, gameInfo: 'You won the game on turn 7.' },
    })
    setState({ gameId: 'g-hist-3' })
    handleMessage({
      type: 'event',
      method: 'END_GAME_INFO',
      messageId: 63,
      objectId: 'g-hist-3',
      data: { won: false, gameInfo: 'Game is a draw on Turn 7.' },
    })
    setState({
      phase: 'game',
      gameId: 'g-hist-2',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-c', name: 'Cy', controlled: false }),
          makePlayer({ playerId: 'p-d', name: 'Di', controlled: false }),
        ],
      }),
    })
    handleMessage({
      type: 'event',
      method: 'END_GAME_INFO',
      messageId: 61,
      objectId: 'g-hist-2',
      data: { won: false, matchInfo: 'Cy won the match!' },
    })
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(await matchHistoryStore.list()).toHaveLength(1)
  })

  it('LBY-43: the game is recorded with the deck of its table, not the last one picked', async () => {
    const { matchHistoryStore } = await import('../system/matchHistory')
    await matchHistoryStore.clear()
    const deck = (name: string) => ({ name, cards: [], sideboard: [] })
    const game = makeGameView({
      players: [
        makePlayer({ playerId: 'p-a', name: 'Alice', controlled: true }),
        makePlayer({ playerId: 'p-b', name: 'Bob', controlled: false }),
      ],
    })
    setState({
      phase: 'game',
      gameId: 'g-seat-1',
      lobby: { type: 'lobby', tables: [{ tableId: 't-seat', tableName: 'Seat', games: ['g-seat-1'], seats: [] }] } as never,
      myDeck: deck('Other deck') as never,
      seatedDecks: { 't-seat': deck('Seated deck') } as never,
    })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 64, objectId: 'g-seat-1', data: game } as never)
    expect(getState().myDeck?.name).toBe('Seated deck')
    handleMessage({ type: 'event', method: 'END_GAME_INFO', messageId: 65, objectId: 'g-seat-1', data: { won: true } } as never)
    await vi.waitFor(async () => {
      expect((await matchHistoryStore.list())[0]).toMatchObject({ gameId: 'g-seat-1', result: 'win', deckName: 'Seated deck' })
    })
    setState({ myDeck: null, seatedDecks: {} })
  })

  it('GAME_OVER autosaves the game log when enabled, and skips when disabled', async () => {
    const { gameLogStore } = await import('../system/gameLogs')
    setSetting('gameLogAutoSave', true)
    setState({
      phase: 'game',
      gameId: 'g-log-1',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p-a', name: 'Alice', controlled: true }),
          makePlayer({ playerId: 'p-b', name: 'Bob', controlled: false }),
        ],
      }),
      log: [{ id: 1, time: 5, from: 'partida', text: 'hola', gameId: 'g-log-1' }],
    })
    const before = (await gameLogStore.list()).length

    handleMessage({
      type: 'event',
      method: 'GAME_OVER',
      messageId: 51,
      objectId: 'g-log-1',
      data: { message: 'Alice has won the game' },
    })
    await vi.waitFor(async () => {
      expect((await gameLogStore.list()).length).toBe(before + 1)
      const latest = await gameLogStore.getLatest()
      expect(latest?.gameId).toBe('g-log-1')
      expect(latest?.entries.map((e) => e.text)).toEqual(['hola', 'Alice has won the game'])
    })

    setSetting('gameLogAutoSave', false)
    handleMessage({
      type: 'event',
      method: 'GAME_OVER',
      messageId: 52,
      objectId: 'g-log-1',
      data: { message: 'Alice has won the game' },
    })
    await new Promise((r) => setTimeout(r, 20))
    expect((await gameLogStore.list()).length).toBe(before + 1)
    setSetting('gameLogAutoSave', true)
  })
})


describe('table chat (U4-11)', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('enterTableChat resolves the table chat id and joins it', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-1')
    await enterTableChat('table-1')
    expect(getTableChatId).toHaveBeenCalledWith('table-1')
    expect(joinChat).toHaveBeenCalledWith('chat-table-1')
    expect(getState().tableChatId).toBe('chat-table-1')
    expect(getState().tableChatTableId).toBe('table-1')
  })

  it('enterTableChat is a no-op when already on that table chat', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-1')
    await enterTableChat('table-1')
    await enterTableChat('table-1')
    expect(getTableChatId).toHaveBeenCalledTimes(1)
    expect(joinChat).toHaveBeenCalledTimes(1)
  })

  it('enterTableChat leaves the previous table chat when switching tables', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-1')
    await enterTableChat('table-1')
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-2')
    await enterTableChat('table-2')
    expect(leaveChat).toHaveBeenCalledWith('chat-table-1')
    expect(joinChat).toHaveBeenCalledWith('chat-table-2')
    expect(getState().tableChatTableId).toBe('table-2')
  })

  it('exitTableChat leaves the chat and clears the state', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-1')
    await enterTableChat('table-1')
    exitTableChat()
    expect(leaveChat).toHaveBeenCalledWith('chat-table-1')
    expect(getState().tableChatId).toBeNull()
    expect(getState().tableChatTableId).toBeNull()
  })

  it('openStagingTable enters the table chat; leaveStagingTable exits it', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-9')
    setState({ lobby: { tables: [], users: [], rooms: [] } as never })
    openStagingTable('table-9')
    await vi.waitFor(() => expect(getState().tableChatId).toBe('chat-table-9'))
    await leaveStagingTable()
    expect(leaveChat).toHaveBeenCalledWith('chat-table-9')
    expect(getState().tableChatId).toBeNull()
    expect(getState().phase).toBe('lobby')
  })

  it('LBY-35: a leave the server refuses keeps the waiting room and says why', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-7')
    setState({ lobby: { tables: [], users: [], rooms: [] } as never })
    openStagingTable('table-7')
    await vi.waitFor(() => expect(getState().tableChatId).toBe('chat-table-7'))
    vi.mocked(leaveTable).mockResolvedValueOnce({ type: 'result', action: 'leaveTable', ok: false, error: 'Command failed' } as never)
    await leaveStagingTable()
    expect(getState().phase).toBe('staging')
    expect(getState().stagingTableId).toBe('table-7')
    expect(getState().tableChatId).toBe('chat-table-7')
    expect(getState().error).toBe(t('errors', 'leave_table_started'))
    expect(getState().error).not.toBe('Command failed')
  })

  it('LBY-35: a leave the server accepts returns to the lobby', async () => {
    setState({ phase: 'staging', stagingTableId: 'table-8', lobby: { tables: [], users: [], rooms: [] } as never })
    vi.mocked(leaveTable).mockResolvedValueOnce({ type: 'result', action: 'leaveTable', ok: true } as never)
    await leaveStagingTable()
    expect(leaveTable).toHaveBeenCalledWith('table-8')
    expect(getState().phase).toBe('lobby')
    expect(getState().stagingTableId).toBeNull()
  })

  it('CHATMESSAGE from the table chat is accepted in staging, strays are dropped', () => {
    setState({ phase: 'staging', roomChatId: 'chat-room-global', tableChatId: 'chat-table-1', chatMessages: [] })
    handleMessage({
      type: 'event',
      method: 'CHATMESSAGE',
      messageId: 1,
      objectId: 'chat-table-1',
      data: { chatId: 'chat-table-1', username: 'Rival', message: 'gl hf' },
    })
    handleMessage({
      type: 'event',
      method: 'CHATMESSAGE',
      messageId: 2,
      objectId: 'chat-other',
      data: { chatId: 'chat-other', username: 'Stranger', message: 'otra mesa' },
    })
    expect(getState().chatMessages).toHaveLength(1)
    expect(getState().chatMessages[0].message).toBe('gl hf')
  })

  it('returnToLobby leaves the table chat and drops its messages', async () => {
    vi.mocked(getTableChatId).mockResolvedValue('chat-table-1')
    await enterTableChat('table-1')
    setState({
      roomChatId: 'chat-room-global',
      chatMessages: [
        { chatId: 'chat-room-global', username: 'Alice', message: 'Lobby hello' },
        { chatId: 'chat-table-1', username: 'Rival', message: 'gl hf' },
      ],
    })
    returnToLobby()
    expect(leaveChat).toHaveBeenCalledWith('chat-table-1')
    expect(getState().tableChatId).toBeNull()
    expect(getState().chatMessages).toEqual([
      { chatId: 'chat-room-global', username: 'Alice', message: 'Lobby hello' },
    ])
  })
})

describe('tournament chat (T4)', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('enterTournamentChat resolves the tournament chat id and joins it', async () => {
    vi.mocked(getTournamentChatId).mockResolvedValue('chat-tourney-1')
    await enterTournamentChat('tourney-1')
    expect(getTournamentChatId).toHaveBeenCalledWith('tourney-1')
    expect(joinChat).toHaveBeenCalledWith('chat-tourney-1')
    expect(getState().tournamentChatId).toBe('chat-tourney-1')
    expect(getState().tournamentChatTournamentId).toBe('tourney-1')
  })

  it('enterTournamentChat is a no-op when already on that tournament chat', async () => {
    vi.mocked(getTournamentChatId).mockResolvedValue('chat-tourney-1')
    await enterTournamentChat('tourney-1')
    await enterTournamentChat('tourney-1')
    expect(getTournamentChatId).toHaveBeenCalledTimes(1)
    expect(joinChat).toHaveBeenCalledTimes(1)
  })

  it('exitTournamentChat leaves the chat and clears the state', async () => {
    vi.mocked(getTournamentChatId).mockResolvedValue('chat-tourney-1')
    await enterTournamentChat('tourney-1')
    exitTournamentChat()
    expect(leaveChat).toHaveBeenCalledWith('chat-tourney-1')
    expect(getState().tournamentChatId).toBeNull()
    expect(getState().tournamentChatTournamentId).toBeNull()
  })

  it('CHATMESSAGE from the tournament chat is accepted in game, strays are dropped', () => {
    setState({ phase: 'game', roomChatId: 'chat-room-global', gameChatId: 'chat-game-1', tournamentChatId: 'chat-tourney-1', chatMessages: [] })
    handleMessage({
      type: 'event',
      method: 'CHATMESSAGE',
      messageId: 1,
      objectId: 'chat-tourney-1',
      data: { chatId: 'chat-tourney-1', username: 'Rival', message: 'gl en el torneo' },
    })
    handleMessage({
      type: 'event',
      method: 'CHATMESSAGE',
      messageId: 2,
      objectId: 'chat-other',
      data: { chatId: 'chat-other', username: 'Stranger', message: 'otra mesa' },
    })
    expect(getState().chatMessages).toHaveLength(1)
    expect(getState().chatMessages[0].message).toBe('gl en el torneo')
  })

  it('returnToLobby leaves the tournament chat', async () => {
    vi.mocked(getTournamentChatId).mockResolvedValue('chat-tourney-1')
    await enterTournamentChat('tourney-1')
    setState({ roomChatId: 'chat-room-global', chatMessages: [] })
    returnToLobby()
    expect(leaveChat).toHaveBeenCalledWith('chat-tourney-1')
    expect(getState().tournamentChatId).toBeNull()
  })
})

describe('SHOW_TOURNAMENT — resolución tableId→tournamentId (watch de torneo)', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
  })

  it('guarda el tournamentId del callback (objectId) con el tableId de la mesa', () => {
    handleMessage({
      type: 'event',
      method: 'SHOW_TOURNAMENT',
      messageId: 1,
      objectId: 't-real',
      data: { currentTableId: 'table-9', parentTableId: null },
    })
    expect(getState().spectateTournament).toEqual({ tournamentId: 't-real', tableId: 'table-9' })
  })

  it('es idempotente: repetir el mismo callback no cambia la referencia (evita reabrir el cuadro)', () => {
    const event = {
      type: 'event' as const,
      method: 'SHOW_TOURNAMENT',
      messageId: 1,
      objectId: 't-real',
      data: { currentTableId: 'table-9' },
    }
    handleMessage(event)
    const first = getState().spectateTournament
    handleMessage({ ...event, messageId: 2 })
    expect(getState().spectateTournament).toBe(first)
  })

  it('ignora callbacks sin id de torneo o sin mesa', () => {
    handleMessage({ type: 'event', method: 'SHOW_TOURNAMENT', messageId: 1, objectId: null, data: { currentTableId: 'table-9' } })
    expect(getState().spectateTournament).toBeNull()
    handleMessage({ type: 'event', method: 'SHOW_TOURNAMENT', messageId: 2, objectId: 't-real', data: null })
    expect(getState().spectateTournament).toBeNull()
  })
})

describe('applyGameplayPreset', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
    saveGameplayPreset(null)
  })

  it('applies the simple bundle and pushes it to the server mid-game', () => {
    const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })
    handleMessage({ type: 'event', method: 'GAME_INIT', messageId: 1, objectId: 'g-1', data: makeGameView({ players: [me] }) })
    vi.clearAllMocks()
    applyGameplayPreset('simple')
    const s = getState().settings
    expect(s.gameplayPreset).toBe('simple')
    expect(s.smartStops).toBe(true)
    expect(s.manaPayment).toEqual({
      auto: true,
      restricted: false,
      useFirstAbility: false,
      confirmEmptyPool: false,
      smart: true,
    })
    expect(s.phaseStops.yourTurn.main1).toBe(false)
    expect(s.phaseStops.opponentTurn.endStep).toBe(false)
    expect(sendManaPaymentMode).toHaveBeenCalledWith('MANA_AUTO_PAYMENT_ON', 'g-1')
    expect(sendManaPaymentMode).toHaveBeenCalledWith('MANA_AUTO_PAYMENT_RESTRICTED_OFF', 'g-1')
    expect(sendManaPaymentMode).toHaveBeenCalledWith('USE_FIRST_MANA_ABILITY_OFF', 'g-1')
    expect(s.phaseStops.yourTurn.main1).toBe(false)
    expect(updatePreferences).toHaveBeenCalledWith({
      phases: expect.objectContaining({ yourTurn: expect.objectContaining({ main1: true }) }),
      confirmEmptyManaPool: false,
      appearance: expect.any(String),
    })
    expect(s.holdPriority).toBe(false)
    expect(loadGameplayPreset()).toBe('simple')
  })

  it('manual turns every automation off', () => {
    applyGameplayPreset('manual')
    const s = getState().settings
    expect(s.smartStops).toBe(false)
    expect(s.holdPriority).toBe(false)
    expect(s.manaPayment.auto).toBe(false)
    expect(s.manaPayment.smart).toBe(false)
  })

  it('does not send server commands from the lobby', () => {
    applyGameplayPreset('simple')
    expect(sendManaPaymentMode).not.toHaveBeenCalled()
    expect(updatePreferences).not.toHaveBeenCalled()
    expect(sendPlayerAction).not.toHaveBeenCalled()
    expect(loadGameplayPreset()).toBe('simple')
  })

  it('switches to custom when a preset-owned setting is touched manually', () => {
    applyGameplayPreset('simple')
    setSetting('smartStops', false)
    expect(getState().settings.gameplayPreset).toBeNull()
    expect(loadGameplayPreset()).toBeNull()
    expect(getState().settings.smartStops).toBe(false)
  })

  it('never touches the starting player preference', () => {
    setSetting('autoStartingPlayer', true)
    applyGameplayPreset('simple')
    expect(getState().settings.autoStartingPlayer).toBe(true)
  })
})

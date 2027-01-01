import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import type { DeckJson, GameView } from '../net/types'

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

const PLAYED_GAMES_KEY = 'mage-web-played-games'
const deck = (name: string) => ({ name, cards: [], sideboard: [] }) as unknown as DeckJson

const TABLES = {
  'A': { tableId: 't-a', tableName: 'Table A', games: ['A'], deckType: 'Constructed - Modern', tableState: 'DUELING', seats: [{ playerName: 'Alice' }] },
  'B': { tableId: 't-b', tableName: 'Table B', games: ['B'], deckType: 'Variant Magic - Commander', tableState: 'DUELING', seats: [{ playerName: 'Alice' }] },
}

const view = (overrides: Partial<GameView> = {}) => makeGameView({
  turn: 3,
  step: 'UPKEEP',
  myPlayerId: 'me',
  canPlayObjects: { objects: {} },
  players: [
    makePlayer({ playerId: 'me', name: 'Alice', controlled: true }),
    makePlayer({ playerId: 'opp', name: 'Bob', controlled: false }),
  ],
  ...overrides,
})

/** The client as a page load leaves it: new modules and a new store over the same browser storage. */
async function loadPage() {
  vi.resetModules()
  const { getState, setState } = await import('./state')
  const store = await import('./store')
  const { switchToGame } = await import('./matches')
  const { matchHistoryStore } = await import('../system/matchHistory')
  let messageId = 0
  const event = (method: string, objectId: string, data: unknown = {}) =>
    store.handleMessage({ type: 'event', method, messageId: ++messageId, objectId, data } as never)
  const lobby = (...games: (keyof typeof TABLES)[]) =>
    store.handleMessage({ type: 'lobby', tables: games.map((id) => TABLES[id]) } as never)
  const start = (id: keyof typeof TABLES) => {
    event('START_GAME', id, { gameId: id, currentTableId: TABLES[id].tableId, parentTableId: null })
    event('GAME_INIT', id, { gameView: view() })
  }
  const end = (id: string) => event('END_GAME_INFO', id, { won: true, matchView: { endTime: 1 } })
  const recorded = async (id: string) => vi.waitFor(async () => {
    const record = (await matchHistoryStore.list()).find((r) => r.gameId === id)
    expect(record).toBeDefined()
    return { deckName: record!.deckName, format: record!.format }
  })
  setState({ phase: 'lobby', conn: { username: 'Alice' } as never })
  return { getState, setState, seatDeck: store.seatDeck, returnToLobby: store.returnToLobby, switchToGame, event, lobby, start, end, recorded }
}

const remembered = () => Object.keys(JSON.parse(localStorage.getItem(PLAYED_GAMES_KEY) ?? '{}'))

beforeEach(() => localStorage.clear())

describe('the deck and the format of a game in the history', () => {
  it('LBY-43: they survive a page reload in the middle of the game', async () => {
    const before = await loadPage()
    before.lobby('A')
    before.seatDeck('t-a', deck('Burn'))
    before.start('A')
    before.seatDeck('t-b', deck('Elves'))

    const after = await loadPage()
    after.setState({ resumingGameId: 'A' })
    after.event('GAME_UPDATE', 'A', { gameView: view() })
    after.end('A')

    expect(await after.recorded('A')).toEqual({ deckName: 'Burn', format: 'Constructed - Modern' })
  })

  it('LBY-43: a repeated GAME_INIT after the reload does not lose them', async () => {
    const before = await loadPage()
    before.lobby('A')
    before.setState({ myDeck: deck('Burn') })
    before.start('A')
    before.seatDeck('t-b', deck('Elves'))

    const after = await loadPage()
    after.setState({ resumingGameId: 'A' })
    after.event('GAME_INIT', 'A', { gameView: view() })
    after.end('A')

    expect(await after.recorded('A')).toEqual({ deckName: 'Burn', format: 'Constructed - Modern' })
  })

  it('LBY-43: a game in the background keeps its own, and so does the one on screen', async () => {
    const page = await loadPage()
    page.lobby('A', 'B')
    page.seatDeck('t-a', deck('Burn'))
    page.seatDeck('t-b', deck('Elves'))
    page.start('A')
    page.start('B')
    expect(page.getState().gameId).toBe('A')
    expect(page.getState().myDeck?.name).toBe('Burn')

    page.end('B')
    page.end('A')

    expect(await page.recorded('B')).toEqual({ deckName: 'Elves', format: 'Variant Magic - Commander' })
    expect(await page.recorded('A')).toEqual({ deckName: 'Burn', format: 'Constructed - Modern' })
  })

  it('LBY-43: two games at once keep theirs through a reload', async () => {
    const before = await loadPage()
    before.lobby('A', 'B')
    before.seatDeck('t-a', deck('Burn'))
    before.seatDeck('t-b', deck('Elves'))
    before.start('A')
    before.start('B')

    const after = await loadPage()
    after.setState({ resumingGameId: 'A' })
    after.event('GAME_UPDATE', 'A', { gameView: view() })
    after.lobby('A', 'B')
    after.event('GAME_UPDATE', 'B', { gameView: view() })
    after.end('B')
    after.end('A')

    expect(await after.recorded('B')).toEqual({ deckName: 'Elves', format: 'Variant Magic - Commander' })
    expect(await after.recorded('A')).toEqual({ deckName: 'Burn', format: 'Constructed - Modern' })
  })

  it('LBY-43: a game whose start this page never saw takes them from its table', async () => {
    const before = await loadPage()
    before.seatDeck('t-a', deck('Burn'))

    const after = await loadPage()
    after.lobby('A')
    after.setState({ resumingGameId: 'A' })
    after.event('GAME_UPDATE', 'A', { gameView: view() })
    after.end('A')

    expect(await after.recorded('A')).toEqual({ deckName: 'Burn', format: 'Constructed - Modern' })
  })

  it('LBY-43: nothing is kept of a game that ended or was left', async () => {
    const page = await loadPage()
    page.lobby('A', 'B')
    page.seatDeck('t-a', deck('Burn'))
    page.seatDeck('t-b', deck('Elves'))
    page.start('A')
    page.start('B')
    expect(remembered().sort()).toEqual(['A', 'B'])

    page.end('B')
    expect(remembered()).toEqual(['A'])
    page.returnToLobby()
    expect(remembered()).toEqual([])
  })
})

import { makeBaseScenario, makeTable, type FakeConn, type Scenario } from '../fakeCore'
import { makeCard, makeGameView, makePlayer } from '../../src/__fixtures__/gameViews'
import type { GameView, TableView } from '../../src/net/types'

export type GameKey = 'A' | 'B'

interface Prompt {
  method: string
  data: Record<string, unknown>
}

interface TwoGame {
  tableId: string
  tableName: string
  rivals: string[]
  card: string
  started: boolean
  view: GameView
  prompt: Prompt | null
}

/**
 * Two games of one account at two tables. `joinGame` answers with the latest view and the pending
 * prompt of that game, as the proxy's ReplayCache does.
 */
export class TwoGames {
  readonly games: Record<GameKey, TwoGame>
  private conn: FakeConn | null = null
  private username = 'Alice'

  constructor(rivals: Record<GameKey, string[]> = { A: ['Bob'], B: ['Ana'] }) {
    this.games = { A: this.game('A', rivals.A, 'Forest'), B: this.game('B', rivals.B, 'Island') }
  }

  private game(key: GameKey, rivals: string[], card: string): TwoGame {
    return { tableId: `table-${key}`, tableName: `Mesa ${key}`, rivals, card, started: false, prompt: null, view: makeGameView({}) }
  }

  private paint(key: GameKey, turn: number, priority: boolean): void {
    const g = this.games[key]
    g.view = makeGameView({
      turn,
      phase: 'PRECOMBAT_MAIN',
      step: 'PRECOMBAT_MAIN',
      myPlayerId: 'me',
      activePlayerId: 'me',
      activePlayerName: this.username,
      priorityPlayerName: priority ? this.username : g.rivals[0],
      myHand: { [`hand-${key}`]: makeCard({ name: g.card, parentId: `hand-${key}`, cardTypes: ['Land'] }) },
      players: [
        makePlayer({ playerId: 'me', name: this.username, controlled: true, isHuman: true, isActive: true, hasPriority: priority }),
        ...g.rivals.map((name) => makePlayer({ playerId: `${key}-${name}`, name, isActive: false, hasPriority: !priority && name === g.rivals[0] })),
      ],
    })
  }

  private tables(): TableView[] {
    return (['A', 'B'] as const).filter((key) => this.games[key].started).map((key) => {
      const g = this.games[key]
      return {
        ...makeTable({ tableId: g.tableId, tableName: g.tableName, gameId: key }),
        tableState: 'DUELING',
        games: [key],
        seats: [this.username, ...g.rivals].map((playerName, seatIndex) => ({ playerName, seatIndex, playerType: 'HUMAN' })),
      } as TableView
    })
  }

  lobby(): void {
    this.conn?.lobby(this.tables())
  }

  start(key: GameKey, turn: number): void {
    const g = this.games[key]
    g.started = true
    this.paint(key, turn, false)
    this.conn?.event('START_GAME', { gameId: key, currentTableId: g.tableId, parentTableId: null }, key)
    this.conn?.event('GAME_INIT', { gameView: g.view }, key)
  }

  ask(key: GameKey, question: string): void {
    const g = this.games[key]
    g.prompt = { method: 'GAME_ASK', data: { message: question, gameView: g.view } }
    this.conn?.event(g.prompt.method, g.prompt.data, key)
  }

  sideboard(key: GameKey): void {
    const g = this.games[key]
    const cards = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`${key}-${i}`, { expansionSetCode: 'IKO', cardNumber: '263' }]))
    g.prompt = null
    this.conn?.event('END_GAME_INFO', { won: true, gameInfo: 'You won the game', matchView: {}, wins: 1, loses: 0, winsNeeded: 2 }, key)
    this.conn?.event('SIDEBOARD', { deck: { name: `Deck ${key}`, cards, sideboard: {} }, currentTableId: g.tableId, parentTableId: null, time: 180, flag: false }, g.tableId)
  }

  scenario(): Scenario {
    return makeBaseScenario({
      tableId: 'table-unused',
      tableName: 'unused',
      gameId: 'unused',
      gameView: makeGameView({}),
      onConnect: (conn) => { this.conn = conn },
      onRequest: (conn, action, args, requestId) => {
        this.conn = conn
        if (action === 'connect') {
          this.username = String(args.username ?? this.username)
          conn.username = this.username
          conn.ok(requestId, action, {})
          this.lobby()
          return true
        }
        const key = String(args.gameId ?? '') as GameKey
        const g = this.games[key]
        if (action === 'joinGame' && g) {
          conn.ok(requestId, action, {})
          conn.event('GAME_UPDATE', { gameView: g.view }, key)
          if (g.prompt) conn.event(g.prompt.method, g.prompt.data, key)
          return true
        }
        if (action === 'sendPlayerBoolean' && g) {
          g.prompt = null
          conn.ok(requestId, action, {})
          this.paint(key, g.view.turn + 1, false)
          conn.event('GAME_UPDATE', { gameView: g.view }, key)
          return true
        }
        return false
      },
    })
  }
}

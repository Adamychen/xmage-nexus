/**
 * Card shapes (TST-10): the two-player table of `src/__fixtures__/cardShapes.ts` served by the
 * FakeServer for manual UI checks (`SCENARIO=shapes npm run play:fake`). The state is fixed: passing or
 * clicking sends the same table back.
 */

import { makeBaseScenario, makeTable, type FakeConn, type Scenario } from '../fake'
import { cardShapesGameView, CARD_SHAPES_GAME_ID } from '../../src/__fixtures__/cardShapes'
import type { TableView } from '../../src/net/types'

export const CARD_SHAPES_TABLE_ID = 'table-card-shapes'
export const CARD_SHAPES_TABLE_NAME = 'Card shapes'

export function cardShapesScenario(): Scenario {
  let username = 'You'

  const getGameView = () => cardShapesGameView(username)
  const select = (conn: FakeConn) => {
    const gameView = getGameView()
    conn.broadcast('GAME_UPDATE', { gameView }, CARD_SHAPES_GAME_ID)
    conn.broadcast('GAME_SELECT', { message: 'Play spells and abilities.', options: { specialButton: 'Pass' }, gameView }, CARD_SHAPES_GAME_ID)
  }

  const base = makeBaseScenario({
    tableId: CARD_SHAPES_TABLE_ID,
    tableName: CARD_SHAPES_TABLE_NAME,
    gameId: CARD_SHAPES_GAME_ID,
    getGameView,
    onStartMatch: (conn) => select(conn),
    onSendPlayerUUID: (conn) => select(conn),
    onSendPlayerBoolean: (conn) => select(conn),
    onSendPlayerAction: (conn) => select(conn),
  })

  const table = (): TableView => makeTable({
    tableId: CARD_SHAPES_TABLE_ID,
    tableName: CARD_SHAPES_TABLE_NAME,
    gameId: CARD_SHAPES_GAME_ID,
    controllerName: username,
    seats: [
      { playerName: username, seatIndex: 0, playerType: 'HUMAN' },
      { playerName: 'Kiko', seatIndex: 1, playerType: 'SIM' },
    ],
  })

  return {
    onConnect: (conn) => {
      conn.raw({ type: 'connected', message: 'Proxy ready.' })
      conn.raw({ type: 'info', message: 'Proxy ready.' })
      conn.lobby([table()])
    },
    onAction: (conn, action, args, requestId) => {
      if (action === 'connect') {
        const name = String(args.username ?? '').trim()
        if (name) {
          username = name
          conn.username = name
        }
      }
      if (action === 'connect' || action === 'createTable' || action === 'createTournamentTable') {
        conn.ok(requestId, action, { tableId: CARD_SHAPES_TABLE_ID })
        conn.lobby([table()])
        return
      }
      base.onAction?.(conn, action, args, requestId)
    },
  }
}

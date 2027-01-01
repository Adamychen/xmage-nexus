import { makeBaseScenario } from '../fake'
import type { FakeConn, Scenario } from '../fake'
import type { GameView, PermanentView, PlayerView } from '../../src/net/types'
import { makeCard, makeGameView, makePlayer } from '../../src/__fixtures__/gameViews'
import { GAME_ID, TABLE_ID, SIM_NAME, HUMAN_NAME, HUMAN_PLAYER_ID, SIM_PLAYER_ID } from '../humanGameConstants'

const LANDS = ['Forest', 'Forest', 'Mountain']
const EMPTY = { red: 0, green: 0, blue: 0, white: 0, black: 0, colorless: 0 }

/**
 * Three lands tapped with nothing cast. The answers are the ones of a real 1.4.63 server: `UNDO` is
 * answered with the last view already sent (lands still tapped), and only the next priority request
 * carries the restored state. With nothing saved, `UNDO` is answered with nothing at all.
 */
export function manaUndoScenario({ ignores = false }: { ignores?: boolean } = {}): Scenario {
  let tapped = true
  const view = (shown: boolean): GameView => makeGameView({
    turn: 5, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN',
    activePlayerId: HUMAN_PLAYER_ID, priorityPlayerId: HUMAN_PLAYER_ID, myPlayerId: HUMAN_PLAYER_ID,
    myHand: Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`h-${i}`, makeCard({ id: `h-${i}`, name: 'Grizzly Bears' })])),
    canPlayObjects: { objects: { 'h-0': { basicCastAbilities: ['cast'] } } },
    players: [
      makePlayer({
        playerId: HUMAN_PLAYER_ID, name: HUMAN_NAME, controlled: true, hasPriority: true, isActive: true,
        handCount: 5, libraryCount: 40, statesSavedSize: shown ? 2 : -1,
        manaPool: shown ? { ...EMPTY, green: 2, red: 1 } : EMPTY,
        battlefield: Object.fromEntries(LANDS.map((name, i) => [`land-${i}`, {
          ...makeCard({ id: `land-${i}`, name, cardTypes: ['Land'] }), tapped: shown, controlled: true,
        } as unknown as PermanentView])),
      } as Partial<PlayerView> & { playerId: string; name: string }),
      makePlayer({ playerId: SIM_PLAYER_ID, name: SIM_NAME, controlled: false, hasPriority: false, libraryCount: 40, statesSavedSize: -1 }),
    ],
  } as unknown as Partial<GameView>)
  const askPriority = (conn: FakeConn) => conn.broadcast(
    'GAME_SELECT', { message: 'Play spells and abilities', options: {}, gameView: view(tapped) }, GAME_ID,
  )

  return makeBaseScenario({
    tableId: TABLE_ID,
    tableName: 'mana-undo-test',
    gameId: GAME_ID,
    getGameView: () => view(tapped),
    selectMessage: 'Play spells and abilities',
    onSendPlayerAction: (conn, value) => {
      if (value !== 'UNDO' || !tapped || ignores) return
      tapped = false
      conn.broadcast('GAME_UPDATE', { gameView: view(true) }, GAME_ID)
    },
    onSendPlayerUUID: (conn) => askPriority(conn),
    onSendPlayerBoolean: () => {},
  })
}

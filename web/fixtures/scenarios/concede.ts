import { TABLE } from '../table-names'
import { HumanGame } from './humanGame'
import { HUMAN_NAME, HUMAN_PLAYER_ID, SIM_NAME, SIM_PLAYER_ID } from '../humanGameConstants'
import { makePlayer } from '../../src/__fixtures__/gameViews'

/**
 * Escenario mínimo para probar la acción CONCEDE del jugador humano:
 * reutiliza el motor HumanGame (lobby/mesa/arranque ya probados) y, al recibir
 * `sendPlayerAction` con `action: 'CONCEDE'`, emite GAME_OVER (el servidor real
 * termina la partida y el oponente gana).
 */
export function concedeScenario(): ReturnType<HumanGame['scenario']> {
  const game = new HumanGame({
    tableName: TABLE.concede,
    lands: [{ name: 'Mountain', count: 7 }],
    hand: ['Mountain', 'Mountain', 'Mountain', 'Mountain'],
    playable: [],
  })
  const base = game.scenario()

  return {
    onConnect: base.onConnect,
    onAction: (conn, action, args, requestId) => {
      if (action === 'sendPlayerAction') {
        const act = (args as { action?: string } | undefined)?.action
        if (act === 'CONCEDE') {
          conn.ok(requestId, action, {})
          conn.broadcast(
            'GAME_OVER',
            { message: `Player ${SIM_NAME} is the winner` },
            game.gameId,
          )
          conn.broadcast(
            'END_GAME_INFO',
            {
              players: [
                makePlayer({ playerId: HUMAN_PLAYER_ID, name: HUMAN_NAME, controlled: true, hasLeft: true }),
                makePlayer({ playerId: SIM_PLAYER_ID, name: SIM_NAME, controlled: false }),
              ],
              gameInfo: 'You lost the game on turn 1.',
              matchInfo: `${SIM_NAME} won the match!`,
              additionalInfo: '',
              won: false,
              wins: 0,
              loses: 0,
              winsNeeded: 1,
              matchView: { result: `${HUMAN_NAME} [0-1], ${SIM_NAME} [1-0]`, games: [game.gameId], endTime: Date.now() },
            },
            game.gameId,
          )
          return
        }
      }
      base.onAction!(conn, action, args, requestId)
    },
  }
}

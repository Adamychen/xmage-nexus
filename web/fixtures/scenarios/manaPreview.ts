import { TABLE } from '../table-names'
import { makeBaseScenario } from '../fake'
import type { Scenario } from '../fake'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../../src/__fixtures__/gameViews'
import type { CardView, GameView } from '../../src/net/types'
import { GAME_ID, TABLE_ID, SIM_NAME, HUMAN_NAME, HUMAN_PLAYER_ID, SIM_PLAYER_ID } from '../humanGameConstants'

const LANDS = { Plains: 'W', Forest: 'G', Mountain: 'R' }

/** The board of the report behind MNA-14: three Plains, a Forest and a Mountain, with a Renewed
 *  Solidarity and a Hare Apparent in hand. */
export function manaPreviewScenario(): Scenario {
  const land = (id: string, name: keyof typeof LANDS) =>
    makePermanent({
      id, name, cardTypes: ['LAND'], superTypes: ['BASIC'], subTypes: [name.toUpperCase()],
      rules: [`{T}: Add {${LANDS[name]}}.`], controllerId: HUMAN_PLAYER_ID,
    })
  const spell = (id: string, name: string, cost: string[]): CardView =>
    makeCard({ id, name, cardTypes: ['CREATURE'], manaCostLeftStr: cost, manaValue: cost.length })

  const getGameView = (): GameView =>
    makeGameView({
      turn: 3, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN',
      myPlayerId: HUMAN_PLAYER_ID, activePlayerId: HUMAN_PLAYER_ID, activePlayerName: HUMAN_NAME, priorityPlayerName: HUMAN_NAME,
      players: [
        makePlayer({
          playerId: HUMAN_PLAYER_ID, name: HUMAN_NAME, controlled: true, isActive: true, hasPriority: true, handCount: 2,
          battlefield: Object.fromEntries(
            [land('p1', 'Plains'), land('p2', 'Plains'), land('p3', 'Plains'), land('f1', 'Forest'), land('m1', 'Mountain')].map((l) => [l.id, l]),
          ),
        }),
        makePlayer({ playerId: SIM_PLAYER_ID, name: SIM_NAME, isHuman: false }),
      ],
      myHand: {
        solidarity: spell('solidarity', 'Renewed Solidarity', ['{2}', '{W}']),
        hare: spell('hare', 'Hare Apparent', ['{1}', '{W}']),
      },
      canPlayObjects: {
        objects: {
          solidarity: { basicCastAbilities: [{ id: 'c1', value: 'Cast Renewed Solidarity' }] },
          hare: { basicCastAbilities: [{ id: 'c2', value: 'Cast Hare Apparent' }] },
        },
      },
    })

  return makeBaseScenario({ tableId: TABLE_ID, tableName: TABLE.manaPreview, gameId: GAME_ID, getGameView, selectMessage: 'Play spells and abilities' })
}

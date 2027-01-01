import { TABLE } from '../table-names'
/**
 * A blocked attacker that must split its damage, step by step:
 * 1. The human attacks with one creature.
 * 2. The sim blocks it with every creature it has.
 * 3. The engine asks for the split once (GAME_GET_MULTI_AMOUNT). There is no order of blockers:
 *    the damage assignment order is no longer in the rules nor in the engine.
 * 4. Combat damage resolves.
 *
 * The question carries what `CombatGroup.blockerDamage` and `HumanPlayer` send: the title and the
 * header in `options`, the limits of the sum in `min`/`max`, and for every row the whole damage as
 * its own maximum, with no id other than the one inside the HTML of the creature's name.
 */

import { makeBaseScenario } from '../fake'
import type { Scenario } from '../fake'
import { makePermanent } from '../../src/__fixtures__/gameViews'
import type { CardView, GameView, ManaPoolView, PermanentView, PlayerView } from '../../src/net/types'
import {
  GAME_ID, TABLE_ID, SIM_NAME, HUMAN_NAME, HUMAN_PLAYER_ID, SIM_PLAYER_ID,
} from '../humanGameConstants'

interface SplitCreature {
  name: string
  power: number
  toughness: number
  damage?: number
  expansionSetCode?: string
  cardNumber?: string
  isToken?: boolean
  faceDown?: boolean
}

export interface MultiBlockOptions {
  attacker?: SplitCreature
  blockers?: SplitCreature[]
  trample?: boolean
  /** Every answer the client sends to the question, as it travels. */
  answers?: string[]
}

const ATTACKER_ID = 'a7700000-0000-4000-8000-000000000001'
export const SPLIT_ATTACKER_ID = ATTACKER_ID
export const splitBlockerId = (index: number) => `${(0xb10c0000 + index).toString(16)}-0000-4000-8000-000000000002`

const logName = (id: string, c: SplitCreature) =>
  c.faceDown
    ? "<font color='#F0F8FF'>face down creature</font>"
    : `<font color='#90EE90' object_id='${id}'>${c.name}</font> [${id.slice(0, 3)}]`

const DEFAULT_ATTACKER: SplitCreature = { name: 'Colossal Dreadmaw', power: 6, toughness: 6 }
const DEFAULT_BLOCKERS: SplitCreature[] = [
  { name: 'Grizzly Bears', power: 2, toughness: 2 },
  { name: 'Raging Goblin', power: 1, toughness: 1 },
]

/** The question as `CombatGroup.blockerDamage` builds it. */
export function combatSplitPayload(attacker: SplitCreature, blockers: SplitCreature[], trample: boolean) {
  const damage = attacker.power
  let remaining = damage
  const messages = blockers.map((blocker, index) => {
    const defaultValue = Math.min(remaining, Math.max(blocker.toughness - (blocker.damage ?? 0), 0))
    remaining -= defaultValue
    return { message: `${logName(splitBlockerId(index), blocker)}, P/T: ${blocker.power}/${blocker.toughness}`, min: 0, max: damage, defaultValue }
  })
  const min = trample ? damage - remaining : damage
  if (!trample) messages[0].defaultValue += remaining
  const header = `Assign combat damage among creatures blocking ${logName(ATTACKER_ID, attacker)}, P/T: ${attacker.power}/${attacker.toughness}`
  return {
    messages,
    min,
    max: damage,
    options: trample
      ? { title: 'Assign combat damage (with trample)', header: `${header} (Unassigned damage tramples through)` }
      : { title: 'Assign combat damage', header },
  }
}

export function combatMultiBlockScenario({
  attacker = DEFAULT_ATTACKER,
  blockers = DEFAULT_BLOCKERS,
  trample = false,
  answers = [],
}: MultiBlockOptions = {}): Scenario {
  const tableId = TABLE_ID
  const gameId = GAME_ID

  const permanentOf = (id: string, c: SplitCreature, controlled: boolean): PermanentView => makePermanent({
    id,
    name: c.faceDown ? '' : c.name,
    displayName: c.faceDown ? '' : c.name,
    parentId: id,
    controlled,
    power: String(c.power),
    toughness: String(c.toughness),
    damage: c.damage ?? 0,
    cardTypes: ['Creature'],
    ...(c.expansionSetCode ? { expansionSetCode: c.expansionSetCode, cardNumber: c.cardNumber ?? '0' } : null),
    ...(c.isToken ? { isToken: true } : null),
    ...(c.faceDown ? { faceDown: true, morphed: true } : null),
  })

  const myAttacker = permanentOf(ATTACKER_ID, attacker, true)
  const simBlockers = blockers.map((c, index) => permanentOf(splitBlockerId(index), c, false))
  const blockersById = Object.fromEntries(simBlockers.map((b) => [b.parentId!, b]))

  let stage: 'attack' | 'blocked' | 'damage' | 'resolved' = 'attack'

  const getGameView = (combatGroups: unknown[] = []): GameView => ({
    turn: 3,
    phase: 'COMBAT',
    step: stage === 'attack' ? 'DECLARE_ATTACKERS' : stage === 'blocked' ? 'DECLARE_BLOCKERS' : stage === 'damage' ? 'COMBAT_DAMAGE' : 'POSTCOMBAT_MAIN',
    activePlayerId: HUMAN_PLAYER_ID,
    priorityPlayerId: HUMAN_PLAYER_ID,
    combat: combatGroups as unknown as GameView['combat'],
    players: [
      {
        playerId: HUMAN_PLAYER_ID,
        name: HUMAN_NAME,
        life: 20,
        controlled: true,
        isActive: true,
        hasPriority: true,
        battlefield: { [myAttacker.parentId!]: myAttacker },
        libraryCount: 40,
        handCount: 5,
        graveyard: {},
        exile: {},
        commandList: [],
        manaPool: {} as ManaPoolView,
      } as unknown as PlayerView,
      {
        playerId: SIM_PLAYER_ID,
        name: SIM_NAME,
        life: 20,
        controlled: false,
        isActive: false,
        hasPriority: false,
        battlefield: stage === 'resolved' ? {} : blockersById,
        libraryCount: 40,
        handCount: 5,
        graveyard:
          stage === 'resolved'
            ? Object.fromEntries(simBlockers.map((b) => [b.parentId!, { name: b.name, displayName: b.displayName, manaValue: 0 } as CardView]))
            : {},
        exile: {},
        commandList: [],
        manaPool: {} as ManaPoolView,
      } as unknown as PlayerView,
    ],
    stack: {},
    canPlayObjects: {},
  } as unknown as GameView)

  return makeBaseScenario({
    tableId,
    tableName: TABLE.combatMultiBlock,
    gameId,
    getGameView: () => getGameView(),
    onStartMatch: (conn) => {
      conn.broadcast(
        'GAME_SELECT',
        {
          message: 'Select attackers',
          options: { possibleAttackers: [myAttacker.parentId!], specialButton: 'All attack' },
          gameView: getGameView(),
        },
        GAME_ID,
      )
    },
    onSendPlayerUUID: (conn) => {
      // Declaring the attacker (it taps because it has no vigilance)
      myAttacker.tapped = true
      const combatGroups = [{ attackers: { [myAttacker.parentId!]: {} }, blockers: {}, isBlocked: false }]
      conn.broadcast('GAME_UPDATE', { gameView: getGameView(combatGroups) }, GAME_ID)
      conn.broadcast(
        'GAME_SELECT',
        {
          message: 'Select attackers',
          options: { possibleAttackers: [myAttacker.parentId!], specialButton: 'All attack' },
          gameView: getGameView(combatGroups),
        },
        GAME_ID,
      )
    },
    onSendPlayerBoolean: (conn) => {
      if (stage === 'attack') {
        // Confirm attackers -> the sim blocks the attacker with everything
        stage = 'blocked'
        const multiBlockCombat = [
          {
            attackers: { [myAttacker.parentId!]: myAttacker },
            blockers: blockersById,
            isBlocked: true,
            defenderId: SIM_PLAYER_ID,
            defenderName: SIM_NAME,
          },
        ]
        conn.broadcast('GAME_UPDATE', { gameView: getGameView(multiBlockCombat) }, GAME_ID)

        stage = 'damage'
        setTimeout(() => {
          conn.broadcast(
            'GAME_GET_MULTI_AMOUNT',
            { ...combatSplitPayload(attacker, blockers, trample), gameView: getGameView(multiBlockCombat) },
            GAME_ID,
          )
        }, 1200)
      }
    },
    onSendPlayerString: (conn, value) => {
      if (stage === 'damage') {
        answers.push(value)
        // Damage amounts sent -> Resolve combat damage and cleanup blockers
        stage = 'resolved'
        conn.broadcast('GAME_UPDATE', { gameView: getGameView([]) }, GAME_ID)
        conn.broadcast(
          'GAME_INFORM',
          { message: `${attacker.name} deals its damage to the creatures blocking it.` },
          GAME_ID,
        )
      }
    },
  })
}

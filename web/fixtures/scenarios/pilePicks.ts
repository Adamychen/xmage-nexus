import { TABLE } from '../table-names'
import { makeBaseScenario, type FakeConn, type Scenario } from '../fake'
import { makePermanent } from '../../src/__fixtures__/gameViews'
import type { GameView, PermanentView, PlayerView } from '../../src/net/types'
import { GAME_ID, TABLE_ID, SIM_NAME, HUMAN_NAME, HUMAN_PLAYER_ID, SIM_PLAYER_ID } from '../humanGameConstants'

/**
 * TGT-13: "Tap N untapped tokens you control" (Baylen, the Haymaker) over a board of piles, asked
 * the way the engine asks it (`HumanPlayer.choose`): one prompt per answer, the chosen ids listed in
 * `chosenTargets` and left out of `possibleTargets` (`Target.keepValidPossibleTargets`), a chosen id
 * sent again takes it back, and the question closes by itself on the last one.
 */
export interface PilePicksOptions {
  /** Ids the question accepts. */
  pool: string[]
  count: number
  message?: string
  /** What the question does to the chosen ones when it closes. */
  effect?: 'tap' | 'none'
  delayMs?: number
  /** The last answer closes the question only after this, so a test can look at the board before it does. */
  closeAfter?: Promise<void>
  /** Ids a spell on the stack already points at. */
  stackTargets?: string[]
}

export interface PilePicksRun {
  answers: string[]
  chosen: string[]
  done: boolean
}

export const SOLDIERS = Array.from({ length: 8 }, (_, i) => `soldier-${i + 1}`)
export const TREASURES = Array.from({ length: 4 }, (_, i) => `treasure-${i + 1}`)
export const FORESTS = Array.from({ length: 5 }, (_, i) => `forest-${i + 1}`)
export const RIVAL_ZOMBIES = Array.from({ length: 6 }, (_, i) => `zombie-${i + 1}`)

const token = (id: string, name: string, extra: Partial<PermanentView>) =>
  makePermanent({ id, name, cardNumber: '0', expansionSetCode: 'TEST', isToken: true, ...extra })
const creatureToken = (id: string, name: string) =>
  token(id, name, { cardTypes: ['Creature', 'Token'], subTypes: [name], power: '1', toughness: '1' })
const treasure = (id: string) => token(id, 'Treasure', { cardTypes: ['Artifact', 'Token'], subTypes: ['Treasure'] })
const land = (id: string, name: string) =>
  makePermanent({ id, name, cardNumber: '0', expansionSetCode: 'TEST', cardTypes: ['Land'] })
const creature = (id: string, name: string, pt: string) =>
  makePermanent({ id, name, cardNumber: '0', expansionSetCode: 'TEST', cardTypes: ['Creature'], power: pt, toughness: pt })

const byId = (cards: PermanentView[]) => Object.fromEntries(cards.map((card) => [card.id as string, card]))

export function pilePicksScenario(options: PilePicksOptions, run: PilePicksRun = { answers: [], chosen: [], done: false }): Scenario {
  const { pool, count, effect = 'tap', delayMs = 60, closeAfter, stackTargets = [] } = options
  const message = options.message ?? 'Select untapped tokens you control'
  let conn: FakeConn | null = null

  const mine = (): PermanentView[] => [
    creature('baylen', 'Baylen, the Haymaker', '4'),
    ...SOLDIERS.map((id) => creatureToken(id, 'Soldier')),
    creature('bears', 'Grizzly Bears', '2'),
    ...TREASURES.map(treasure),
    ...FORESTS.map((id) => land(id, 'Forest')),
    land('mountain-1', 'Mountain'),
  ]
  const theirs = (): PermanentView[] => [
    creature('giant', 'Hill Giant', '3'),
    ...RIVAL_ZOMBIES.map((id) => creatureToken(id, 'Zombie')),
    ...[1, 2, 3].map((n) => land(`swamp-${n}`, 'Swamp')),
  ]
  const settled = (cards: PermanentView[]) => byId(cards.map((card) => (
    effect === 'tap' && run.done && run.chosen.includes(card.id as string) ? { ...card, tapped: true } : card
  )))

  const player = (id: string, name: string, controlled: boolean, cards: PermanentView[]): PlayerView => ({
    playerId: id, name, life: 20, controlled, isHuman: controlled, hasPriority: controlled, isActive: controlled,
    handCount: 0, libraryCount: 40, battlefield: settled(cards),
  } as unknown as PlayerView)

  const getGameView = (): GameView => ({
    turn: 3, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN',
    activePlayerId: HUMAN_PLAYER_ID, priorityPlayerId: HUMAN_PLAYER_ID, myPlayerId: HUMAN_PLAYER_ID,
    players: [player(HUMAN_PLAYER_ID, HUMAN_NAME, true, mine()), player(SIM_PLAYER_ID, SIM_NAME, false, theirs())],
    myHand: {}, canPlayObjects: { objects: {} }, combat: [], exiles: [], revealed: [], lookedAt: [],
    stack: stackTargets.length === 0 ? {} : {
      'bolt-1': { id: 'bolt-1', name: 'Lightning Bolt', cardTypes: ['Instant'], expansionSetCode: 'TEST', cardNumber: '0', manaValue: 1, targets: stackTargets },
    },
  } as unknown as GameView)

  const ask = () => conn?.broadcast('GAME_TARGET', {
    message: count === 1 ? message : `${message} (selected ${run.chosen.length} of ${count}, min ${count})`,
    cardsView1: {}, flag: true, min: 0, max: 0,
    options: { possibleTargets: pool.filter((id) => !run.chosen.includes(id)), chosenTargets: [...run.chosen], targetZone: 'BATTLEFIELD' },
    gameView: getGameView(),
  }, GAME_ID)
  const later = (emit: () => void) => { setTimeout(emit, delayMs) }

  return makeBaseScenario({
    tableId: TABLE_ID,
    tableName: TABLE.pilePicks,
    gameId: GAME_ID,
    getGameView,
    onConnect: (c) => { conn = c },
    onStartMatch: (c) => {
      conn = c
      run.answers.length = 0
      run.chosen = []
      run.done = false
      later(ask)
    },
    onSendPlayerUUID: (c, uuid) => {
      conn = c
      run.answers.push(uuid)
      if (run.done) return
      if (run.chosen.includes(uuid)) run.chosen = run.chosen.filter((id) => id !== uuid)
      else if (pool.includes(uuid)) run.chosen = [...run.chosen, uuid]
      if (run.chosen.length < count) {
        later(ask)
        return
      }
      const close = () => {
        run.done = true
        conn?.broadcast('GAME_UPDATE', { gameView: getGameView() }, GAME_ID)
        conn?.broadcast('GAME_SELECT', { message: 'Priority', gameView: getGameView() }, GAME_ID)
      }
      if (closeAfter) void closeAfter.then(() => later(close))
      else later(close)
    },
  })
}

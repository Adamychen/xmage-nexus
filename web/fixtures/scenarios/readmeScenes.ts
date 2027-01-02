/**
 * The scenes of the README and website clips (`npm run record:media`): one believable two-player
 * game in the middle of turn 8, and the views it goes through, each with the moment it arrives.
 */

import { makeBaseScenario, type FakeConn, type Scenario } from '../fake'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../../src/__fixtures__/gameViews'
import type { CardView, GameView, PermanentView } from '../../src/net/types'

const GAME_ID = 'game-readme'
const ME = 'readme-me'
const RIVAL = 'readme-rival'
export const MY_NAME = 'Elena'
const RIVAL_NAME = 'Marcus'

type Printing = [set: string, number: string, types: string, cost: string, pt: string, subTypes: string, rules?: string[], rarity?: string]

const CARDS: Record<string, Printing> = {
  'Plains': ['DOM', '250', 'LAND', '', '', 'PLAINS'],
  'Mountain': ['DOM', '262', 'LAND', '', '', 'MOUNTAIN'],
  'Sacred Foundry': ['GRN', '254', 'LAND', '', '', 'MOUNTAIN PLAINS'],
  'Clifftop Retreat': ['DOM', '239', 'LAND', '', '', ''],
  'Battlefield Forge': ['ORI', '244', 'LAND', '', '', ''],
  'Forest': ['DOM', '266', 'LAND', '', '', 'FOREST'],
  'Swamp': ['DOM', '258', 'LAND', '', '', 'SWAMP'],
  'Overgrown Tomb': ['GRN', '253', 'LAND', '', '', 'SWAMP FOREST'],
  'Woodland Cemetery': ['DOM', '248', 'LAND', '', '', ''],
  'Aurelia, the Warleader': ['GTC', '143', 'CREATURE', '{2}{R}{R}{W}{W}', '3/4', 'ANGEL', ['Flying, vigilance, haste', 'Whenever {this} attacks for the first time each turn, untap all creatures you control. After this phase, there is an additional combat phase.'], 'MYTHIC'],
  'Serra Angel': ['DOM', '33', 'CREATURE', '{3}{W}{W}', '4/4', 'ANGEL', ['Flying', 'Vigilance']],
  'Boros Reckoner': ['GTC', '215', 'CREATURE', '{R/W}{R/W}{R/W}', '3/3', 'MINOTAUR WIZARD', ['Whenever {this} is dealt damage, it deals that much damage to any target.', '{R/W}: {this} gains first strike until end of turn.']],
  'Ash Zealot': ['RTR', '86', 'CREATURE', '{R}{R}', '2/2', 'HUMAN WARRIOR', ['First strike, haste', 'Whenever a player casts a spell from a graveyard, {this} deals 3 damage to that player.']],
  'Monastery Swiftspear': ['KTK', '118', 'CREATURE', '{R}', '1/2', 'HUMAN MONK', ['Haste', 'Prowess']],
  'Lightning Helix': ['RAV', '213', 'INSTANT', '{R}{W}', '', '', ['{this} deals 3 damage to any target and you gain 3 life.']],
  'Path to Exile': ['CON', '15', 'INSTANT', '{W}', '', '', ['Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.']],
  'Boros Charm': ['GTC', '148', 'INSTANT', '{R}{W}', '', '', ['Choose one']],
  'Lightning Bolt': ['M11', '149', 'INSTANT', '{R}', '', '', ['{this} deals 3 damage to any target.']],
  'Tarmogoyf': ['MMA', '166', 'CREATURE', '{1}{G}', '4/5', 'LHURGOYF', ["{this}'s power is equal to the number of card types among cards in all graveyards and its toughness is equal to that number plus 1."]],
  'Scavenging Ooze': ['M21', '204', 'CREATURE', '{1}{G}', '2/2', 'OOZE', ['{G}: Exile target card from a graveyard. If it was a creature card, put a +1/+1 counter on {this} and you gain 1 life.']],
  'Elvish Mystic': ['M14', '169', 'CREATURE', '{G}', '1/1', 'ELF DRUID', ['{T}: Add {G}.']],
  'Vampire Nighthawk': ['ZEN', '116', 'CREATURE', '{1}{B}{B}', '2/3', 'VAMPIRE SHAMAN', ['Flying', 'Deathtouch', 'Lifelink']],
  'Thoughtseize': ['THS', '107', 'SORCERY', '{B}', '', '', []],
}

function fields(name: string): Partial<CardView> & { name: string } {
  const [set, number, type, cost, pt, subTypes, rules = [], rarity = 'RARE'] = CARDS[name]!
  const symbols = cost.match(/\{[^}]+\}/g) ?? []
  const color = { white: cost.includes('W'), blue: cost.includes('U'), black: cost.includes('B'), red: cost.includes('R'), green: cost.includes('G') }
  const [power, toughness] = pt.split('/')
  const basic = ['Plains', 'Mountain', 'Forest', 'Swamp'].includes(name)
  return {
    name, displayName: name, displayFullName: name, expansionSetCode: set, cardNumber: number, cardTypes: [type],
    superTypes: basic ? ['BASIC'] : rarity === 'MYTHIC' ? ['LEGENDARY'] : [],
    subTypes: subTypes ? subTypes.split(' ') : [],
    manaCostLeftStr: symbols, manaCostRightStr: [],
    manaValue: symbols.reduce((n, s) => n + (Number(s.slice(1, -1)) || 1), 0),
    color, frameColor: color, rules, rarity,
    ...(pt ? { power, toughness, originalPower: power, originalToughness: toughness } : null),
  }
}

/** A card keeps its id from zone to zone, as on the server: the client tells a death from a mill by it. */
const card = (name: string): CardView => makeCard({ ...fields(name), id: name, parentId: name })

function permanent(name: string, mine: boolean, extra: Partial<PermanentView> = {}, id = name): PermanentView {
  return makePermanent({
    ...fields(name), id, parentId: id, mageObjectType: 'PERMANENT', attachments: [], counters: [],
    controlled: mine, controllerId: mine ? ME : RIVAL, controllerName: mine ? MY_NAME : RIVAL_NAME, ...extra,
  })
}

const byId = <T extends { id?: string }>(list: T[]): Record<string, T> => Object.fromEntries(list.map((c) => [c.id!, c]))

const MY_LANDS = ['Plains', 'Plains', 'Mountain', 'Mountain', 'Sacred Foundry', 'Clifftop Retreat', 'Battlefield Forge']
const RIVAL_LANDS = ['Forest', 'Forest', 'Swamp', 'Swamp', 'Overgrown Tomb', 'Woodland Cemetery']

interface Table {
  hand?: string[]
  mine?: PermanentView[]
  rival?: PermanentView[]
  /** How many of my lands are tapped. */
  tapped?: number
  life?: [mine: number, rival: number]
  myGraveyard?: string[]
  rivalGraveyard?: string[]
  stack?: CardView[]
  step?: string
  combat?: unknown[]
  playable?: string[]
}

const HAND = ['Aurelia, the Warleader', 'Lightning Helix', 'Path to Exile', 'Mountain']
const ANGEL = () => permanent('Serra Angel', true)
const ZEALOT = (extra?: Partial<PermanentView>) => permanent('Ash Zealot', true, extra)
const RECKONER = (extra?: Partial<PermanentView>) => permanent('Boros Reckoner', true, extra)
const SWIFTSPEAR = (extra?: Partial<PermanentView>) => permanent('Monastery Swiftspear', true, extra)
const GOYF = () => permanent('Tarmogoyf', false, { tapped: true })
const OOZE = () => permanent('Scavenging Ooze', false, { tapped: true, power: '4', toughness: '4', counters: [{ name: 'P1P1', count: 2 }] })
const NIGHTHAWK = (extra?: Partial<PermanentView>) => permanent('Vampire Nighthawk', false, extra)
const MYSTIC = (extra?: Partial<PermanentView>) => permanent('Elvish Mystic', false, extra)

function view(t: Table): GameView {
  const step = t.step ?? 'PRECOMBAT_MAIN'
  const hand = (t.hand ?? HAND).map(card)
  const mine = t.mine ?? [ANGEL(), RECKONER(), ZEALOT()]
  const rival = t.rival ?? [GOYF(), OOZE(), NIGHTHAWK()]
  const [life, rivalLife] = t.life ?? [17, 14]
  const objects = Object.fromEntries((t.playable ?? t.hand ?? HAND).map((name) => [name, { basicCastAbilities: [{ id: name, value: 'Cast' }] }]))
  return makeGameView({
    players: [
      makePlayer({
        playerId: ME, name: MY_NAME, controlled: true, life, isActive: true, hasPriority: true, libraryCount: 44, handCount: hand.length,
        battlefield: byId([...MY_LANDS.map((n, i) => permanent(n, true, { tapped: i >= MY_LANDS.length - (t.tapped ?? 0) }, `my-land-${i}`)), ...mine]),
        graveyard: byId((t.myGraveyard ?? ['Lightning Bolt', 'Boros Charm']).map(card)),
      }),
      makePlayer({
        playerId: RIVAL, name: RIVAL_NAME, life: rivalLife, libraryCount: 45, handCount: 3,
        battlefield: byId([...RIVAL_LANDS.map((n, i) => permanent(n, false, { tapped: i < 3 }, `rival-land-${i}`)), ...rival]),
        graveyard: byId((t.rivalGraveyard ?? ['Thoughtseize']).map(card)),
      }),
    ],
    myPlayerId: ME, myHand: byId(hand), turn: 8, step, phase: t.combat ? 'COMBAT' : step,
    activePlayerId: ME, activePlayerName: MY_NAME, priorityPlayerName: MY_NAME,
    stack: byId(t.stack ?? []), combat: (t.combat ?? []) as GameView['combat'], canPlayObjects: { objects },
  })
}

const spell = (name: string, targets: string[] = []): CardView => ({ ...card(name), controllerId: ME, targets } as CardView)
const without = (...names: string[]) => HAND.filter((n) => !names.includes(n))

export interface Step {
  /** Milliseconds from the start of the clip. */
  at: number
  view?: GameView
  /** A question of the game that comes with the view, in place of the usual priority. */
  target?: { message: string; ids: string[] }
  setting?: [key: string, value: unknown]
  /** The id of the card the pointer rests on; null takes it off the board. */
  hover?: string | null
}

export interface Scene {
  length: number
  settings?: Record<string, unknown>
  steps: Step[]
}

function mythic(): Scene {
  const aurelia = 'Aurelia, the Warleader'
  const hand = without(aurelia)
  return {
    length: 5600,
    steps: [
      { at: 0, view: view({}) },
      { at: 700, view: view({ hand, tapped: 6, stack: [spell(aurelia)], playable: [] }) },
      { at: 2000, view: view({ hand, tapped: 6, mine: [ANGEL(), RECKONER(), ZEALOT(), permanent(aurelia, true)], playable: [] }) },
    ],
  }
}

function removal(): Scene {
  const helix = 'Lightning Helix'
  const hand = without(helix)
  const onStack = (targets: string[], tapped: number) => view({ hand, tapped, stack: [spell(helix, targets)], playable: [] })
  const after: Table = { hand, tapped: 2, life: [20, 14], myGraveyard: ['Lightning Bolt', 'Boros Charm', helix], playable: [] }
  return {
    length: 6000,
    steps: [
      { at: 0, view: view({}) },
      { at: 700, view: onStack([], 0), target: { message: 'Select any target', ids: ['Tarmogoyf', 'Scavenging Ooze', 'Vampire Nighthawk', RIVAL] } },
      { at: 2100, view: onStack(['Vampire Nighthawk'], 2) },
      // The server sends a spell's damage in one view and buries the creature in the next one.
      { at: 3500, view: view({ ...after, rival: [GOYF(), OOZE(), NIGHTHAWK({ damage: 3 })] }) },
      { at: 3550, view: view({ ...after, rival: [GOYF(), OOZE()], rivalGraveyard: ['Thoughtseize', 'Vampire Nighthawk'] }) },
    ],
  }
}

function combat(): Scene {
  const hand = without('Aurelia, the Warleader')
  const group = (attacker: PermanentView, blockers: PermanentView[] = []) =>
    ({ attackers: byId([attacker]), blockers: byId(blockers), blocked: blockers.length > 0, defenderId: RIVAL, defenderName: RIVAL_NAME })
  const attacking = { tapped: true }
  const mine = [ANGEL(), RECKONER(attacking), ZEALOT(attacking), SWIFTSPEAR(attacking)]
  const rest = { hand, playable: [], rivalGraveyard: ['Thoughtseize'] }
  const attack = [ANGEL(), RECKONER(attacking), ZEALOT(attacking)].map((a) => group(a))
  return {
    length: 6000,
    steps: [
      { at: 0, view: view({ ...rest, mine: [ANGEL(), RECKONER(), ZEALOT(), SWIFTSPEAR()], rival: [GOYF(), OOZE(), MYSTIC()] }) },
      { at: 700, view: view({ ...rest, mine, rival: [GOYF(), OOZE(), MYSTIC()], step: 'DECLARE_ATTACKERS', combat: [...attack, group(SWIFTSPEAR(attacking))] }) },
      { at: 1800, view: view({ ...rest, mine, rival: [GOYF(), OOZE(), MYSTIC()], step: 'DECLARE_BLOCKERS', combat: [...attack, group(SWIFTSPEAR(attacking), [MYSTIC()])] }) },
      { at: 2900, view: view({ ...rest, mine: [ANGEL(), RECKONER(attacking), ZEALOT(attacking), SWIFTSPEAR({ ...attacking, damage: 1 })], rival: [GOYF(), OOZE()], life: [17, 5], rivalGraveyard: ['Thoughtseize', 'Elvish Mystic'], step: 'POSTCOMBAT_MAIN' }) },
    ],
  }
}

function compact(): Scene {
  return {
    length: 5600,
    settings: { cardStyle: 'classic' },
    steps: [
      { at: 0, view: view({}) },
      { at: 1500, setting: ['cardStyle', 'compact'] },
      { at: 2700, hover: 'Serra Angel' },
      { at: 4100, hover: null },
    ],
  }
}

export const SCENES: Record<string, () => Scene> = { mythic, removal, combat, compact }

/** A fake server with the table on its first view; `play` sends the view of a later step. */
export function readmeScenario(scene: Scene): { scenario: () => Scenario; play: (step: Step) => void } {
  let conn: FakeConn | null = null
  const play = (step: Step) => {
    if (!step.view) return
    conn?.broadcast('GAME_UPDATE', { gameView: step.view }, GAME_ID)
    if (step.target) {
      conn?.broadcast('GAME_TARGET', { message: step.target.message, targets: step.target.ids, options: { possibleTargets: step.target.ids }, gameView: step.view }, GAME_ID)
    } else {
      conn?.broadcast('GAME_SELECT', { message: 'Play spells and abilities.', options: { specialButton: 'Pass' }, gameView: step.view }, GAME_ID)
    }
  }
  return {
    play,
    scenario: () => makeBaseScenario({
      tableId: 'table-readme', tableName: 'Duel', gameId: GAME_ID, getGameView: () => scene.steps[0]!.view!,
      onConnect: (c) => { conn = c },
      onStartMatch: (c) => { conn = c; play(scene.steps[0]!) },
    }),
  }
}

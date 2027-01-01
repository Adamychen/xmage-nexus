import type { CardView, GameView, PermanentView, PlayerView } from '../net/types'
import { commanderShowcaseGameView } from './commanderShowcase'
import { makePermanent } from './gameViews'

export const TOKEN_COPIES_GAME_ID = 'game-token-copies'

type Print = Partial<PermanentView> & { name: string }

const NO_COLOR = { white: false, blue: false, black: false, red: false, green: false }

const print = (name: string, set: string, number: string, color: Partial<typeof NO_COLOR>, over: Partial<PermanentView>): Print => ({
  name, displayName: name, expansionSetCode: set, cardNumber: number, rarity: 'COMMON',
  color: { ...NO_COLOR, ...color }, frameColor: { ...NO_COLOR, ...color }, ...over,
})

const HARE = print('Hare Apparent', 'FDN', '15', { white: true }, {
  cardTypes: ['CREATURE'], subTypes: ['RABBIT', 'NOBLE'], manaCostLeftStr: ['{1}', '{W}'], manaValue: 2,
  power: '2', toughness: '2', originalPower: '2', originalToughness: '2',
  rules: ['When this creature enters, create a number of 1/1 white Rabbit creature tokens equal to the number of other creatures you control named Hare Apparent.'],
})
const RABBIT = print('Rabbit Token', 'FDN', '', { white: true }, { cardTypes: ['CREATURE'], subTypes: ['RABBIT'], power: '1', toughness: '1' })
const CLONE = print('Clone', 'M10', '45', { blue: true }, { cardTypes: ['CREATURE'], subTypes: ['SHAPESHIFTER'], manaCostLeftStr: ['{3}', '{U}'], manaValue: 4, power: '0', toughness: '0', rules: ['You may have {this} enter as a copy of any creature on the battlefield.'] })
const PLAINS = print('Plains', 'FDN', '272', {}, { cardTypes: ['LAND'], subTypes: ['PLAINS'], superTypes: ['BASIC'], rules: ['{T}: Add {W}.'] })
const CURIO = print('Cloudstone Curio', 'RAV', '257', {}, {
  cardTypes: ['ARTIFACT'], manaCostLeftStr: ['{3}'], manaValue: 3,
  rules: ["Whenever a nonartifact permanent you control enters, you may return another permanent you control that shares a permanent type with it to its owner's hand."],
})
const SAHEELI = print('Saheeli, the Gifted', 'C18', '44', { blue: true, red: true }, { cardTypes: ['PLANESWALKER'], superTypes: ['LEGENDARY'], manaCostLeftStr: ['{2}', '{U}', '{R}'], manaValue: 4, loyalty: '4', rules: ['+1: Create a 1/1 colorless Servo artifact creature token.'] })

/** What `PermanentView` says of each: a token made from a card is a copy for the engine (`TokenImpl.setCopySourceCard`). */
const REAL = { isToken: false, copy: false, mageObjectType: 'PERMANENT' }
const TOKEN = { isToken: true, copy: false, mageObjectType: 'TOKEN' }
const TOKEN_COPY = { isToken: true, copy: true, mageObjectType: 'TOKEN' }
/** A real card that is a copy is no `PermanentToken`, whatever it copies. */
const CLONED = { isToken: false, copy: true, mageObjectType: 'PERMANENT', original: CLONE as unknown as Record<string, unknown> }

/** BRD-64: real cards beside token copies of them, a plain token and a Clone, on both sides of the table. */
export function tokenCopiesGameView(): GameView {
  const base = commanderShowcaseGameView()
  const [me, rival] = base.players!
  const seat = (p: PlayerView, controlled: boolean) => (id: string, card: Print, kind: Partial<PermanentView>, over: Partial<PermanentView> = {}): PermanentView =>
    makePermanent({
      ...card, counters: [], attachments: [], id, parentId: id, controlled, controllerId: p.playerId, controllerName: p.name, ...kind, ...over,
    } as Print)
  const mine = seat(me, true)
  const theirs = seat(rival, false)
  const byId = <T extends { id?: string }>(cards: T[]): Record<string, T> => Object.fromEntries(cards.map((c) => [c.id!, c]))

  return {
    ...base,
    canPlayObjects: { objects: {} },
    myHand: byId(Object.values(base.myHand ?? {}).slice(0, 3) as CardView[]),
    players: [
      {
        ...me,
        handCount: 3,
        battlefield: byId([
          mine('hare-real', HARE, REAL),
          mine('hare-copy', HARE, TOKEN_COPY),
          mine('hare-real-tapped', HARE, REAL, { tapped: true }),
          mine('hare-copy-tapped', HARE, TOKEN_COPY, { tapped: true }),
          mine('hare-clone', HARE, CLONED),
          mine('hare-copy-counters', HARE, TOKEN_COPY, { counters: [{ name: 'P1P1', count: 2 }], power: '4', toughness: '4', damage: 1 }),
          mine('rabbit', RABBIT, TOKEN),
          ...[1, 2, 3].map((n) => mine(`hare-pile-${n}`, HARE, TOKEN_COPY, { summoningSickness: true })),
          mine('saheeli-copy', SAHEELI, TOKEN_COPY),
          mine('curio', CURIO, REAL),
          ...[1, 2, 3].map((n) => mine(`plains-real-${n}`, PLAINS, REAL)),
          ...[1, 2, 3].map((n) => mine(`plains-copy-${n}`, PLAINS, TOKEN_COPY)),
        ]),
      },
      {
        ...rival,
        battlefield: byId([
          theirs('rival-hare-real', HARE, REAL),
          theirs('rival-hare-copy', HARE, TOKEN_COPY),
          theirs('rival-hare-copy-tapped', HARE, TOKEN_COPY, { tapped: true }),
          theirs('rival-clone-of-token', RABBIT, CLONED),
          ...[1, 2, 3].map((n) => theirs(`rival-plains-${n}`, PLAINS, REAL)),
        ]),
      },
    ],
  }
}

/** What Cloudstone Curio lets its player return once a Hare Apparent enters: every other creature they control. */
export const CURIO_TARGETS = ['hare-real', 'hare-copy', 'hare-real-tapped', 'hare-copy-tapped', 'hare-copy-counters', 'rabbit', 'hare-pile-1', 'hare-pile-2', 'hare-pile-3']

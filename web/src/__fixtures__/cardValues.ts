import type { CardView, GameView, PermanentView } from '../net/types'
import { commanderShowcaseGameView } from './commanderShowcase'
import { makeCard, makePermanent } from './gameViews'

export const CARD_VALUES_GAME_ID = 'game-card-values'

type Print = Partial<CardView> & { name: string }

const NO_COLOR = { white: false, blue: false, black: false, red: false, green: false }
const HINTS = '<br/><hintstart/>'
const P1P1 = (count: number) => [{ name: 'P1P1', count }]

function print(name: string, set: string, number: string, cost: string, pt: string, color: keyof typeof NO_COLOR, rules: string[], hints: string[], over: Partial<CardView> = {}): Print {
  const [power, toughness] = pt ? pt.split('/') : []
  const colors = { ...NO_COLOR, [color]: true }
  const symbols = cost.match(/\{[^}]+\}/g) ?? []
  return {
    name, displayName: name, expansionSetCode: set, cardNumber: number, rarity: 'RARE', cardTypes: ['CREATURE'],
    manaCostLeftStr: symbols, manaValue: symbols.reduce((n, s) => n + (Number(s.slice(1, -1)) || 1), 0),
    color: colors, frameColor: colors, power, toughness, originalPower: power, originalToughness: toughness,
    rules: [...rules, HINTS, ...hints], ...over,
  } as Print
}

const stomper = (lands: number, held = false) =>
  print('Topiary Stomper', 'SNC', '160', '{1}{G}{G}', '4/4', 'green', ['Vigilance', "{this} can't attack or block unless you control seven or more lands."], [
    `Lands you control: ${lands}`,
    ...(held ? ["ICON_RESTRICTCan't attack (Topiary Stomper [5b2])"] : []),
  ], { subTypes: ['PLANT', 'DINOSAUR'], ...(held ? { cardIcons: [{ cardIconType: 'OTHER_HAS_RESTRICTIONS', text: '', hint: "Can't attack (Topiary Stomper [5b2])" }] } : null) } as Partial<CardView>)

const fanatic = (devotion: number) =>
  print('Fanatic of Mogis', 'THS', '121', '{3}{R}', '4/2', 'red', ['When {this} enters, it deals damage to each opponent equal to your devotion to red.'], [`Devotion to red: ${devotion}`], { subTypes: ['MINOTAUR', 'SHAMAN'] })

const crusader = (creatures: number) =>
  print('Crusader of Odric', 'M13', '10', '{2}{W}', `${creatures}/${creatures}`, 'white', ["{this}'s power and toughness are each equal to the number of creatures you control."], [`Creatures you control: ${creatures}`], { subTypes: ['HUMAN', 'SOLDIER'], originalPower: '0', originalToughness: '0' } as Partial<CardView>)

/**
 * BRD-82: cards with a number the engine counts for them, next to everything else that lives on a
 * card: counters, a restriction, one to four keywords, a wide power and toughness, a loyalty, no
 * corner number at all, a mark of a second face, tapped, on both sides of the table and in hand.
 */
export function cardValuesGameView(): GameView {
  const base = commanderShowcaseGameView()
  const [me, rival] = base.players!
  const seat = (p: typeof me, mine: boolean) => {
    let n = 0
    return (card: Print, over: Partial<PermanentView> = {}) => {
      const id = `5b2-value-${mine ? 'my' : 'rival'}-${++n}`
      return makePermanent({
        ...card, id, parentId: id, counters: [], attachments: [], controlled: mine, controllerId: p.playerId,
        controllerName: p.name, mageObjectType: 'PERMANENT', ...over,
      } as Partial<PermanentView> & { name: string })
    }
  }
  const mine = seat(me, true)
  const theirs = seat(rival, false)
  const keywords = (card: Print, ...more: string[]): Print => ({ ...card, rules: [...more, ...(card.rules ?? [])] })
  const lands = (p: typeof me, count: number) => Object.values(p.battlefield ?? {}).filter((c) => c.cardTypes?.includes('LAND')).slice(0, count)

  const myBoard = [
    ...lands(me, 5),
    mine(stomper(5, true)),
    mine(keywords(stomper(5, true), 'Flying', 'Trample', 'Haste'), { counters: P1P1(3), power: '7', toughness: '7' }),
    mine(fanatic(7)),
    mine(fanatic(7), { tapped: true }),
    mine(keywords(crusader(12), 'Flying', 'First strike'), { counters: P1P1(2), power: '14', toughness: '14' }),
    mine({ ...fanatic(0), transformable: true, secondCardFace: makeCard({ name: 'Back face', rules: ['When this creature enters, transform it.'] }) } as Print),
    mine(keywords(stomper(5, true), 'Flying', 'Trample', 'Haste'), { counters: P1P1(3), power: '7', toughness: '7', tapped: true }),
    mine(print('Sanguine Bond', 'C17', '124', '{3}{B}{B}', '', 'black', ['Whenever you gain life, target opponent loses that much life.'], ['Life gained this turn: 3', 'Swamps you control: 1'], { cardTypes: ['ENCHANTMENT'] })),
    mine(print('Saheeli, the Gifted', 'C18', '44', '{2}{U}{R}', '', 'blue', ['+1: Create a 1/1 colorless Servo artifact creature token.'], ['Artifacts you control: 2'], { cardTypes: ['PLANESWALKER'], loyalty: '4' })),
  ]
  const theirBoard = [...lands(rival, 4), theirs(stomper(4, true)), theirs(fanatic(3)), theirs(crusader(3), { tapped: true })]
  const hand = [fanatic(7), stomper(5), fanatic(0)].map((card, i) => makeCard({ ...card, id: `5b2-value-hand-${i}`, parentId: `5b2-value-hand-${i}` }))
  const byId = <T extends { id?: string }>(cards: T[]): Record<string, T> => Object.fromEntries(cards.map((c) => [c.id!, c]))

  return {
    ...base,
    canPlayObjects: { objects: {} },
    myHand: byId([...hand, ...Object.values(base.myHand ?? {}).slice(0, 2)]),
    players: [
      { ...me, battlefield: byId(myBoard), handCount: hand.length + 2 },
      { ...rival, battlefield: byId(theirBoard) },
    ],
  }
}

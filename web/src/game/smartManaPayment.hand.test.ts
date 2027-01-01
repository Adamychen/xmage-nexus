import { describe, expect, it } from 'vitest'
import { nextSmartManaAction, smartPaymentPreview } from './smartManaPayment'
import { commanderInfoRule, makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { CardView, GameView, PermanentView } from '../net/types'
import type { PoolKey } from './manaPayment'

const EMPTY_POOL: Record<PoolKey, number> = { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 }

const land = (name: string, ...rules: string[]) => makePermanent({ name, cardTypes: ['LAND'], rules })
const plains = () => land('Plains', '{T}: Add {W}.')
const island = () => land('Island', '{T}: Add {U}.')
const swamp = () => land('Swamp', '{T}: Add {B}.')
const mountain = () => land('Mountain', '{T}: Add {R}.')
const forest = () => land('Forest', '{T}: Add {G}.')
const ring = () => makePermanent({ name: 'Sol Ring', cardTypes: ['ARTIFACT'], rules: ['{T}: Add {C}{C}.'] })
const caves = () =>
  land('Battlefield Forge', '{T}: Add {C}.', '{T}: Add {R} or {W}. Battlefield Forge deals 1 damage to you.')

const symbols = (cost: string) => cost.match(/\{[^}]+\}/g) ?? []
const spell = (name: string, cost: string, extra: Partial<CardView> = {}): CardView =>
  makeCard({ name, cardTypes: ['CREATURE'], manaCostLeftStr: symbols(cost), ...extra })
const instant = (name: string, cost: string) => spell(name, cost, { cardTypes: ['INSTANT'] })

const rabbit = () => spell('Hare Apparent', '{1}{W}', { subTypes: ['RABBIT', 'NOBLE'] as never })
const horn = (type = 'Rabbit') =>
  makePermanent({
    name: "Herald's Horn",
    cardTypes: ['ARTIFACT'],
    rules: [
      'As {this} enters, choose a creature type.',
      'Creature spells you cast of the chosen type cost {1} less to cast.',
      `<font color = 'blue'>Chosen type: ${type}</font>`,
    ],
  })

interface Table {
  board: Record<string, PermanentView>
  hand?: CardView[]
  commandList?: CardView[]
  /** Whose turn it is; the payer's own main phase unless said otherwise. */
  turn?: 'mine' | 'theirs'
  phase?: string
  opponent?: Record<string, PermanentView>
}

function gameOf(t: Table, board: Record<string, PermanentView>): GameView {
  const mine = t.turn !== 'theirs'
  return makeGameView({
    players: [
      makePlayer({ playerId: 'p1', name: 'Me', controlled: true, isActive: mine, battlefield: board, commandList: t.commandList ?? [] }),
      makePlayer({ playerId: 'p2', name: 'Opp', isActive: !mine, battlefield: t.opponent ?? {} }),
    ],
    myHand: Object.fromEntries((t.hand ?? []).map((card, i) => [`h${i}`, card])),
    phase: t.phase ?? 'PRECOMBAT_MAIN',
    activePlayerId: mine ? 'p1' : 'p2',
  })
}

/** Pays a whole cost the way the engine asks for it, one prompt per tap, and names what stays open.
 *  Each source pays the first pip it can and generic otherwise, as `ManaCostsImpl.assignPayment`. */
function openAfter(t: Table, cost: string, sourceId?: string): string[] {
  const board = { ...t.board }
  let left = symbols(cost).flatMap((s) => (/^\{\d+\}$/.test(s) ? Array<string>(Number(s.slice(1, -1))).fill('1') : [s.slice(1, -1)]))
  while (left.length > 0) {
    const pips = left.filter((s) => s !== '1').map((s) => `{${s}}`).join('')
    const generic = left.filter((s) => s === '1').length
    const action = nextSmartManaAction(gameOf(t, board), `Pay ${generic > 0 ? `{${generic}}` : ''}${pips}`, EMPTY_POOL, { sourceId })
    if (action?.kind !== 'tapPermanent') throw new Error(`stopped with ${left.join(',')} to pay`)
    const perm = board[action.id]
    if (perm.tapped) throw new Error(`${action.id} tapped twice`)
    board[action.id] = { ...perm, tapped: true }
    const makes = (perm.rules ?? []).join(' ')
    const amount = makes.includes('{C}{C}') ? 2 : 1
    for (let i = 0; i < amount; i++) {
      const pip = left.findIndex((s) => s !== '1' && s.split('/').some((c) => makes.includes(`{${c}}`) || makes.includes('any color')))
      const at = pip >= 0 ? pip : left.indexOf('1')
      if (at >= 0) left = left.filter((_, j) => j !== at)
    }
  }
  return Object.values(board).filter((p) => !p.tapped).map((p) => p.name).sort()
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items]
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]))
}

/** The same lands under every assignment of ids: the engine's are random, so an answer that
 *  depends on them is luck. */
function forEveryOrder(lands: (() => PermanentView)[], check: (board: Record<string, PermanentView>) => void) {
  const ids = lands.map((_, i) => `id${i}`)
  for (const order of permutations(ids)) check(Object.fromEntries(lands.map((make, i) => [order[i], make()])))
}

describe('smart payment and the rest of the hand', () => {
  it('MNA-14: Renewed Solidarity leaves the mana of Hare Apparent open, whatever the ids are', () => {
    const hand = [spell('Hare Apparent', '{1}{W}')]
    forEveryOrder([plains, plains, plains, forest, mountain], (board) => {
      expect(openAfter({ board, hand }, '{2}{W}')).toContain('Plains')
    })
  })

  it('MNA-14: two spells after the same color: keeps the pair that can both be cast', () => {
    // One land of each color casts both; two of the same color leave one of them idle.
    const hand = [spell('Savannah Lions', '{W}'), spell('Raging Goblin', '{R}'), spell('Knight', '{W}{W}{W}')]
    forEveryOrder([plains, plains, mountain, mountain], (board) => {
      expect(openAfter({ board, hand }, '{2}')).toEqual(['Mountain', 'Plains'])
    })
  })

  it('MNA-14: more mana spent comes before more cards', () => {
    const hand = [spell('Trained Armodon', '{1}{G}{G}'), spell('Raging Goblin', '{R}'), spell('Mons', '{R}')]
    forEveryOrder([forest, forest, mountain, mountain, plains], (board) => {
      const open = openAfter({ board, hand }, '{2}')
      expect(open.filter((n) => n === 'Forest')).toHaveLength(2)
    })
  })

  it('MNA-14: between two spells of the same cost, keeps the lands that can cast either', () => {
    const hand = [spell('Bear', '{1}{W}'), spell('Knight', '{W}{W}')]
    forEveryOrder([plains, plains, plains, forest], (board) => {
      expect(openAfter({ board, hand }, '{2}')).toEqual(['Plains', 'Plains'])
    })
  })

  it('MNA-14: a dual land is spent when the hand needs the basic more', () => {
    const watery = () => land('Watery Grave', '{T}: Add {U} or {B}.')
    forEveryOrder([plains, plains, watery, watery], (board) => {
      expect(openAfter({ board, hand: [spell('Knight', '{W}{W}')] }, '{2}')).toEqual(['Plains', 'Plains'])
    })
  })

  it('MNA-14: a dual land is kept when it is what casts the hand', () => {
    const tundra = () => land('Tundra', '{T}: Add {W} or {U}.')
    forEveryOrder([plains, plains, tundra], (board) => {
      expect(openAfter({ board, hand: [spell('Azorius Guildmage', '{W}{U}')] }, '{W}')).toEqual(['Plains', 'Tundra'])
    })
  })

  it('MNA-14: an instant counts on your turn and on theirs, a creature only on yours', () => {
    const hand = [instant('Counterspell', '{U}{U}'), spell('Trained Armodon', '{1}{G}{G}')]
    forEveryOrder([island, island, forest, forest, swamp], (board) => {
      const forests = (open: string[]) => open.filter((n) => n === 'Forest').length
      expect(forests(openAfter({ board, hand }, '{2}'))).toBe(2)
      expect(openAfter({ board, hand, turn: 'theirs' }, '{3}')).toEqual(['Island', 'Island'])
      expect(openAfter({ board, hand, phase: 'END' }, '{3}')).toEqual(['Island', 'Island'])
    })
  })

  it('MNA-14: at the same mana the instant wins once an opponent has mana to act with', () => {
    const hand = [spell('Bear', '{G}{G}'), instant('Counterspell', '{U}{U}')]
    forEveryOrder([island, island, forest, forest], (board) => {
      expect(openAfter({ board, hand, opponent: { o: swamp() } }, '{2}')).toEqual(['Island', 'Island'])
    })
  })

  it('MNA-14: a payment during your combat still counts the creatures of the second main phase', () => {
    forEveryOrder([plains, plains, forest, mountain], (board) => {
      expect(openAfter({ board, hand: [spell('Knight', '{W}{W}')], phase: 'COMBAT' }, '{2}')).toEqual(['Plains', 'Plains'])
    })
  })

  it('MNA-14: the commander in the command zone counts, at its price with the tax', () => {
    const commander = (plays: number) => [
      makeCard({ name: 'Isamaru', id: 'cmd1', mageObjectType: 'COMMANDER', cardTypes: ['CREATURE'], manaCostLeftStr: ['{W}'], rules: [commanderInfoRule(plays)] }),
    ]
    const hand = [spell('Bear', '{1}{G}')]
    // Cast once before it costs {2}{W}, all three lands left open; twice, {4}{W} no longer fits.
    forEveryOrder([plains, forest, forest, forest, mountain], (board) => {
      expect(openAfter({ board, hand, commandList: commander(1) }, '{2}')).toContain('Plains')
      expect(openAfter({ board: { ...board }, commandList: commander(1), hand: [] }, '{2}')).toContain('Plains')
      expect(openAfter({ board, hand: [spell('Beast', '{G}{G}{G}')], commandList: commander(2) }, '{2}')).toEqual(['Forest', 'Forest', 'Forest'])
    })
  })

  it('MNA-9: a pain land is still not spent on generic to please the hand', () => {
    forEveryOrder([plains, plains, caves], (board) => {
      expect(openAfter({ board, hand: [spell('Knight', '{W}{W}')] }, '{1}')).toEqual(['Battlefield Forge', 'Plains'])
      expect(openAfter({ board, hand: [spell('Lions', '{W}'), spell('Goblin', '{R}')] }, '{2}')).toEqual(['Battlefield Forge'])
    })
  })

  it('MNA-14: the hand never makes a payable cost unpayable, and an unpayable hand changes nothing', () => {
    const hand = [spell('Angel', '{3}{W}{W}'), instant('Cancel', '{1}{U}{U}')]
    forEveryOrder([plains, island, island], (board) => {
      expect(openAfter({ board, hand }, '{1}{W}{U}')).toEqual([])
      // Nothing in hand fits in one land, so what stays open is the scarcer color.
      expect(openAfter({ board, hand: [spell('Angel', '{3}{W}{W}')] }, '{2}')).toHaveLength(1)
    })
    forEveryOrder([plains, plains, plains, mountain], (board) => {
      expect(openAfter({ board, hand: [spell('Angel', '{3}{W}{W}')] }, '{2}')).toEqual(['Mountain', 'Plains'])
    })
  })

  it('MNA-14: the ring is not tapped for one mana when its two can cast something', () => {
    expect(openAfter({ board: { a: ring(), b: forest(), c: forest() }, hand: [spell('Myr', '{2}')] }, '{1}{G}')).toEqual(['Sol Ring'])
    expect(openAfter({ board: { a: ring(), b: forest(), c: forest() } }, '{2}')).toEqual(['Forest', 'Forest'])
  })

  it('MNA-14: Mirrormind Crown leaves the white mana of a Hare Apparent made cheaper by Herald\'s Horn', () => {
    const hand = [
      spell('Enduring Innocence', '{1}{W}{W}', { subTypes: ['SHEEP', 'GLIMMER'] as never }),
      rabbit(), rabbit(),
      spell('Miyamoto Usagi', '{R}{G}{W}', { subTypes: ['RABBIT', 'SAMURAI'] as never }),
    ]
    const highlands = () => land('Rugged Highlands', '{this} enters tapped.', '{T}: Add {R} or {G}.')
    const passage = () => land("Rogue's Passage", '{T}: Add {C}.', '{4}, {T}: Target creature can\'t be blocked this turn.')
    forEveryOrder([plains, plains, highlands, passage, mountain], (lands) => {
      expect(openAfter({ board: { ...lands, horn: horn() }, hand }, '{4}')).toEqual(["Herald's Horn", 'Plains'])
    })
  })

  it('MNA-14: a Herald\'s Horn only counts for its type and for its controller', () => {
    const board = { a: plains(), b: forest(), c: forest() }
    const rabbits = { board, hand: [rabbit(), spell('Elvish Mystic', '{G}', { subTypes: ['ELF'] as never })] }
    expect(openAfter({ ...rabbits, opponent: { horn: horn() } }, '{2}')).toEqual(['Forest'])
    expect(openAfter({ ...rabbits, board: { ...board, horn: horn('Goblin') } }, '{2}').filter((n) => n !== "Herald's Horn")).toEqual(['Forest'])
  })

  it('MNA-14: a card paying for its own ability is not a card to save mana for', () => {
    const cycler = spell('Akroma, Angel of Mercy', '{W}{W}', { id: 'abc1' })
    const board = { a: plains(), b: plains(), c: forest(), d: forest() }
    const hand = [cycler, spell('Bear', '{G}{G}')]
    expect(openAfter({ board, hand }, '{2}', cycler.id)).toEqual(['Forest', 'Forest'])
  })

  it('MNA-14: the instant half of a split card is still castable on their turn', () => {
    const fire = spell('Life // Shock', '{G}{G}', {
      cardTypes: ['SORCERY', 'INSTANT'], leftSplitTypeLine: 'Sorcery', manaCostRightStr: ['{R}', '{R}'], rightSplitTypeLine: 'Instant',
    })
    forEveryOrder([mountain, mountain, forest, forest], (board) => {
      expect(openAfter({ board, hand: [fire], turn: 'theirs' }, '{2}')).toEqual(['Mountain', 'Mountain'])
    })
  })

  it('MNA-14: matches the best of every possible payment on random boards', () => {
    let seed = 7
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor((seed / 2147483648) * n)
    }
    const kinds: [string, () => PermanentView][] = [
      ['W', plains], ['U', island], ['R', mountain], ['G', forest],
      ['WU', () => land('Tundra', '{T}: Add {W} or {U}.')], ['RG', () => land('Taiga', '{T}: Add {R} or {G}.')],
    ]
    const colorsOf = (perm: PermanentView) => kinds.find(([, make]) => make().name === perm.name)![0]
    /** Brute force on purpose: it shares nothing with the solver it checks. */
    const payable = (pips: string[], lands: string[]): boolean =>
      pips.length === 0 || lands.some((l, i) => l.includes(pips[0]) && payable(pips.slice(1), lands.filter((_, j) => j !== i)))
    const subsets = <T,>(items: T[]) => Array.from({ length: 1 << items.length }, (_, bits) => items.filter((_, i) => bits & (1 << i)))
    interface Cost { generic: number; pips: string[] }
    const fits = (costs: Cost[], lands: string[]) =>
      costs.reduce((n, c) => n + c.generic + c.pips.length, 0) <= lands.length && payable(costs.flatMap((c) => c.pips), lands)
    const mostMana = (hand: Cost[], lands: string[]) =>
      Math.max(...subsets(hand).filter((s) => fits(s, lands)).map((s) => s.reduce((n, c) => n + c.generic + c.pips.length, 0)))
    const text = (c: Cost) => `${c.generic > 0 ? `{${c.generic}}` : ''}${c.pips.map((p) => `{${p}}`).join('')}`

    let checked = 0
    for (let round = 0; round < 250; round++) {
      const board = Object.fromEntries(Array.from({ length: 4 + random(4) }, (_, i) => [`${random(1000)}-${i}`, kinds[random(kinds.length)][1]()]))
      const lands = Object.values(board).map(colorsOf)
      // One color in the cost: with two, a dual pays whichever the engine picks.
      const color = 'WURG'[random(4)]
      const cost: Cost = { generic: random(4), pips: Array<string>(random(3)).fill(color) }
      const hand = Array.from({ length: 1 + random(4) }, () => ({ generic: random(3), pips: Array.from({ length: 1 + random(2) }, () => 'WURG'[random(4)]) }))
      if (cost.generic + cost.pips.length === 0 || !fits([cost], lands)) continue
      const size = cost.generic + cost.pips.length
      const ideal = Math.max(
        ...subsets(lands.map((_, i) => i))
          .filter((paid) => paid.length === size && payable(cost.pips, paid.map((i) => lands[i])))
          .map((paid) => mostMana(hand, lands.filter((_, i) => !paid.includes(i)))),
      )
      const open = openAfter({ board, hand: hand.map((c, i) => spell(`Card ${i}`, text(c))) }, text(cost))
      const openColors = open.map((name) => colorsOf({ name } as PermanentView))
      expect(mostMana(hand, openColors), `${lands} pays ${text(cost)} with ${hand.map(text)}`).toBe(ideal)
      checked++
    }
    expect(checked).toBeGreaterThan(100)
  })

  it('MNA-14: a full Commander board and hand is planned within a frame', () => {
    const pick = [plains, island, swamp, mountain, forest, () => land('Tundra', '{T}: Add {W} or {U}.'), () => land('Command Beacon', '{T}: Add one mana of any color.'), ring, caves]
    const board = Object.fromEntries(Array.from({ length: 36 }, (_, i) => [`s${i}`, pick[i % pick.length]()]))
    const costs = ['{1}{W}', '{2}{U}', '{U}{U}', '{3}{B}{B}', '{1}{R}', '{G}{G}', '{4}{W}{U}', '{X}{R}', '{2}{G}{W}', '{5}', '{1}{B}', '{W/U}{W/U}']
    const game = gameOf({ board, hand: costs.map((c, i) => spell(`Card ${i}`, c)) }, board)
    nextSmartManaAction(game, 'Pay {5}{W}{U}', EMPTY_POOL)
    const times = Array.from({ length: 15 }, () => {
      const start = performance.now()
      nextSmartManaAction(game, 'Pay {5}{W}{U}', EMPTY_POOL)
      return performance.now() - start
    }).sort((a, b) => a - b)
    if (process.env.MANA_TIMING) console.log('MANA', times.map((n) => n.toFixed(1)).join(' '))
    // Generous for a loaded CI machine; it catches a search that grew exponential, not a slow one.
    expect(times[7]).toBeLessThan(150)
  })
})

describe('what a card of the hand would tap', () => {
  const castable = (id: string) => ({ objects: { [id]: { basicCastAbilities: [{ id: 'a', value: 'Cast it' }] } } })
  const treasure = () =>
    makePermanent({ name: 'Treasure', cardTypes: ['ARTIFACT'], rules: ['{T}, Sacrifice this artifact: Add one mana of any color.'] })
  /** The names lit for the first card of the hand. */
  const lit = (t: Table, id = 'h0') =>
    smartPaymentPreview({ ...gameOf(t, t.board), canPlayObjects: castable(id) }, id).map((p) => t.board[p].name).sort()

  it('MNA-15: lights the very sources the payment then taps', () => {
    const [solidarity, hare] = [spell('Renewed Solidarity', '{2}{W}'), spell('Hare Apparent', '{1}{W}')]
    forEveryOrder([plains, plains, plains, forest, mountain], (board) => {
      const preview = lit({ board, hand: [solidarity, hare] })
      expect([...preview, ...openAfter({ board, hand: [hare] }, '{2}{W}')].sort()).toEqual(['Forest', 'Mountain', 'Plains', 'Plains', 'Plains'])
    })
    const mixed = { a: ring(), b: forest(), c: forest(), d: plains(), e: caves(), f: land('Tundra', '{T}: Add {W} or {U}.') }
    const all = Object.values(mixed).map((p) => p.name).sort()
    for (const cost of ['{3}', '{1}{G}', '{W}{U}', '{2}{G}{W}', '{3}{G}{G}{W}', '{1}{R}']) {
      expect([...lit({ board: mixed, hand: [spell('It', cost), hare] }), ...openAfter({ board: mixed, hand: [hare] }, cost)].sort(), cost).toEqual(all)
    }
  })

  it('MNA-15: the commander is priced with its tax, and does not save mana for itself', () => {
    const commandList = [
      makeCard({ name: 'Isamaru', id: 'cmd1', mageObjectType: 'COMMANDER', cardTypes: ['CREATURE'], manaCostLeftStr: ['{W}'], rules: [commanderInfoRule(1)] }),
    ]
    expect(lit({ board: { a: plains(), b: plains(), c: forest(), d: mountain() }, commandList }, 'cmd1')).toHaveLength(3)
  })

  it('MNA-15: lights the mana of the changed cost', () => {
    const lands = { a: plains(), b: plains(), c: plains(), d: plains() }
    expect(lit({ board: { ...lands, horn: horn() }, hand: [rabbit()] })).toEqual(['Plains'])
    const thalia = makePermanent({ name: 'Thalia', cardTypes: ['CREATURE'], rules: ['Noncreature spells cost {1} more to cast.'] })
    expect(lit({ board: lands, hand: [instant('Swords', '{W}')], opponent: { t: thalia } })).toEqual(['Plains', 'Plains'])
  })

  it('MNA-15: floating mana pays first and nothing is lit for it', () => {
    const board = { a: plains(), b: plains() }
    const game = { ...gameOf({ board, hand: [spell('Bear', '{1}{W}')] }, board), canPlayObjects: castable('h0') }
    game.players![0].manaPool = { white: 0, blue: 0, black: 0, red: 1, green: 0, colorless: 0 }
    expect(smartPaymentPreview(game, 'h0')).toHaveLength(1)
  })

  it('MNA-15: a Treasure is not lit, but the lands that go with it are', () => {
    expect(lit({ board: { a: plains(), b: plains(), t: treasure() }, hand: [spell('Knight', '{2}{W}')] })).toEqual(['Plains', 'Plains'])
  })

  it('MNA-15: lights nothing for {X}, for a land, or for a card that cannot be cast now', () => {
    const board = { a: plains(), b: plains() }
    expect(lit({ board, hand: [spell('Fireball', '{X}{W}')] })).toEqual([])
    expect(lit({ board, hand: [makeCard({ name: 'Plains', cardTypes: ['LAND'], manaCostLeftStr: [] })] })).toEqual([])
    const game = gameOf({ board, hand: [spell('Cycler', '{W}')] }, board)
    expect(smartPaymentPreview(game, 'h0')).toEqual([])
    expect(smartPaymentPreview({ ...game, canPlayObjects: { objects: { h0: { other: [{ id: 'c', value: 'Cycling {2}' }] } } } }, 'h0')).toEqual([])
    expect(smartPaymentPreview({ ...game, canPlayObjects: { objects: { h0: { other: [{ id: 'c', value: 'Cast Cycler' }] } } } }, 'h0')).toHaveLength(1)
  })
})

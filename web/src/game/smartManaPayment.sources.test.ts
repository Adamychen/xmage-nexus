import { beforeEach, describe, expect, it } from 'vitest'
import { smartPaymentPreview } from './smartManaPayment'
import { endSmartPayment, nextPaymentStep, payByHand } from './smartManaRun'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { CardView, GameView, PermanentView } from '../net/types'
import { parseFeedback, type FeedbackPrompt } from './feedback'
import type { PoolKey } from './manaPayment'

type Letter = 'W' | 'U' | 'B' | 'R' | 'G' | 'C'
const KEY: Record<Letter, PoolKey> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless' }
/** `ManaCostImpl.assignGeneric` takes mana in this order. */
const ORDER = 'CBUWGR'
const COLORS: Letter[] = ['W', 'U', 'B', 'R', 'G']

const land = (name: string, ...rules: string[]) => makePermanent({ name, cardTypes: ['LAND'], rules })
const rock = (name: string, ...rules: string[]) => makePermanent({ name, cardTypes: ['ARTIFACT'], rules })
const creature = (name: string, ...rules: string[]) => makePermanent({ name, cardTypes: ['CREATURE'], rules })
const forest = () => land('Forest', '{T}: Add {G}.')
const island = () => land('Island', '{T}: Add {U}.')
const plains = () => land('Plains', '{T}: Add {W}.')
const mountain = () => land('Mountain', '{T}: Add {R}.')
const snowForest = () => makePermanent({ name: 'Snow-Covered Forest', cardTypes: ['LAND'], superTypes: ['BASIC', 'SNOW'], rules: ['{T}: Add {G}.'] })
const tower = () => land('Command Tower', '{T}: Add one mana of any color.')
const ring = () => rock('Sol Ring', '{T}: Add {C}{C}.')
const signet = () => rock('Dimir Signet', '{1}, {T}: Add {U}{B}.')
const lotus = () => rock('Gilded Lotus', '{T}: Add three mana of any one color.')
const vault = () => rock('Mana Vault', "Mana Vault doesn't untap during your untap step.", '{T}: Add {C}{C}{C}.')
const treasure = () => rock('Treasure', '{T}, Sacrifice this artifact: Add one mana of any color.')
const elves = () => creature('Llanowar Elves', '{T}: Add {G}.')

const symbols = (cost: string) => cost.match(/\{[^}]+\}/g) ?? []
const spell = (name: string, cost: string, extra: Partial<CardView> = {}): CardView =>
  makeCard({ name, cardTypes: ['CREATURE'], manaCostLeftStr: symbols(cost), ...extra })

interface Table {
  board: Record<string, PermanentView>
  hand?: CardView[]
  /** The spell on the stack. */
  paying?: CardView
  graveyard?: CardView[]
  canPlayObjects?: GameView['canPlayObjects']
  /** What an aura adds to every tap of this permanent. */
  extra?: Record<string, Letter>
}

const id = (n: number) => `${n.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`

/** A mana prompt as the engine writes it, read by the same parser as in a game. */
const promptOf = (cost: string, name: string, objectId: string, game: GameView): FeedbackPrompt =>
  parseFeedback('GAME_PLAY_MANA', 'g', {
    message: `Pay ${cost}<div style='font-size:11pt'><font color='#B0C4DE' object_id='${objectId}'>${name}</font> [${objectId.slice(0, 3)}]</div>`,
    gameView: game,
  })!
const boardOf = (...perms: PermanentView[]) => Object.fromEntries(perms.map((p, i) => [id(i + 1), p]))

interface Payment {
  /** Names of what smart payment tapped, in order. */
  tapped: string[]
  /** What it left to the player. */
  left: string[]
  floating: Letter[]
}

/** Pays a cost as the engine does: it taps the source, asks for a Signet's {1} on its own, and
 *  spends on the cost what the tap added, pips first and then {2/W}, {S} and generic. */
function payWith(t: Table, cost: string): Payment {
  const board = { ...t.board }
  const result: Payment = { tapped: [], left: [], floating: [] }
  const pool: { letter: Letter; snow: boolean }[] = []

  const viewOf = () =>
    makeGameView({
      players: [
        makePlayer({
          playerId: 'p1', name: 'Me', controlled: true, isActive: true, battlefield: board,
          graveyard: Object.fromEntries((t.graveyard ?? []).map((c, i) => [`g${i}`, c])),
        }),
      ],
      myHand: Object.fromEntries((t.hand ?? []).map((c, i) => [`h${i}`, c])),
      stack: { s: t.paying ?? makeCard({ name: 'Spell', cardTypes: ['SORCERY'], mageObjectType: 'SPELL' }) },
      canPlayObjects: t.canPlayObjects,
    })

  /** One symbol per mana; a {2/W} that has taken one generic mana is a `1` that still reads {2/W}. */
  interface Owed { text: string; half?: boolean }
  const expand = (text: string): Owed[] =>
    symbols(text).flatMap((s) => (/^\{\d+\}$/.test(s) ? Array.from({ length: Number(s.slice(1, -1)) }, () => ({ text: '1' })) : [{ text: s.slice(1, -1) }]))
  const spend = (owed: Owed[], mana: { letter: Letter; snow: boolean }): boolean => {
    const drop = (i: number) => i >= 0 && owed.splice(i, 1).length > 0
    if (drop(owed.findIndex((o) => !/^\d|^S$/.test(o.text) && o.text.split('/').includes(mana.letter)))) return true
    if (drop(owed.findIndex((o) => o.text === `2/${mana.letter}`))) return true
    const mono = owed.findIndex((o) => o.text.startsWith('2/'))
    if (mono >= 0) {
      if (owed[mono].half) return drop(mono)
      owed[mono].half = true
      return true
    }
    if (mana.snow && drop(owed.findIndex((o) => o.text === 'S'))) return true
    return drop(owed.findIndex((o) => o.text === '1'))
  }
  const textOf = (owed: Owed[]) => {
    const generic = owed.filter((o) => o.text === '1').length
    return `${generic > 0 ? `{${generic}}` : ''}${owed.filter((o) => o.text !== '1').map((o) => `{${o.text}}`).join('')}`
  }

  const pay = (owed: Owed[], name: string, objectId: string): boolean => {
    while (owed.length > 0) {
      const inPool = Object.fromEntries(Object.entries(KEY).map(([l, key]) => [key, pool.filter((m) => m.letter === l).length])) as Record<PoolKey, number>
      const game = viewOf()
      const action = nextPaymentStep(promptOf(textOf(owed), name, objectId, game), game, inPool)
      if (!action) return false
      if (action.kind === 'payPool') {
        const at = pool.findIndex((m) => KEY[m.letter] === action.color)
        const [mana] = pool.splice(at, 1)
        if (!spend(owed, mana)) throw new Error('floating mana that pays nothing')
        continue
      }
      const perm = board[action.id]
      if (!perm || perm.tapped) throw new Error(`${perm?.name} cannot be tapped`)
      board[action.id] = { ...perm, tapped: true }
      result.tapped.push(perm.name)
      const price = /^\{(\d+)\}, \{T\}/.exec(perm.rules?.at(-1) ?? '')
      if (price && !pay(expand(`{${price[1]}}`), perm.name, action.id)) return false
      const makes = (perm.rules ?? []).filter((r) => /\{T\}: Add/.test(r)).map((r) => r.slice(r.indexOf('Add')).split('.')[0])
      const wanted = COLORS.find((c) => owed.some((o) => o.text.split('/').includes(c)))
      const snow = (perm.superTypes ?? []).includes('SNOW')
      const run = symbols(makes[0]).map((s) => s.slice(1, -1) as Letter)
      const one = makes.map((m) => symbols(m)[0]?.slice(1, -1) as Letter).find((l) => owed.some((o) => o.text.split('/').includes(l)))
      const added: Letter[] = /any/.test(makes[0])
        ? Array<Letter>(/three/.test(makes[0]) ? 3 : 1).fill(wanted ?? 'W')
        : makes.length > 1 ? [one ?? run[0]] : / or /.test(makes[0]) ? [run.find((l) => owed.some((o) => o.text.includes(l))) ?? run[0]] : run
      if (t.extra?.[action.id]) added.push(t.extra[action.id])
      const inOrder = [...added].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
      const wantsPip = (letter: Letter) => owed.some((o) => o.text.split('/').includes(letter))
      while (inOrder.length > 0) {
        const at = Math.max(0, inOrder.findIndex(wantsPip))
        const [letter] = inOrder.splice(at, 1)
        if (!spend(owed, { letter, snow })) pool.push({ letter, snow })
      }
    }
    return true
  }
  const owed = expand(cost)
  pay(owed, t.paying?.name ?? 'Spell', id(0xfff))
  return { ...result, left: owed.map((o) => o.text), floating: pool.map((m) => m.letter) }
}

beforeEach(() => endSmartPayment())

describe('smart payment with Signets', () => {
  it('MNA-16: two lands and a Signet pay for three', () => {
    const paid = payWith({ board: boardOf(forest(), forest(), signet()) }, '{3}')
    expect(paid.left).toEqual([])
    expect(paid.tapped).toEqual(['Dimir Signet', 'Forest', 'Forest'])
  })

  it('MNA-16: a Signet makes the colors no land makes', () => {
    expect(payWith({ board: boardOf(forest(), signet()) }, '{U}{B}')).toEqual({ tapped: ['Dimir Signet', 'Forest'], left: [], floating: [] })
  })

  it('MNA-16: the {1} of a Signet is not paid with the land the rest of the cost needs', () => {
    for (const board of [boardOf(plains(), forest(), signet()), boardOf(forest(), plains(), signet())]) {
      endSmartPayment()
      expect(payWith({ board }, '{W}{U}{B}').left).toEqual([])
    }
  })

  it('MNA-16: two Signets in the same payment', () => {
    const golgari = rock('Golgari Signet', '{1}, {T}: Add {B}{G}.')
    expect(payWith({ board: boardOf(plains(), plains(), signet(), golgari) }, '{U}{B}{B}{G}').left).toEqual([])
  })

  it('MNA-16: is left alone when the lands are enough and the hand gains nothing', () => {
    expect(payWith({ board: boardOf(forest(), forest(), signet()) }, '{2}').tapped).toEqual(['Forest', 'Forest'])
  })

  it('MNA-16: is used when that leaves a card of the hand castable', () => {
    const hand = [spell('Llanowar Elves', '{G}')]
    expect(payWith({ board: boardOf(forest(), forest(), signet()), hand }, '{2}').tapped).toEqual(['Dimir Signet', 'Forest'])
  })

  it('MNA-16: with a Treasure still to be sacrificed, the Signet goes first and the rest is the player\'s', () => {
    const paid = payWith({ board: boardOf(forest(), signet(), treasure()) }, '{3}')
    expect(paid.tapped).toEqual(['Dimir Signet', 'Forest'])
    expect(paid.left).toEqual(['1'])
  })

  it('MNA-16: does not start a cost that not even the Signet could finish', () => {
    expect(payWith({ board: boardOf(forest(), signet()) }, '{3}').tapped).toEqual([])
  })

  it('MNA-16: whatever can be paid is paid, on random boards', () => {
    let seed = 7
    const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    const kinds = [forest, plains, island, mountain, signet, signet, ring, () => rock('Azorius Signet', '{1}, {T}: Add {W}{U}.')]
    const costs = ['{3}', '{1}{U}{B}', '{W}{U}{B}', '{4}{G}', '{2}{W}', '{U}{U}{B}', '{5}', '{G}{W}{U}']
    let payable = 0
    for (let round = 0; round < 400; round++) {
      const perms = Array.from({ length: 2 + random(4) }, () => kinds[random(kinds.length)]())
      const cost = costs[random(costs.length)]
      endSmartPayment()
      if (!canBePaid(perms, cost)) continue
      const paid = payWith({ board: boardOf(...perms) }, cost)
      payable++
      expect(paid.left, `${cost} with ${perms.map((p) => p.name).join(', ')}, tapped ${paid.tapped.join(', ')}`).toEqual([])
    }
    expect(payable).toBeGreaterThan(80)
  })
})

/** Whether some order of answers pays the cost, with the engine's own rules: a tap goes whole to the
 *  cost being asked for, and only what does not fit there floats. */
function canBePaid(perms: PermanentView[], cost: string): boolean {
  type Cost = { pips: string; generic: number }
  const letters = symbols(cost).map((s) => s.slice(1, -1))
  const start: Cost = {
    pips: letters.filter((s) => !/^\d+$/.test(s)).join(''),
    generic: letters.filter((s) => /^\d+$/.test(s)).reduce((sum, s) => sum + Number(s), 0),
  }
  const seen = new Set<string>()
  const put = (mana: string, { pips, generic }: Cost): [Cost, string] => {
    let rest = ''
    for (const m of mana) {
      if (pips.includes(m)) pips = pips.replace(m, '')
      else rest += m
    }
    const inOrder = [...rest].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
    return [{ pips, generic: Math.max(0, generic - inOrder.length) }, inOrder.slice(generic).join('')]
  }
  const add = (left: PermanentView[], open: [Cost, string][], pool: string, mana: string): boolean => {
    const [[top, then], ...below] = open
    const [paid, floating] = put(mana, top)
    if (paid.pips || paid.generic > 0) return visit(left, [[paid, then], ...below], pool + floating)
    return below.length === 0 || add(left, below, pool + floating, then)
  }
  const visit = (left: PermanentView[], open: [Cost, string][], pool: string): boolean => {
    const key = JSON.stringify([left.map((p) => p.name).sort(), open, [...pool].sort()])
    if (seen.has(key)) return false
    seen.add(key)
    const [top] = open[0]
    for (const m of new Set(pool)) if ((top.generic > 0 || top.pips.includes(m)) && add(left, open, pool.replace(m, ''), m)) return true
    return left.some((p, i) => {
      const others = left.filter((_, j) => j !== i)
      const rule = p.rules?.[0] ?? ''
      const adds = symbols(rule.slice(rule.indexOf('Add'))).map((s) => s.slice(1, -1)).join('')
      return rule.startsWith('{1}') ? visit(others, [[{ pips: '', generic: 1 }, adds], ...open], pool) : add(others, open, pool, adds)
    })
  }
  return visit(perms, [[start, '']], '')
}

describe('what a source adds, and whether it can', () => {
  it('MNA-8: a Gilded Lotus counts for its three mana', () => {
    expect(payWith({ board: boardOf(forest(), lotus()) }, '{3}{G}').left).toEqual([])
  })

  it('MNA-8: the lands of Urza add more once the three are there', () => {
    const urza = (name: string, others: string, much: string) =>
      land(`Urza's ${name}`, `{T}: Add {C}. If you control ${others}, add ${much} instead.`)
    const towerLand = () => urza('Tower', "an Urza's Mine and an Urza's Power-Plant", '{C}{C}{C}')
    const mine = () => urza('Mine', "an Urza's Power-Plant and an Urza's Tower", '{C}{C}')
    const plant = () => urza('Power Plant', "an Urza's Mine and an Urza's Tower", '{C}{C}')
    const all = boardOf(towerLand(), mine(), plant())
    expect(payWith({ board: all, extra: { [id(1)]: 'C' } }, '{7}').tapped.length).toBeGreaterThan(0)
    endSmartPayment()
    expect(payWith({ board: boardOf(towerLand(), mine()) }, '{3}').tapped).toEqual([])
  })

  it('MNA-13: an amount only the board can tell does not freeze the payment', () => {
    const cradle = land("Gaea's Cradle", '{T}: Add {G} for each creature you control.')
    expect(payWith({ board: boardOf(forest(), cradle) }, '{4}').tapped).toEqual(['Forest'])
  })

  const mana = (...values: string[]) => ({ basicManaAbilities: [], other: values.map((value, i) => ({ id: `r${i}`, value })) })
  const temple = () => land('Temple of the False God', '{T}: Add {C}{C}. Activate only if you control five or more lands.')
  const verge = () => land('Floodfarm Verge', '{T}: Add {W}.', '{T}: Add {U}. Activate only if you control a Plains or an Island.')

  it('MNA-8: a land with a condition is used only while the server lists it', () => {
    const board = boardOf(temple(), forest(), forest())
    const listed = (...ids: number[]) => ({
      objects: Object.fromEntries(ids.map((n) => [id(n), mana(n === 1 ? '{T}: Add {C}{C}. Activate only if you control five or more lands.' : '{T}: Add {G}.')])),
    })
    expect(payWith({ board, canPlayObjects: listed(2, 3) }, '{2}').tapped).toEqual(['Forest', 'Forest'])
    endSmartPayment()
    expect(payWith({ board, canPlayObjects: listed(1, 2, 3) }, '{2}').tapped).toEqual(['Temple of the False God'])
  })

  it('MNA-8: a Verge makes its second color only while the server lists it', () => {
    const board = boardOf(verge(), tower())
    const canPlayObjects = { objects: { [id(1)]: mana('{T}: Add {W}.'), [id(2)]: mana('{T}: Add one mana of any color.') } }
    expect(payWith({ board, canPlayObjects }, '{U}').tapped).toEqual(['Command Tower'])
    endSmartPayment()
    expect(payWith({ board, canPlayObjects }, '{W}').tapped).toEqual(['Floodfarm Verge'])
  })

  it('MNA-13: with no list from the server, a land with a condition is left to the player', () => {
    expect(payWith({ board: boardOf(temple(), forest()) }, '{2}')).toMatchObject({ tapped: ['Forest'], left: ['1'] })
  })

  it('MNA-8: a Powerstone pays for an artifact or an ability, not for another spell', () => {
    const powerstone = () => rock('Powerstone', "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.")
    const board = boardOf(powerstone(), forest())
    const bear = spell('Bear', '{1}', { mageObjectType: 'SPELL' })
    expect(payWith({ board, paying: bear }, '{1}').tapped).toEqual(['Forest'])
    endSmartPayment()
    expect(payWith({ board, paying: { ...bear, cardTypes: ['ARTIFACT'] } }, '{1}').tapped).toEqual(['Powerstone'])
    endSmartPayment()
    expect(payWith({ board, paying: { ...bear, abilityType: 'ACTIVATED_NONMANA' } }, '{1}').tapped).toEqual(['Powerstone'])
  })
})

describe('which source to give up', () => {
  it('MNA-14: no mana is wasted while something smaller would do', () => {
    expect(payWith({ board: boardOf(ring(), forest(), forest()) }, '{1}').tapped).toEqual(['Forest'])
    endSmartPayment()
    expect(payWith({ board: boardOf(ring(), forest(), forest()) }, '{3}')).toMatchObject({ tapped: ['Sol Ring', 'Forest'], floating: [] })
    endSmartPayment()
    expect(payWith({ board: boardOf(ring(), lotus(), forest(), forest()) }, '{5}').tapped.sort()).toEqual(['Gilded Lotus', 'Sol Ring'])
  })

  it('MNA-18: a Mana Vault is kept until the cost cannot do without it', () => {
    expect(payWith({ board: boardOf(vault(), forest(), forest()) }, '{2}').tapped).toEqual(['Forest', 'Forest'])
    endSmartPayment()
    expect(payWith({ board: boardOf(vault(), forest(), forest()) }, '{3}{G}')).toMatchObject({ tapped: ['Mana Vault', 'Forest'], left: [], floating: [] })
  })

  it('MNA-9: a color comes from a painless source before a pain land', () => {
    const wastes = land('Adarkar Wastes', '{T}: Add {C}.', '{T}: Add {W}. Adarkar Wastes deals 1 damage to you.')
    expect(payWith({ board: boardOf(wastes, tower()) }, '{W}').tapped).toEqual(['Command Tower'])
  })

  it('MNA-8: lands before creatures, whatever the ids are', () => {
    expect(payWith({ board: boardOf(elves(), forest()) }, '{G}').tapped).toEqual(['Forest'])
    endSmartPayment()
    expect(payWith({ board: boardOf(elves(), tower()) }, '{G}').tapped).toEqual(['Command Tower'])
    endSmartPayment()
    expect(payWith({ board: boardOf(elves(), forest()) }, '{1}{G}').left).toEqual([])
  })
})

describe('costs with other symbols', () => {
  it('MNA-7: {2/W} takes its color, or two of anything, or some of each', () => {
    expect(payWith({ board: boardOf(plains(), plains(), forest()) }, '{2/W}{2/W}').tapped).toEqual(['Plains', 'Plains'])
    endSmartPayment()
    expect(payWith({ board: boardOf(plains(), forest(), forest()) }, '{2/W}{2/W}')).toMatchObject({ left: [], floating: [] })
    endSmartPayment()
    expect(payWith({ board: boardOf(forest(), forest()) }, '{2/W}').left).toEqual([])
    endSmartPayment()
    expect(payWith({ board: boardOf(forest()) }, '{2/W}').tapped).toEqual([])
  })

  it('MNA-7: {S} takes a snow land and nothing else', () => {
    expect(payWith({ board: boardOf(forest(), snowForest()) }, '{1}{S}').left).toEqual([])
    endSmartPayment()
    expect(payWith({ board: boardOf(forest(), forest()) }, '{S}').tapped).toEqual([])
  })

  it('MNA-7: {C/G} and {G/U/P} take either of their halves', () => {
    expect(payWith({ board: boardOf(ring(), forest()) }, '{C/G}{G}').left).toEqual([])
    endSmartPayment()
    expect(payWith({ board: boardOf(island()) }, '{G/U/P}').left).toEqual([])
  })
})

describe('when it steps aside', () => {
  const card = makeCard({ name: 'Opt' })
  const paying = (rule: string) => spell('Cruise', '{2}{U}', { mageObjectType: 'SPELL', rules: [rule] })
  const lands = () => boardOf(island(), island(), island())

  it('MNA-17: a spell with delve, convoke, improvise or assist is the player\'s when there is something to use', () => {
    const delve = paying('Delve <i>(Each card you exile from your graveyard while casting this spell pays for {1}.)</i>')
    expect(payWith({ board: lands(), paying: delve, graveyard: [card] }, '{2}{U}').tapped).toEqual([])
    endSmartPayment()
    expect(payWith({ board: lands(), paying: delve }, '{2}{U}').left).toEqual([])
    endSmartPayment()
    const convoke = paying('Convoke <i>(Your creatures can help cast this spell.)</i>')
    expect(payWith({ board: { ...lands(), '00a-x': creature('Bear') }, paying: convoke }, '{2}{U}').tapped).toEqual([])
    endSmartPayment()
    expect(payWith({ board: { ...lands(), '00a-x': { ...creature('Bear'), tapped: true } }, paying: convoke }, '{2}{U}').left).toEqual([])
    endSmartPayment()
    expect(payWith({ board: { ...lands(), '00a-x': rock('Relic') }, paying: paying('Improvise') }, '{2}{U}').tapped).toEqual([])
    endSmartPayment()
    expect(payWith({ board: lands(), paying: paying('Flying, convoke') }, '{2}{U}').left).toEqual([])
    endSmartPayment()
    expect(payWith({ board: lands(), paying: paying('Assist <i>(Another player can help.)</i>') }, '{2}{U}').tapped).toEqual([])
  })

  it('MNA-17: a card that only mentions the keyword is paid as any other', () => {
    const other = paying('Instant and sorcery spells you cast have convoke.')
    expect(payWith({ board: { ...lands(), '00a-x': creature('Bear') }, paying: other }, '{2}{U}').left).toEqual([])
  })

  it('MNA-7: goes on when a tap paid for more than the land says', () => {
    const growth = makePermanent({
      name: 'Wild Growth', cardTypes: ['ENCHANTMENT'],
      rules: ['Whenever enchanted land is tapped for mana, its controller adds an additional {G}.'],
    })
    const board = boardOf(forest(), forest(), forest(), growth)
    expect(payWith({ board, extra: { [id(1)]: 'G' } }, '{1}{G}{G}').left).toEqual([])
    endSmartPayment()
    expect(payWith({ board, extra: { [id(1)]: 'G' } }, '{2}{G}{G}').left).toEqual([])
  })

  it('MNA-7: once the player steps in, the rest of the payment is theirs', () => {
    const game = makeGameView({ players: [makePlayer({ playerId: 'p1', name: 'Me', controlled: true, battlefield: boardOf(forest(), forest(), forest()) })] })
    const pool = { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 }
    expect(nextPaymentStep(promptOf('{3}', 'Bear', id(0xabc), game), game, pool)).not.toBeNull()
    payByHand()
    expect(nextPaymentStep(promptOf('{1}', 'Bear', id(0xabc), game), game, pool)).toBeNull()
    expect(nextPaymentStep(promptOf('{1}', 'Wolf', id(0xdef), game), game, pool), 'another spell is another payment').not.toBeNull()
  })
})

describe('what a card of the hand would tap', () => {
  const lit = (t: Table) =>
    smartPaymentPreview(
      makeGameView({
        players: [makePlayer({ playerId: 'p1', name: 'Me', controlled: true, isActive: true, battlefield: t.board, graveyard: { g: makeCard({ name: 'Opt' }) } })],
        myHand: { h0: t.hand![0] },
        canPlayObjects: { objects: { h0: { basicCastAbilities: [{ id: 'a', value: 'Cast it' }] } } },
      }),
      'h0',
    ).map((p) => t.board[p].name).sort()

  it('MNA-15: lights what the payment taps, Signets included', () => {
    for (const cost of ['{3}', '{W}{U}{B}', '{4}', '{1}{W}', '{2/W}{2/W}']) {
      const board = boardOf(plains(), forest(), signet(), ring())
      endSmartPayment()
      const paid = payWith({ board }, cost)
      expect(paid.left, cost).toEqual([])
      expect(lit({ board, hand: [spell('It', cost)] }), cost).toEqual([...paid.tapped].sort())
    }
  })

  it('MNA-15: lights nothing for a spell the payment leaves to the player', () => {
    expect(lit({ board: boardOf(island(), island()), hand: [spell('Cruise', '{1}{U}', { rules: ['Delve'] })] })).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import type { GameView, PermanentView } from '../../net/types'
import { parseFeedback } from './parse'
import { allToRow, parseAmountSplit, splitDefender, splitRows, splitTotal, splitValues } from './amountSplit'
import type { FeedbackPrompt } from './types'

const uuid = (n: number) => `b10c000${n}-0000-4000-8000-000000000002`
const ATTACKER = 'a7700000-0000-4000-8000-000000000001'
const logName = (id: string, name: string) => `<font color='#90EE90' object_id='${id}'>${name}</font> [${id.slice(0, 3)}]`
const FACE_DOWN = "<font color='#F0F8FF'>face down creature</font>"

interface Blocker { name?: string; pt: [number, number]; given: number; damage?: number; card?: Partial<PermanentView> }

/** The question of `CombatGroup.blockerDamage`, with the split the server proposes written by hand. */
function combat(damage: number, trample: boolean, blockers: Blocker[]): { prompt: FeedbackPrompt; game: GameView } {
  const given = blockers.reduce((sum, b) => sum + b.given, 0)
  const header = `Assign combat damage among creatures blocking ${logName(ATTACKER, 'Terra Stomper')}, P/T: ${damage}/8`
  const prompt = parseFeedback('GAME_GET_MULTI_AMOUNT', 'g1', {
    min: trample ? given : damage,
    max: damage,
    messages: blockers.map((b, i) => ({
      message: `${b.name ? logName(uuid(i), b.name) : FACE_DOWN}, P/T: ${b.pt[0]}/${b.pt[1]}`, min: 0, max: damage, defaultValue: b.given,
    })),
    options: trample
      ? { title: 'Assign combat damage (with trample)', header: `${header} (Unassigned damage tramples through)` }
      : { title: 'Assign combat damage', header },
  }) as FeedbackPrompt
  const cards = Object.fromEntries(blockers.map((b, i) => [uuid(i), {
    name: b.name ?? '', power: String(b.pt[0]), toughness: String(b.pt[1]), damage: b.damage ?? 0, cardTypes: ['CREATURE'], faceDown: !b.name, ...b.card,
  }]))
  const game = {
    players: [{ playerId: 'sim', battlefield: cards }],
    combat: [{ attackers: { [ATTACKER]: {} }, blockers: cards, defenderName: 'Alice' }],
  } as unknown as GameView
  return { prompt, game }
}

const rowsOf = ({ prompt, game }: ReturnType<typeof combat>) => splitRows(prompt.split!, prompt.items!, prompt.max, game)
const lethalOf = (c: ReturnType<typeof combat>) => rowsOf(c).map((r) => r.lethal)

describe('CMB-8 what the server asks to share out', () => {
  it('CMB-8: the server title and header reach the prompt, with the creature that deals the damage', () => {
    const { prompt } = combat(8, true, [{ name: 'Rabbit Token', pt: [1, 1], given: 1 }])
    expect(prompt.title).toBe('Assign combat damage (with trample)')
    expect(prompt.message).toBe('Assign combat damage among creatures blocking Terra Stomper, P/T: 8/8 (Unassigned damage tramples through)')
    expect(prompt.split).toMatchObject({ kind: 'combat-trample', source: { id: ATTACKER, name: 'Terra Stomper', pt: '8/8' } })
    expect(prompt.sourceId).toBe(ATTACKER)
  })

  it.each([
    ['Assign combat damage', `Assign combat damage among creatures blocking ${logName(ATTACKER, 'Ox')}, P/T: 8/8`, 'combat'],
    ['Assign blocker combat damage', `Assign combat damage among creatures blocked by ${FACE_DOWN}, P/T: 2/2`, 'combat-blocker'],
    ['Assign damage', 'Assign damage among targets', 'damage'],
    ['Add mana', 'Distribute mana among colors', 'mana'],
    ['Add +1/+1 counters', 'Distribute +1/+1 counters among creatures', 'counters'],
    ['Choose counters', 'Move counters', 'move-counters'],
    ['Choose counters', 'Remove counters', 'remove-counters'],
    ['Choose counters', 'Remove counters (from Ajani [1f2])', 'remove-counters'],
    ['Choose lands', 'Add lands to your battlefield', 'lands'],
    ['Something new', 'Share the cookies', 'other'],
  ])('CMB-8: "%s" / "%s" is %s', (title, header, kind) => {
    expect(parseAmountSplit({ title, header }).kind).toBe(kind)
  })

  it('CMB-8: the permanent the counters leave is named without its id', () => {
    expect(parseAmountSplit({ title: 'Choose counters', header: 'Remove counters (from Ajani [1f2])' }).from).toBe('Ajani')
  })

  it('CMB-8: with trample the defender of the combat group is known', () => {
    const { prompt, game } = combat(8, true, [{ name: 'Bear', pt: [2, 2], given: 2 }])
    expect(splitDefender(prompt.split!, prompt.items!, game)).toBe('Alice')
  })
})

describe('CMB-8 the rows', () => {
  it('CMB-8: equal creatures are numbered and each row knows its own permanent', () => {
    const rows = rowsOf(combat(8, true, [1, 2, 3].map(() => ({ name: 'Rabbit Token', pt: [1, 1], given: 1 }))))
    expect(rows.map((r) => r.copy)).toEqual([1, 2, 3].map((index) => ({ index, count: 3 })))
    expect(rows.map((r) => r.cardId)).toEqual([uuid(0), uuid(1), uuid(2)])
  })

  it('CMB-8: a face-down creature, named without an id, is found by its place in the combat group', () => {
    const rows = rowsOf(combat(8, true, [{ name: 'Bear', pt: [2, 2], given: 2 }, { pt: [2, 2], given: 2 }]))
    expect(rows[1]).toMatchObject({ nameless: 'face-down', cardId: uuid(1) })
  })

  it('CMB-8: a face-down creature is not matched when the rows and the combat group disagree', () => {
    const c = combat(8, true, [{ name: 'Bear', pt: [2, 2], given: 2 }, { pt: [2, 2], given: 2 }])
    const group = (c.game.combat as unknown as { blockers: Record<string, unknown> }[])[0]
    group.blockers = Object.fromEntries(Object.entries(group.blockers).reverse())
    expect(rowsOf(c).map((r) => r.cardId)).toEqual([uuid(0), undefined])
  })

  it('CMB-8: counters show their printed name and how many there are; mana shows its color', () => {
    const counters = parseFeedback('GAME_GET_MULTI_AMOUNT', 'g1', {
      min: 1, max: 3, messages: [{ message: 'charge (3)', min: 0, max: 3, defaultValue: 0 }], options: { title: 'Choose counters', header: 'Move counters' },
    })!
    expect(splitRows(counters.split!, counters.items!, 3, null)[0]).toMatchObject({ name: 'Charge', available: 3 })
    const mana = parseFeedback('GAME_GET_MULTI_AMOUNT', 'g1', {
      min: 3, max: 3, messages: [{ message: 'W', min: 0, max: 3, defaultValue: 0 }], options: { title: 'Add mana', header: 'Distribute mana among colors' },
    })!
    expect(splitRows(mana.split!, mana.items!, 3, null)[0].mana).toBe('W')
  })
})

describe('CMB-8 lethal damage is only claimed when it is certain', () => {
  const giants = (given: number[], more: Partial<Blocker> = {}) => given.map((g) => ({ name: 'Giant', pt: [3, 3] as [number, number], given: g, ...more }))

  it('CMB-8: toughness, also for the rows the proposed damage did not reach', () => {
    expect(lethalOf(combat(8, false, giants([3, 3, 2, 0])))).toEqual([3, 3, 3, 3])
  })

  it('CMB-8: damage already marked counts', () => {
    expect(lethalOf(combat(8, true, giants([1, 1], { damage: 2 })))).toEqual([1, 1])
  })

  it('CMB-8: deathtouch shows in the proposed split', () => {
    expect(lethalOf(combat(8, true, giants([1, 1, 1])))).toEqual([1, 1, 1])
    expect(lethalOf(combat(8, false, giants([6, 1, 1])))).toEqual([1, 1, 1])
  })

  it('CMB-8: lethal measured by power shows in the proposed split', () => {
    const walls = [1, 1].map((given) => ({ name: 'Wall', pt: [1, 4] as [number, number], given, damage: 0 }))
    walls[0].pt = [2, 4]
    walls[0].given = 2
    expect(lethalOf(combat(8, true, walls))).toEqual([2, 1])
  })

  it('CMB-8: nothing is claimed where two readings fit the proposal', () => {
    const c = combat(2, false, [{ name: 'Wall', pt: [2, 4], given: 2 }, { name: 'Ox', pt: [1, 3], given: 0 }])
    expect(lethalOf(c)).toEqual([undefined, undefined])
  })

  it('CMB-8: without the cards, only what the proposal itself proves', () => {
    const c = combat(8, false, giants([3, 3, 2, 0]))
    expect(splitRows(c.prompt.split!, c.prompt.items!, 8, null).map((r) => r.lethal)).toEqual([undefined, 3, undefined, undefined])
  })

  it('CMB-8: damage outside combat says nothing about lethal', () => {
    const fp = parseFeedback('GAME_GET_MULTI_AMOUNT', 'g1', {
      min: 4, max: 4, options: { title: 'Assign damage', header: 'Assign damage among targets' },
      messages: [{ message: `${logName(uuid(0), 'Bear')}, P/T: 2/2`, min: 1, max: 4, defaultValue: 1 }, { message: 'Alice, life: 20', min: 1, max: 4, defaultValue: 1 }],
    })!
    const rows = splitRows(fp.split!, fp.items!, 4, null)
    expect(rows.map((r) => r.lethal)).toEqual([undefined, undefined])
    expect(rows[1]).toMatchObject({ name: 'Alice', life: 20 })
  })
})

describe('CMB-8 moving the amounts', () => {
  const items = [0, 1, 2].map((n) => ({ id: String(n), label: '', min: 0, max: 8, defaultValue: [3, 3, 2][n] }))
  const limits = { min: 8, max: 8 }

  it('CMB-8: the total says what is left, short and over', () => {
    const values = splitValues(items, { 0: 1 })
    expect(splitTotal(values, limits)).toEqual({ assigned: 6, left: 2, short: 2, over: 0 })
    expect(splitTotal(values, { min: 0, max: 5 })).toMatchObject({ left: 0, over: 1 })
  })

  it('CMB-8: everything to one row empties the others', () => {
    expect(allToRow(items, splitValues(items, {}), '1', limits)).toEqual({ 0: 0, 1: 8, 2: 0 })
  })

  it('CMB-8: what the others must keep stays, and a row never goes over its own maximum', () => {
    const atLeastOne = items.map((item) => ({ ...item, min: 1 }))
    expect(allToRow(atLeastOne, splitValues(atLeastOne, {}), '0', limits)).toEqual({ 0: 6, 1: 1, 2: 1 })
    const capped = items.map((item) => (item.id === '0' ? { ...item, max: 4 } : item))
    expect(allToRow(capped, splitValues(capped, {}), '0', limits)).toEqual({ 0: 4, 1: 3, 2: 1 })
  })
})

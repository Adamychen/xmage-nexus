import { describe, expect, it } from 'vitest'
import { genericAfterChanges, readCostChanges } from './spellCostChanges'
import { makeCard, makePermanent } from '../__fixtures__/gameViews'
import type { CardView } from '../net/types'

const NO_COLOR = { white: false, blue: false, black: false, red: false, green: false }
const card = (cardTypes: string[], subTypes: string[] = [], extra: Partial<CardView> = {}): CardView =>
  makeCard({ name: 'Card', cardTypes, subTypes: subTypes as never, color: NO_COLOR, ...extra })

/** What is left of {5} for this card with these rules on a permanent. */
const fiveOf = (rules: string | string[], spell: CardView, mine = true) =>
  genericAfterChanges(5, spell, readCostChanges([{ perm: makePermanent({ name: 'Changer', rules: [rules].flat() }), mine }]))

const goblin = card(['CREATURE'], ['GOBLIN'], { color: { ...NO_COLOR, red: true } })
const shock = card(['INSTANT'], [], { color: { ...NO_COLOR, red: true } })
const blade = card(['ARTIFACT'], ['EQUIPMENT'])

describe('what the table changes in the cost of a spell', () => {
  it('MNA-14: reads who the spells belong to and which ones they are', () => {
    expect(fiveOf('Spells you cast cost {2} less to cast.', shock)).toBe(3)
    expect(fiveOf('Spells you cast cost {2} less to cast.', shock, false)).toBe(5)
    expect(fiveOf('Goblin spells you cast cost {1} less to cast.', goblin)).toBe(4)
    expect(fiveOf('Goblin spells you cast cost {1} less to cast.', shock)).toBe(5)
    expect(fiveOf('Instant and sorcery spells you cast cost {1} less to cast.', shock)).toBe(4)
    expect(fiveOf('Aura and Equipment spells you cast cost {1} less to cast.', blade)).toBe(4)
    expect(fiveOf('Goblin spells and Rogue spells you cast cost {1} less to cast.', goblin)).toBe(4)
    expect(fiveOf('Red creature spells you cast cost {1} less to cast.', goblin)).toBe(4)
    expect(fiveOf('Red creature spells you cast cost {1} less to cast.', shock)).toBe(5)
    expect(fiveOf('Colorless spells you cast cost {1} less to cast.', blade)).toBe(4)
  })

  it('MNA-14: reads the taxes of either player', () => {
    expect(fiveOf('Noncreature spells cost {1} more to cast.', shock, false)).toBe(6)
    expect(fiveOf('Noncreature spells cost {1} more to cast.', goblin)).toBe(5)
    expect(fiveOf('Artifact, instant, and sorcery spells your opponents cast cost {1} more to cast.', shock, false)).toBe(6)
    expect(fiveOf('Artifact, instant, and sorcery spells your opponents cast cost {1} more to cast.', shock)).toBe(5)
  })

  it('MNA-14: needs the chosen type, and a changeling has it', () => {
    const rule = 'Creature spells you cast of the chosen type cost {1} less to cast.'
    const chosen = (type: string) => [rule, `<font color = 'blue'>Chosen type: ${type}</font>`]
    expect(fiveOf(rule, goblin)).toBe(5)
    expect(fiveOf(chosen('Goblin'), goblin)).toBe(4)
    expect(fiveOf(chosen('Elf'), goblin)).toBe(5)
    expect(fiveOf(chosen('Elf'), card(['CREATURE'], ['SHAPESHIFTER'], { rules: ['Changeling <i>(This card is every creature type.)</i>'] }))).toBe(4)
    expect(fiveOf(chosen('Time Lord'), card(['CREATURE'], ['TIME_LORD']))).toBe(4)
  })

  it('MNA-14: leaves out what the view cannot answer', () => {
    for (const rule of [
      'Goblin spells you cast cost {1} less to cast for each Goblin you control.',
      'Spells you cast from your graveyard cost {2} less to cast.',
      'Creature spells with flying you cast cost {1} less to cast.',
      "As long as it's not your turn, spells you cast cost {1} less to cast.",
      "As long as it's not your turn, Goblin spells you cast cost {1} less to cast.",
      'Goblin spells you cast cost {X} less to cast, where X is its power.',
    ]) {
      expect(fiveOf(rule, goblin), rule).toBe(5)
    }
  })

  it('MNA-14: adds them up and never goes below zero', () => {
    const perm = makePermanent({ name: 'Changer', rules: ['Goblin spells you cast cost {1} less to cast.'] })
    const changes = readCostChanges([{ perm, mine: true }, { perm, mine: true }, { perm: { ...perm, phasedIn: false }, mine: true }])
    expect(genericAfterChanges(5, goblin, changes)).toBe(3)
    expect(genericAfterChanges(1, goblin, changes)).toBe(0)
  })

  it('MNA-14: a half of a card is read by its own types', () => {
    const changes = readCostChanges([{ perm: makePermanent({ name: 'Changer', rules: ['Instant and sorcery spells you cast cost {1} less to cast.'] }), mine: true }])
    expect(genericAfterChanges(2, goblin, changes, 'Instant - Adventure')).toBe(1)
    expect(genericAfterChanges(2, shock, changes, 'Creature - Goblin')).toBe(2)
  })
})

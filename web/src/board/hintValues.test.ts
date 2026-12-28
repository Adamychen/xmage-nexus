import { describe, expect, it } from 'vitest'
import { cardHintValues } from './hintValues'

const MARK = '<br/><hintstart/>'
const values = (hints: string[], over: Parameters<typeof cardHintValues>[1] = { mine: true }) =>
  cardHintValues(['Vigilance', MARK, ...hints], over)

describe('BRD-82: the numbers the engine counts for a card', () => {
  it('BRD-82: reads a counted condition, with its whole text for the tooltip', () => {
    expect(values(['Lands you control: 4'])).toEqual([{ value: 4, text: 'Lands you control: 4' }])
    expect(values(['Card types in all graveyards: 3 (Artifact, Creature, Land)'])).toEqual([
      { value: 3, text: 'Card types in all graveyards: 3 (Artifact, Creature, Land)' },
    ])
    expect(values(['Current net life loss: -2'])[0].value).toBe(-2)
  })

  it('BRD-82: reads the count of a condition that also says whether it holds', () => {
    expect(values(['ICON_BADYou control three or more artifacts (current: 2)'])).toEqual([
      { value: 2, text: '✗ You control three or more artifacts (current: 2)' },
    ])
    expect(values(['ICON_GOODOpponent graveyard size: 9 (need: 8)'])[0].value).toBe(9)
  })

  it('BRD-82: keeps a zero, the order of the engine and one of each', () => {
    expect(values(['Devotion to red: 0', 'Creatures you control: 12', 'Devotion to red: 0']).map((v) => v.value)).toEqual([0, 12])
  })

  it('BRD-82: names the card in its own hint', () => {
    expect(values(['Damage dealt to {this} this turn: 3'], { mine: true, name: 'Mogg' })[0].text).toBe('Damage dealt to Mogg this turn: 3')
  })

  it('BRD-82: takes no number from the printed text, nor from a hint that counts nothing', () => {
    expect(cardHintValues(['Choose one: 3', "<font color='blue'>Chosen Number: 5</font>"], { mine: true })).toEqual([])
    expect(
      values([
        "ICON_RESTRICTCan't attack (Topiary Stomper [5b2])",
        'ICON_GOODEvidence was used (need: 3, can collect: 5)',
        "<font color='blue'>Chosen Number: 5</font>",
        'Lost life this turn: Ana, Luis',
      ]),
    ).toEqual([])
    expect(cardHintValues(undefined, { mine: true })).toEqual([])
  })

  it('BRD-82: leaves out what the table already shows with a mark of its own', () => {
    expect(values(['Class level: 2', 'Your current speed: 3'])).toEqual([])
  })

  it("BRD-82: does not tell a player what is in somebody else's hand or sideboard", () => {
    const hints = ['Land cards in your hand: 2', 'Cards in your sideboard: 4', 'Lands you control: 5']
    expect(values(hints).map((v) => v.value)).toEqual([2, 4, 5])
    expect(values(hints, { mine: false }).map((v) => v.value)).toEqual([5])
  })
})

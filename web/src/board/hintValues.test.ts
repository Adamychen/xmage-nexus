import { describe, expect, it } from 'vitest'
import { cardHintValues } from './hintValues'

const MARK = '<br/><hintstart/>'
const values = (hints: string[], over?: Parameters<typeof cardHintValues>[1]) =>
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
    expect(values(['Damage dealt to {this} this turn: 3'], { name: 'Mogg' })[0].text).toBe('Damage dealt to Mogg this turn: 3')
  })

  it('BRD-82: takes no number from the printed text, nor from a hint that counts nothing', () => {
    expect(cardHintValues(['Choose one: 3', "<font color='blue'>Chosen Number: 5</font>"])).toEqual([])
    expect(
      values([
        "ICON_RESTRICTCan't attack (Topiary Stomper [5b2])",
        'ICON_GOODEvidence was used (need: 3, can collect: 5)',
        "<font color='blue'>Chosen Number: 5</font>",
        'Lost life this turn: Ana, Luis',
      ]),
    ).toEqual([])
    expect(cardHintValues(undefined)).toEqual([])
  })

  it('BRD-82: draws only public numbers, also for the player whose hand or sideboard is counted', () => {
    const sideboard = "Cards in your sideboard: 7 (<i>Right click on battlefield to open player's sideboard at any time</i>)"
    expect(values(['land cards in your hand: 2', sideboard])).toEqual([])
    expect(values(['land cards in your hand: 2', 'cards in your hand: 5', 'Lands you control: 4']).map((v) => v.value)).toEqual([5, 4])
  })

  it('BRD-82: leaves out what the table already shows with a mark of its own', () => {
    expect(values(['Class level: 2', 'Your current speed: 3'])).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { activeCardFace, hasOtherFace, isUpsideDown } from './cardFaces'
import { cardKey } from '../cards/cardImages'
import { RECORDED_SHAPES, cardShapesGameView } from '../__fixtures__/cardShapes'
import type { CardView } from '../net/types'

const card = (over: Record<string, unknown> = {}) =>
  ({
    id: 'c1',
    name: 'Delver of Secrets',
    displayName: 'Delver of Secrets',
    rules: [],
    cardTypes: [],
    ...over,
  }) as unknown as CardView

const kenzo = (mine: boolean) =>
  Object.values(cardShapesGameView().players!.find((p) => p.controlled === mine)!.battlefield!).find((p) => p.name === 'Kenzo the Hardhearted')!

describe('activeCardFace', () => {
  it('returns the front face by default', () => {
    const front = activeCardFace(card(), false)
    expect(front.name).toBe('Delver of Secrets')
    expect((front as unknown as { isFrontFace?: boolean }).isFrontFace).toBe(true)
  })

  it('returns the second face when flipping a double-faced card', () => {
    const dfc = card({
      secondCardFace: {
        id: 'b1',
        name: 'Insectile Aberration',
        displayName: 'Insectile Aberration',
      },
      transformable: true,
    })
    const back = activeCardFace(dfc, true)
    expect(back.name).toBe('Insectile Aberration')
    expect((back as unknown as { isSecondCardFace?: boolean }).isSecondCardFace).toBe(true)
  })

  it('CRD-23: a transformed permanent is the face it shows, and its second face is the front', () => {
    const perm = RECORDED_SHAPES.transformed()

    const inPlay = activeCardFace(perm, false)
    expect([inPlay.name, inPlay.power, inPlay.toughness, inPlay.rules]).toEqual(['Insectile Aberration', '3', '2', ['Flying']])
    expect(cardKey(inPlay)).toBe('ISD/51#back')

    const other = activeCardFace(perm, true)
    expect([other.name, other.power, other.toughness]).toEqual(['Delver of Secrets', '1', '1'])
    expect(other.rules![0]).toMatch(/^At the beginning of your upkeep/)
    expect(cardKey(other)).toBe('ISD/51')
  })

  it('CRD-23: a transformed permanent with only the name of its front names it, with the front image', () => {
    const perm = { ...RECORDED_SHAPES.transformed(), secondCardFace: undefined }
    const other = activeCardFace(perm, true)
    expect(other.name).toBe('Delver of Secrets')
    expect(cardKey(other)).toBe('ISD/51')
  })

  it('CRD-24: a flipped flip card is the half in play, upside down on its picture, and turns to the printed one', () => {
    const perm = kenzo(true)
    const inPlay = activeCardFace(perm, false)
    expect([inPlay.name, inPlay.power, inPlay.toughness, isUpsideDown(perm, false)]).toEqual(['Kenzo the Hardhearted', '3', '4', true])
    const other = activeCardFace(perm, true)
    expect([other.name, other.power, other.toughness, isUpsideDown(perm, true)]).toEqual(['Bushi Tenderfoot', '1', '1', false])
    expect(other.rules).toEqual(['When a creature dealt damage by {this} this turn dies, flip {this}.'])
    expect([cardKey(inPlay), cardKey(other)]).toEqual(['CHK/2', 'CHK/2'])
  })

  it('CRD-24: a flip card that has not flipped turns its picture over, with nothing of its own half on it', () => {
    const perm = { ...kenzo(true), ...kenzo(true).original, flipped: false } as unknown as CardView
    expect(isUpsideDown(perm, false)).toBe(false)
    const other = activeCardFace(perm, true)
    expect([other.name, other.power, other.toughness, other.rules, isUpsideDown(perm, true)]).toEqual(['Kenzo the Hardhearted', undefined, undefined, [], true])
  })

  it("CRD-24: a rival's flipped card has no other half to turn to, the server does not send it", () => {
    expect(hasOtherFace(kenzo(true))).toBe(true)
    expect(hasOtherFace(kenzo(false))).toBe(false)
    expect(isUpsideDown(kenzo(false), false)).toBe(true)
  })

  it('substitutes the hidden face-down name and clears its printing identity', () => {
    const morph = card({
      name: 'Morph: Den Protector',
      displayName: 'Morph: Den Protector',
      faceDown: true,
      expansionSetCode: 'XMAGE',
      cardNumber: '0',
    })
    const resolved = activeCardFace(morph, false)
    expect(resolved.name).toBe('Den Protector')
    expect((resolved as unknown as { faceDown?: boolean }).faceDown).toBe(false)
    expect((resolved as unknown as { expansionSetCode?: string }).expansionSetCode).toBe('')
  })
})

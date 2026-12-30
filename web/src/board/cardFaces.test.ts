import { describe, expect, it } from 'vitest'
import { activeCardFace } from './cardFaces'
import { cardKey } from '../cards/cardImages'
import { RECORDED_SHAPES } from '../__fixtures__/cardShapes'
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

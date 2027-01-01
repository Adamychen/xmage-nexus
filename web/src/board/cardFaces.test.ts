import { describe, expect, it } from 'vitest'
import { activeCardFace, cardBeforeCopy, hasOtherFace, isUpsideDown, showsFaceMark } from './cardFaces'
import { cardKey } from '../cards/cardImages'
import { RECORDED_SHAPES, cardShapesGameView } from '../__fixtures__/cardShapes'
import type { CardView, GameView, PermanentView } from '../net/types'
import clonesFrame from '../../fixtures/recorded/clones.json' with { type: 'json' }
import battleFrame from '../../fixtures/recorded/attack-battle.json' with { type: 'json' }
import dayNightFrame from '../../fixtures/recorded/day-night.json' with { type: 'json' }
import slicerFrame from '../../fixtures/recorded/slicer-transformed.json' with { type: 'json' }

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

  const copyOf = (over: Record<string, unknown>) => card({ copy: true, original: { name: 'Clone', rules: [] }, name: 'Runeclaw Bear', ...over })

  it('CRD-26: a copy turns to the whole card it was, also when that card or the copied one has another face', () => {
    const back = { name: 'Insectile Aberration', rules: [] }
    const cases = [copyOf({}), copyOf({ secondCardFace: back, transformable: true, transformed: true }), copyOf({ flipCard: true, flipped: true }), copyOf({ subTypes: ['ROOM'] })]
    for (const copy of cases) {
      expect([hasOtherFace(copy), activeCardFace(copy, false).name, activeCardFace(copy, true).name]).toEqual([true, 'Runeclaw Bear', 'Clone'])
      expect(isUpsideDown(copy, true)).toBe(false)
    }
    expect(isUpsideDown(cases[2], false)).toBe(true)
  })

  it('CRD-26: a copy with no other card to show has nothing to turn to', () => {
    expect(hasOtherFace(copyOf({ original: null }))).toBe(false)
    expect(hasOtherFace(copyOf({ original: null, secondCardFace: { name: 'Insectile Aberration', rules: [] }, transformable: true }))).toBe(false)
    expect(hasOtherFace(copyOf({ original: { name: 'Runeclaw Bear' } }))).toBe(false)
    expect(cardBeforeCopy(copyOf({ faceDown: true }))).toBeNull()
  })

  it('CRD-26: a token made as a copy of a card with two faces turns to its own other face', () => {
    const token = copyOf({ isToken: true, name: 'Insectile Aberration', transformed: true, original: { name: 'Delver of Secrets' }, secondCardFace: { name: 'Delver of Secrets', power: '1' } })
    expect(cardBeforeCopy(token)).toBeNull()
    expect([hasOtherFace(token), activeCardFace(token, true).power]).toEqual([true, '1'])
    expect(cardBeforeCopy(copyOf({ isToken: true, original: { name: 'Goblin Token' } }))?.name).toBe('Goblin Token')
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

describe('BRD-86: which cards carry the mark of another face', () => {
  const permanents = (frame: { gameView: unknown }): PermanentView[] =>
    ((frame.gameView as GameView).players ?? []).flatMap((p) => Object.values(p.battlefield ?? {}))
  const recorded = (frame: { gameView: unknown }, name: string) => permanents(frame).find((p) => p.name === name)!

  it('BRD-86: a permanent that turns over in play carries it, on either face', () => {
    expect(showsFaceMark(RECORDED_SHAPES.transformed())).toBe(true)
    expect(showsFaceMark(recorded(battleFrame, 'Invasion of Gobakhan'))).toBe(true)
    expect(showsFaceMark(recorded(dayNightFrame, 'Storm-Charged Slasher'))).toBe(true)
    expect(showsFaceMark(recorded(slicerFrame, 'Slicer, High-Speed Antagonist'))).toBe(true)
  })

  it('BRD-86: a copy has one face: the other name the server sends is the card it was', () => {
    const copy = permanents(clonesFrame).find((p) => p.copy)!
    expect([copy.name, copy.alternateName]).toEqual(['Elvish Mystic', 'Phantasmal Image'])
    expect(showsFaceMark(copy)).toBe(false)
  })

  it('BRD-86: a modal card in play keeps the face it was cast with, so it carries none', () => {
    const inPlay = { phasedIn: true, cardTypes: ['LAND'] }
    const back = { name: 'Murkwater Pathway', rules: ['{T}: Add {B}.'] }
    expect(showsFaceMark(card({ ...inPlay, name: 'Clearwater Pathway', rules: ['{T}: Add {U}.'], transformable: true, secondCardFace: back }))).toBe(false)
    expect(showsFaceMark(card({ ...inPlay, name: 'Sea Gate, Reborn', alternateName: 'Sea Gate Restoration' }))).toBe(false)
  })

  it('BRD-86: out of play any card with two faces carries it, for either may be the one that is cast', () => {
    expect(showsFaceMark(card({ name: 'Clearwater Pathway', transformable: true, secondCardFace: { name: 'Murkwater Pathway', rules: [] } }))).toBe(true)
  })

  it('BRD-86: a face-down card, a flip card and a Room carry none', () => {
    expect(showsFaceMark(RECORDED_SHAPES.faceDown())).toBe(false)
    expect(showsFaceMark(kenzo(true))).toBe(false)
    expect(showsFaceMark(Object.values(cardShapesGameView().players![0].battlefield!).find((p) => p.name === 'Walk-In Closet')!)).toBe(false)
  })
})

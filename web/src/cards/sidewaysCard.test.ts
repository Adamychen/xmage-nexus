import { describe, expect, it } from 'vitest'
import { cardShapesGameView } from '../__fixtures__/cardShapes'
import { commanderShowcaseGameView } from '../__fixtures__/commanderShowcase'
import type { CardView } from '../net/types'
import { isSidewaysCard } from './sidewaysCard'

const lying = (game: ReturnType<typeof cardShapesGameView>) =>
  (game.players ?? []).flatMap((p) => Object.values(p.battlefield ?? {})).filter(isSidewaysCard).map((p) => p.name)

describe('isSidewaysCard', () => {
  it('BRD-81: a Room and a battle lie down, and no other card of the two test tables does', () => {
    expect(lying(cardShapesGameView())).toEqual(['Walk-In Closet'])
    expect(lying(commanderShowcaseGameView())).toEqual(['Invasion of Zendikar'])
  })

  it('BRD-81: a face-down card does not, whatever it hides', () => {
    expect(isSidewaysCard({ name: '', manaValue: 0, cardTypes: ['BATTLE'], faceDown: true } as CardView)).toBe(false)
    expect(isSidewaysCard(null)).toBe(false)
  })
})

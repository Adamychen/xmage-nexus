import { describe, expect, it } from 'vitest'
import { hintFits } from './useHintRoom'

describe('BRD-82: a card too short for its number gives it up', () => {
  it('BRD-82: a card of the usual size holds the number and a full column of keywords', () => {
    expect(hintFits(124, 4, false)).toBe(true)
    expect(hintFits(113, 4, true)).toBe(true)
  })

  it('BRD-82: a tiny card keeps its power and toughness and its keywords instead', () => {
    expect(hintFits(61, 0, false)).toBe(false)
    expect(hintFits(44, 0, true)).toBe(false)
  })

  it('BRD-82: asks for room for each keyword of the column, and for no more than the column', () => {
    expect(hintFits(90, 1, false)).toBe(true)
    expect(hintFits(90, 3, false)).toBe(false)
    expect(hintFits(118, 4, false)).toBe(hintFits(118, 9, false))
  })
})

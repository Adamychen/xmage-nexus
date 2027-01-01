import { describe, expect, it } from 'vitest'
import { HAND_ROW_MAX_BOARD_H_RATIO, handRowCardW, handRowHeight } from './handRowSizing'
import { HAND_CARD_ASPECT } from './handSizing'

describe('hand row sizing', () => {
  it('HND-7: a card is never taller than a fifth of the board', () => {
    for (const boardH of [620, 768, 900, 1080]) {
      expect(handRowCardW(436, boardH) * HAND_CARD_ASPECT, `${boardH}`).toBeLessThanOrEqual(boardH * HAND_ROW_MAX_BOARD_H_RATIO)
    }
    expect(handRowCardW(236, 900)).toBe(128)
  })

  it('HND-7: a width that fits is the one the player asked for', () => {
    expect(handRowCardW(96, 900)).toBe(96)
    expect(handRowCardW(236, 0), 'no board measured yet').toBe(236)
  })

  it('HND-7: the row is as tall as a whole card and its air', () => {
    expect(handRowHeight(128)).toBe(204)
  })
})

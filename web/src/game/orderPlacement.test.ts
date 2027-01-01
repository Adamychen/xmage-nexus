import { describe, expect, it } from 'vitest'
import { clearTop } from './orderPlacement'

const box = (top: number, bottom: number, left = 300, right = 1300) => ({ left, top, right, bottom })
const board = { min: 44, max: 720 }
const ownCreatures = box(430, 555, 302, 1354)
const rivalCreatures = box(266, 389, 600, 1000)

describe('where the order goes', () => {
  it('PRM-18: an order that covers no candidate stays where it was', () => {
    expect(clearTop(box(311, 489), board, [box(600, 700)])).toEqual({ top: 311, covered: 0 })
  })

  it('PRM-18: an order over the candidates moves just clear of them, to the nearest side', () => {
    expect(clearTop(box(311, 489), board, [ownCreatures])).toEqual({ top: 252, covered: 0 })
    expect(clearTop(box(311, 489), board, [rivalCreatures])).toEqual({ top: 389, covered: 0 })
  })

  it('PRM-18: with candidates on both sides it takes a gap it fits in, not the one between them', () => {
    expect(clearTop(box(311, 451), board, [ownCreatures, rivalCreatures])).toEqual({ top: 126, covered: 0 })
  })

  it('PRM-18: a candidate beside the order is not under it', () => {
    expect(clearTop(box(311, 489), board, [box(300, 500, 0, 300)])).toEqual({ top: 311, covered: 0 })
  })

  it('PRM-18: it never leaves the board, and with no free place it covers the least', () => {
    const crowded = [box(44, 380), box(400, 720)]
    const found = clearTop(box(311, 451), board, crowded)
    expect(found.covered).toBe(1000 * 120)
    expect(found.top).toBeGreaterThanOrEqual(board.min)
    expect(found.top + 140).toBeLessThanOrEqual(board.max)
  })
})

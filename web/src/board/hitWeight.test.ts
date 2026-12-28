import { describe, expect, it } from 'vitest'
import { hitWeight } from './hitWeight'

describe('hitWeight', () => {
  it.each([[1, 0.1], ['4', 0.4], [10, 1], [40, 1], [0, 0], [-2, 0], ['*', 0], ['', 0], [undefined, 0], [null, 0]])(
    'FX-17: %s damage weighs %s',
    (damage, weight) => expect(hitWeight(damage)).toBeCloseTo(weight),
  )
})

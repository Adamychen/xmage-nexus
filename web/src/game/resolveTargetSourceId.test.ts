import { describe, expect, it } from 'vitest'
import { resolveTargetSourceId } from './resolveTargetSourceId'
import type { GameView } from '../net/types'

const bear = (id: string) => ({ id, name: 'Runeclaw Bear' })
const game = {
  stack: {},
  myHand: {},
  players: [{ battlefield: { one: bear('one'), two: bear('two') } }],
} as unknown as GameView

describe('resolveTargetSourceId', () => {
  it('starts the arrow at the permanent that asks, not at another one with its name', () => {
    expect(resolveTargetSourceId(game, 'Runeclaw Bear', 'two')).toBe('two')
  })

  it('goes by the name when the prompt carries no id', () => {
    expect(resolveTargetSourceId(game, 'Runeclaw Bear')).toBe('one')
  })
})

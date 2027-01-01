import type { GameView } from '../net/types'
import type { PhaseStops } from '../net/commands'
import { meaningfulPlayables, stepOnlyPlayables } from './smartStops'
import { stopKeyForStep } from './phaseStops'

export type StopReason = 'playable' | 'user-stop' | 'nothing-to-do'

export interface StopDecision {
  action: 'stop' | 'pass'
  reason: StopReason
}

/** Steps of the player's own turn that lead to main 1, where nearly everything can still be played (SET-17). */
const ON_THE_WAY_TO_MAIN = new Set(['UPKEEP', 'DRAW'])

export function decideStop(game: GameView, phaseStops: PhaseStops): StopDecision {
  const me = game.players?.find((p) => p.controlled)
  const canWait = !!me?.isActive
    && ON_THE_WAY_TO_MAIN.has(game.step ?? '')
    && Object.keys(game.stack ?? {}).length === 0
  const playable = canWait ? stepOnlyPlayables(game) : meaningfulPlayables(game)
  if (playable.length > 0) return { action: 'stop', reason: 'playable' }
  const key = stopKeyForStep(game.step)
  const row = me?.isActive ? phaseStops.yourTurn : phaseStops.opponentTurn
  if (key && row?.[key]) return { action: 'stop', reason: 'user-stop' }
  return { action: 'pass', reason: 'nothing-to-do' }
}

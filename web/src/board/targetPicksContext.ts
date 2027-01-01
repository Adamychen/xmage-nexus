import { createContext } from 'react'
import type { TargetPicks } from '../game/targetPicks'

export interface TargetPicksControl {
  picks: TargetPicks
  pick: (ids: readonly string[]) => void
  giveBack: (ids: readonly string[]) => void
}

/** TGT-13: the open target question, for the piles of every board that is on screen. */
export const TargetPicksContext = createContext<TargetPicksControl | null>(null)

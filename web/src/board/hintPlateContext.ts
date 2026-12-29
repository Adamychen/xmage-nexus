import { createContext, type ReactNode } from 'react'
import type { HintPlateProps } from './HintPlate'

/**
 * BRD-82: what draws the number on a card. The game gives it, because only a card in a game has a
 * count and `CardSlot` is also in the draft and the settings, which load with the page.
 */
export const HintPlateContext = createContext<((props: HintPlateProps) => ReactNode) | null>(null)

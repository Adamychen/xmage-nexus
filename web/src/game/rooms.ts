import type { CardView, PermanentView } from '../net/types'

/** The doors of a Duskmourn Room; true is unlocked. */
export interface RoomDoors {
  left: boolean
  right: boolean
}

const UNLOCK_RULE = /: Unlock the (left|right) half\./i

export function isRoom(card: CardView | PermanentView): boolean {
  return Array.isArray(card.subTypes) && card.subTypes.some((s) => String(s).toLowerCase() === 'room')
}

/**
 * BRD-83: which doors of a Room on the battlefield are open, or null for any other card. The view has no
 * field for it. What it has is the ability that unlocks a half, in the rules only while that half is
 * locked (`RoomUnlockAbility`), and the name, which joins both halves only when both are open
 * (`RoomCharacteristicsEffect`). A Room that lost its abilities has neither, and nothing is said of it.
 */
export function roomDoorsOf(card: CardView | PermanentView): RoomDoors | null {
  if (card.faceDown || (card as PermanentView).phasedIn === undefined || !isRoom(card)) return null
  const locked = new Set((card.rules ?? []).map((rule) => UNLOCK_RULE.exec(rule)?.[1].toLowerCase()))
  if (locked.has('left') || locked.has('right')) return { left: !locked.has('left'), right: !locked.has('right') }
  return (card.name ?? '').includes(' // ') ? { left: true, right: true } : null
}

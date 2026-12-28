import type { CardView, PermanentView } from '../net/types'

/** A printed card, height over width: 680 / 488, the size of Scryfall's images. */
export const CARD_RATIO = 680 / 488

const has = (values: unknown, wanted: string): boolean =>
  Array.isArray(values) && values.some((v) => String(v).toLowerCase() === wanted)

/**
 * BRD-81: a battle and a Room are printed lying down, and their image comes standing up like any
 * other, so it reads sideways until it is turned a quarter to the right. Told by the types and not
 * by the engine's `rotate`, which only the printed Room carries and the permanent does not.
 */
export function isSidewaysCard(card: CardView | PermanentView | null | undefined): boolean {
  if (!card || card.faceDown) return false
  return has(card.cardTypes, 'battle') || has(card.subTypes, 'room')
}

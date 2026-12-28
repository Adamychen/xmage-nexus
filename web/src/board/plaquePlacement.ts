export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export const DETAIL_MARGIN = 8
export const DETAIL_GAP = 8

/**
 * BRD-79: the detail opens to the right of its plaque, level with it, which is where the board has
 * room. On a phone there is none, so it goes under the plaque, or over it, and it always stays on
 * screen: what does not fit scrolls.
 */
export function placePlaqueDetail(anchor: Box, size: { width: number; height: number }, viewport: { width: number; height: number }): { left: number; top: number } {
  const maxLeft = Math.max(DETAIL_MARGIN, viewport.width - size.width - DETAIL_MARGIN)
  const maxTop = Math.max(DETAIL_MARGIN, viewport.height - size.height - DETAIL_MARGIN)
  const clamp = (v: number, max: number) => Math.min(Math.max(v, DETAIL_MARGIN), max)
  const beside = anchor.right + DETAIL_GAP
  if (beside <= maxLeft) return { left: beside, top: clamp(anchor.top, maxTop) }
  const below = anchor.bottom + DETAIL_GAP
  return { left: clamp(anchor.left, maxLeft), top: clamp(below <= maxTop ? below : anchor.top - DETAIL_GAP - size.height, maxTop) }
}

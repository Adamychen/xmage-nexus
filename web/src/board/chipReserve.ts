export interface ChipReserveInput {
  /** The signature the room is held for, or null while the row leaves none. */
  reservedFor: string | null
  signature: string
  /** Top of the highest card in the board solved without the room; null before that solve. */
  cardsTop: number | null
  chipBottom: number
}

/** BRD-21: the step the zone has to change by before the reserve is decided again. */
export const CHIP_RESERVE_STEP = 8
/**
 * BRD-21: how far the cards have to reach into the chip before the row makes room for it. The
 * chip is drawn against the top of the first line of cards, so its bottom edge and their top edge
 * land on the same line and which side of it the browser puts them on is a sub-pixel matter that
 * moves while an avatar or a font lands. Every other size in this decision is read in steps of
 * CHIP_RESERVE_STEP; the overlap is read the same way, so a hair of it never reserves a chip's
 * width.
 */
export const CHIP_RESERVE_OVERLAP = CHIP_RESERVE_STEP

export interface ChipSignatureInput {
  seat: string
  zoneW: number
  zoneH: number
  rowH: number
  chipW: number
  chipH: number
  cards: number
}

/**
 * BRD-21: what the reserve is held for. Sizes are read in steps, not in exact pixels, because the
 * chip holds a clock: a tick that changes its measured width by a pixel must not drop the reserve
 * and jump the whole creatures row by the width of the chip. A real change (another seat in the
 * same zone, a resize, a card that comes or goes) still gives a new signature and the reserve is
 * decided again.
 */
export function chipSignature(input: ChipSignatureInput): string {
  const step = (value: number) => Math.round(value / CHIP_RESERVE_STEP)
  return `${input.seat}|${step(input.zoneW)}x${step(input.zoneH)}/${step(input.rowH)}|${step(input.chipW)}x${step(input.chipH)}|${input.cards}`
}

/**
 * BRD-21: where an element rests inside its zone. Offsets leave transforms out, so a card sliding
 * in, tapping or shaking answers with the place it was given and not with a frame of its animation:
 * the board can be read in the same task that wrote its sizes, however busy it is.
 */
export function restingTop(el: HTMLElement, zone: HTMLElement): number {
  let top = 0
  for (let at: HTMLElement | null = el; at && at !== zone; at = at.offsetParent as HTMLElement | null) top += at.offsetTop
  return top
}

/** BRD-21: the signature the room is held for from now on, or null when the row leaves none. */
export function chipReserve({ reservedFor, signature, cardsTop, chipBottom }: ChipReserveInput): string | null {
  if (reservedFor === signature) return reservedFor
  return cardsTop !== null && cardsTop < chipBottom - CHIP_RESERVE_OVERLAP ? signature : null
}

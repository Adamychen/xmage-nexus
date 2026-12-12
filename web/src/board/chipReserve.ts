export interface ChipReserveInput {
  reservedFor: string | null
  signature: string
  cardsTop: number
  chipBottom: number
  stableFrames: number
}

export interface ChipReserveState {
  reserve: boolean
  reservedFor: string | null
  recheck: boolean
}

export const CHIP_RESERVE_STABLE_FRAMES = 2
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
  zoneW: number
  zoneH: number
  chipW: number
  chipH: number
  cards: number
}

/**
 * BRD-21: what the reserve is held for. Sizes are read in steps, not in exact pixels, because the
 * chip holds a clock: a tick that changes its measured width by a pixel must not drop the reserve
 * and jump the whole creatures row by the width of the chip. A real change (a resize, a card that
 * comes or goes) still gives a new signature and the reserve is decided again.
 */
export function chipSignature(input: ChipSignatureInput): string {
  const step = (value: number) => Math.round(value / CHIP_RESERVE_STEP)
  return `${step(input.zoneW)}x${step(input.zoneH)}|${step(input.chipW)}x${step(input.chipH)}|${input.cards}`
}

/** The part of an animation this decision needs: whether it runs, and whether it ever ends. */
export interface TimedAnimation {
  playState: string
  effect: { getComputedTiming: () => { iterations?: number } } | null
}

/**
 * BRD-21: a card sliding into place is the board still moving. Its rect while the entry animation
 * runs is a frame of that animation and not where the card lands, so a board read then answers for
 * a board that will not exist a tenth of a second later. A loop that never ends (a ring, a pulse)
 * is the board as it stands, not the board on its way, so it does not hold the question open.
 */
export function cardsStillMoving(animations: readonly TimedAnimation[]): boolean {
  return animations.some((animation) => {
    if (animation.playState !== 'running') return false
    const iterations = animation.effect?.getComputedTiming().iterations
    return iterations !== undefined && iterations !== Infinity
  })
}

export function chipReserve(input: ChipReserveInput): ChipReserveState {
  if (input.reservedFor !== null) {
    return input.reservedFor === input.signature
      ? { reserve: true, reservedFor: input.reservedFor, recheck: false }
      : { reserve: false, reservedFor: null, recheck: true }
  }
  // BRD-21: a board still moving is not read at all. Both answers wait for the same two frames:
  // reading "they reach it" too early locks a reserve the settled board does not want, and
  // reading "they do not" too early ends the question while the cards are still sliding up.
  if (input.stableFrames < CHIP_RESERVE_STABLE_FRAMES) return { reserve: false, reservedFor: null, recheck: true }
  const reaches = Number.isFinite(input.cardsTop) && input.cardsTop < input.chipBottom - CHIP_RESERVE_OVERLAP
  return reaches ? { reserve: true, reservedFor: input.signature, recheck: false } : { reserve: false, reservedFor: null, recheck: false }
}

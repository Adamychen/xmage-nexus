export const HAND_BAR_MIN_CARD_W = 64
export const HAND_BAR_MAX_CARD_W = 156
export const HAND_CARD_ASPECT = 1.4
/** Smallest visible strip of a card at the maximum overlap (the fan's rest pitch never goes below it). */
export const HAND_BAR_MIN_VISIBLE_RATIO = 0.35
export const HAND_BAR_REST_OVERLAP_RATIO = 0.5
export const HAND_BAR_MAX_GAP = 6
export const HAND_BAR_MAX_SPAN = 1100
export const HAND_BAR_PADDING_X = 24
export const HAND_BAR_PADDING_Y = 12
/** Clear space kept between the hand's centre band and a side panel it sits beside. */
export const HAND_BAR_PANEL_GAP_PX = 16

export const HAND_BAR_PEEK_RATIO = 0.5
/** How far below the band a resting card is pushed, in band heights (`--hand-sink-k` in HandBar.css).
 *  At 0.6 a resting card shows about seven tenths of itself: enough to read the art, the name and
 *  the type line. It used to be 1.12, which cut every card across the middle of its art. */
export const HAND_BAR_REST_SINK_K = 0.6
/** The same once the hand is pointed at: about nine tenths of each card show (HND-1). */
export const HAND_BAR_LIFT_SINK_K = 0.2
/** Clear space between the resting hand and the battlefield above it, as a share of the viewport height. */
export const HAND_LANDS_GAP_VH_RATIO = 0.015
export const HAND_LANDS_GAP_MIN_PX = 6
export const HAND_LANDS_GAP_MAX_PX = 16

/** BRD-34: what the commander at the end of the fan takes, in card widths, as `HandBar.css` draws
 *  it: `--cmd-w` for its width plus the gap the first one opens before itself. The bar sizes its
 *  cards from this, so a hand with a commander fits inside the bar instead of spilling past it. */
export const HAND_TRAILING_W_RATIO = 1.15
export const HAND_TRAILING_GAP_RATIO = 0.4

export function handTrailingRatio(count: number): number {
  if (count <= 0) return 0
  return count * HAND_TRAILING_W_RATIO + HAND_TRAILING_GAP_RATIO
}

export const HAND_HOVER_TARGET_W = 260
export const HAND_HOVER_MAX_VIEWPORT_H_RATIO = 0.55
export const HAND_HOVER_MIN_SCALE = 1.15

export const HAND_COST_PIP_CARD_RATIO = 0.13
export const HAND_COST_PIP_STRIP_RATIO = 0.45
export const HAND_COST_PIP_MIN_PX = 10
export const HAND_COST_PIP_GAP_PX = 2
export const HAND_COST_MIN_STEP_RATIO = 0.35
export const HAND_COST_INSET_PX = 4

export const HAND_ARC_ROT_PER_CARD = 2.6
export const HAND_ARC_MAX_ROT_DEG = 18
export const HAND_ARC_MAX_RISE_RATIO = 0.08
export const HAND_ARC_MAX_RISE_PX = 16
export const HAND_ARC_PLAYABLE_RISE_PX = 3

export interface HandArcEntry {
  rot: number
  rise: number
}

export function computeHandArc(count: number, cardW: number): HandArcEntry[] {
  if (count <= 0) return []
  if (count === 1) return [{ rot: 0, rise: 0 }]

  const step = Math.min(HAND_ARC_ROT_PER_CARD, HAND_ARC_MAX_ROT_DEG / (count - 1))
  const mid = (count - 1) / 2
  const maxRise = Math.min(HAND_ARC_MAX_RISE_RATIO * cardW * HAND_CARD_ASPECT, HAND_ARC_MAX_RISE_PX)

  return Array.from({ length: count }, (_, i) => {
    const off = (i - mid) / mid
    return { rot: (i - mid) * step, rise: maxRise * (1 - off * off) }
  })
}

/** Height the resting fan shows above the bottom of the bar: the part of each card left above
 *  the band once it is sunk, plus its arc rise and the lift of its top corner from the fan
 *  rotation (pivot at 50% 150% of the card). Hover lifts cards further with a transform only. */
export function handRestHeight(cardW: number, cards: ReadonlyArray<{ rot: number; rise: number }>, paddingBottom: number): number {
  if (cards.length === 0) return 0
  const cardH = cardW * HAND_CARD_ASPECT
  const above = cardH * (1 - HAND_BAR_PEEK_RATIO * HAND_BAR_REST_SINK_K)
  const lift = Math.max(...cards.map(({ rot, rise }) => {
    const rad = (Math.abs(rot) * Math.PI) / 180
    return rise + Math.max(0, (cardW / 2) * Math.sin(rad) - cardH * 1.5 * (1 - Math.cos(rad)))
  }))
  return Math.ceil(paddingBottom + above + lift)
}

export function handLandsGap(viewportH: number): number {
  return Math.round(Math.min(HAND_LANDS_GAP_MAX_PX, Math.max(HAND_LANDS_GAP_MIN_PX, viewportH * HAND_LANDS_GAP_VH_RATIO)))
}

export interface HandBarSizing {
  cardW: number
  gap: number
  barHeight: number
}

export interface HandSpan {
  left: number
  right: number
}

export interface HandSideReserve {
  left: number
  right: number
}

/** The part of the hand's band that side panels take from each edge. A panel left of the band's
 *  centre reserves its inner edge (plus the gap) from the left edge; one right of it, from the right. */
export function computeHandSideReserve(band: HandSpan, panels: HandSpan[]): HandSideReserve {
  const mid = (band.left + band.right) / 2
  const reserve = { left: 0, right: 0 }
  for (const panel of panels) {
    if ((panel.left + panel.right) / 2 < mid) {
      const inset = panel.right - band.left
      if (inset > 0) reserve.left = Math.max(reserve.left, inset + HAND_BAR_PANEL_GAP_PX)
    } else {
      const inset = band.right - panel.left
      if (inset > 0) reserve.right = Math.max(reserve.right, inset + HAND_BAR_PANEL_GAP_PX)
    }
  }
  return reserve
}

export function computeHandBarSizing(availW: number, count: number, trailingRatio = 0): HandBarSizing {
  if (count <= 0 || availW <= 0) {
    return {
      cardW: HAND_BAR_MAX_CARD_W,
      gap: 0,
      barHeight: HAND_BAR_MAX_CARD_W * HAND_CARD_ASPECT * HAND_BAR_PEEK_RATIO + HAND_BAR_PADDING_Y,
    }
  }

  const usableW = Math.max(0, Math.min(availW - HAND_BAR_PADDING_X, HAND_BAR_MAX_SPAN))

  if (count === 1 || usableW <= 0) {
    const cardW = Math.min(HAND_BAR_MAX_CARD_W, Math.max(HAND_BAR_MIN_CARD_W, Math.floor(usableW / (1 + trailingRatio))))
    return { cardW, gap: 0, barHeight: cardW * HAND_CARD_ASPECT * HAND_BAR_PEEK_RATIO + HAND_BAR_PADDING_Y }
  }

  // Cards keep their size while the row still fits at the maximum overlap; past that they shrink.
  // The commander at the end is not one more card of the fan: it takes its own width (BRD-34).
  // BRD-21: whole pixels, so the answer does not depend on the path that reached this width. A
  // fraction here is remembered by the bar's hysteresis, and a board resized away and back then
  // drew sizes a hair off the ones it had.
  const fitW = Math.floor(usableW / (1 + (count - 1) * HAND_BAR_MIN_VISIBLE_RATIO + trailingRatio))
  const cardW = Math.min(HAND_BAR_MAX_CARD_W, Math.max(HAND_BAR_MIN_CARD_W, fitW))

  // The rendered pitch is the rest strip (cardW * (1 - rest overlap)) plus the gap.
  // The gap spreads the row over the usable width, bounded by the maximum overlap
  // and by the compact fan's max gap.
  const pitch = (usableW - cardW * (1 + trailingRatio)) / (count - 1)
  const minGap = -(HAND_BAR_REST_OVERLAP_RATIO - HAND_BAR_MIN_VISIBLE_RATIO) * cardW
  const gap = Math.min(HAND_BAR_MAX_GAP, Math.max(minGap, pitch - cardW * (1 - HAND_BAR_REST_OVERLAP_RATIO)))

  return { cardW, gap, barHeight: cardW * HAND_CARD_ASPECT * HAND_BAR_PEEK_RATIO + HAND_BAR_PADDING_Y }
}

export function computeHandHoverScale(cardW: number, viewportH: number): number {
  if (cardW <= 0) return HAND_HOVER_MIN_SCALE
  const byHeight = viewportH > 0 ? (viewportH * HAND_HOVER_MAX_VIEWPORT_H_RATIO) / HAND_CARD_ASPECT : HAND_HOVER_TARGET_W
  const targetW = Math.min(HAND_HOVER_TARGET_W, byHeight)
  return Math.max(HAND_HOVER_MIN_SCALE, targetW / cardW)
}

/** Visible width of a hand card at rest: the distance to the next card. */
export function handRestStripWidth(cardW: number, gap: number): number {
  return cardW * (1 - HAND_BAR_REST_OVERLAP_RATIO) + gap
}

export interface CostPipLayout {
  size: number
  /** Offset between consecutive bubble starts; below `size` they stack. */
  step: number
}

/** One bubble size for the whole hand, proportional to the card and to the
 *  strip each card shows at rest. */
export function computeCostPipSize(stripW: number, cardW: number): number {
  const size = Math.min(cardW * HAND_COST_PIP_CARD_RATIO, stripW * HAND_COST_PIP_STRIP_RATIO)
  return Math.max(HAND_COST_PIP_MIN_PX, Math.round(size))
}

/** Long costs stack their bubbles so the group stays inside the card's
 *  visible strip (never over the neighbour's cost). */
export function computeCostPipLayout(stripW: number, size: number, count: number): CostPipLayout {
  const natural = size + HAND_COST_PIP_GAP_PX
  if (count <= 1) return { size, step: natural }
  const fit = (stripW - 2 * HAND_COST_INSET_PX - size) / (count - 1)
  const step = Math.max(size * HAND_COST_MIN_STEP_RATIO, Math.min(natural, fit))
  return { size, step: Math.round(step * 10) / 10 }
}

/** BRD-32: how far the outer card of a resting fan reaches past the bar's edge once rotated
 *  (pivot at 50% 150% of the card), so a side panel keeps clear of it, not only of the bar box. */
export function handFanSpill(count: number, cardW: number): number {
  const arc = computeHandArc(count, cardW)
  if (arc.length < 2) return 0
  const rad = (Math.abs(arc[0].rot) * Math.PI) / 180
  const cardH = cardW * HAND_CARD_ASPECT
  return Math.max(0, Math.ceil((cardW / 2) * Math.cos(rad) + cardH * 1.5 * Math.sin(rad) - cardW / 2))
}

export interface HandMainAreaFit {
  reserve: HandSideReserve
  sizing: HandBarSizing
}

/** HND-2: with the side panel the whole fan stays inside the main area, the tilt of its outer cards
 *  included. `edge` is what the fan may never cross on each side, measured from the host's edges
 *  like `reserve`, which only ever grows here. The tilt reaches less the smaller the card, so this
 *  takes the largest card whose own tilt fits. With `tighten`, a row too long even at the smallest
 *  card closes its overlap instead of crossing the edge; while the piles still keep their room it
 *  must not, because that overflow is what makes the bar take the room back from them. */
export function fitHandToMainArea(
  hostW: number,
  reserve: HandSideReserve,
  edge: HandSideReserve,
  count: number,
  { trailingCount = 0, tighten = true }: { trailingCount?: number; tighten?: boolean } = {},
): HandMainAreaFit {
  const trailingRatio = handTrailingRatio(trailingCount)
  const clear = HAND_BAR_PANEL_GAP_PX / 2
  const limits = (cardW: number): HandSideReserve => {
    const spill = handFanSpill(count, cardW)
    // The commander at the end of the fan stands upright, so nothing tilts past it.
    return { left: edge.left + clear + spill, right: edge.right + clear + (trailingCount > 0 ? 0 : spill) }
  }
  const fitAt = (cardW: number): HandMainAreaFit => {
    const limit = limits(cardW)
    const padX = HAND_BAR_PADDING_X / 2
    const grown = { left: Math.max(reserve.left, limit.left - padX), right: Math.max(reserve.right, limit.right - padX) }
    return { reserve: grown, sizing: computeHandBarSizing(Math.max(1, hostW - grown.left - grown.right), count, trailingRatio) }
  }

  let cardW = HAND_BAR_MAX_CARD_W
  let fit = fitAt(cardW)
  while (cardW > HAND_BAR_MIN_CARD_W && fit.sizing.cardW < cardW) {
    cardW -= 1
    fit = fitAt(cardW)
  }
  if (count < 2 || !tighten) return fit

  const limit = limits(fit.sizing.cardW)
  const center = (fit.reserve.left + hostW - fit.reserve.right) / 2
  const rowW = 2 * Math.min(center - limit.left, hostW - limit.right - center)
  const pitch = Math.max(0, (rowW - fit.sizing.cardW * (1 + trailingRatio)) / (count - 1))
  const gap = Math.min(fit.sizing.gap, pitch - fit.sizing.cardW * (1 - HAND_BAR_REST_OVERLAP_RATIO))
  return { reserve: fit.reserve, sizing: { ...fit.sizing, gap } }
}

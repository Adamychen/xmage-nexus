import { CARD_RATIO } from '../../cards/sidewaysCard'

export interface ItemModel {
  a: number
  b: number
}

export type ItemKind =
  | { kind: 'card'; tapped: boolean; attachments: number; mutateParts?: number; gapBefore?: number; sideways?: boolean }
  | { kind: 'pile'; pile: 'land' | 'token'; count: number; tapped: number }
  | { kind: 'commander'; commanders: number; compactPod: boolean }

export interface ItemOpts {
  compact: boolean
  tilted: boolean
}

interface Lin {
  a: number
  b: number
}

const NONE: Lin = { a: 0, b: 0 }

const TAP_CLASSIC = 0.2
const TAP_COMPACT = -0.21875
const TAP_COMPACT_TILTED = -0.125

const LAND_PAIR = -0.72
const LAND_PAIR_COMPACT = -0.86
const LAND_PAIR_COMPACT_TAPPED = -0.66
const LAND_PAIR_COMPACT_TAPPED_TILTED = -0.725

const TOKEN_PAIR = -1
const TOKEN_PAIR_TAPPED = -1.2
const TOKEN_PAIR_COMPACT_TAPPED = -0.78125
const TOKEN_PAIR_COMPACT_TAPPED_TILTED = -0.875
const PILE_EDGE = 6

const ATTACH_STEP = 28
const MUTATE_STEP = 14

const COMMANDER_POD_MULTI_SCALE = 0.88

function tapSide(tapped: boolean, opts: ItemOpts): Lin {
  if (!tapped) return NONE
  if (!opts.compact) return { a: TAP_CLASSIC, b: 0 }
  return { a: opts.tilted ? TAP_COMPACT_TILTED : TAP_COMPACT, b: 0 }
}

function pairLeft(pile: 'land' | 'token', bothTapped: boolean, opts: ItemOpts): Lin {
  if (pile === 'land') {
    if (!opts.compact) return { a: LAND_PAIR, b: 0 }
    if (!bothTapped) return { a: LAND_PAIR_COMPACT, b: 0 }
    return { a: opts.tilted ? LAND_PAIR_COMPACT_TAPPED_TILTED : LAND_PAIR_COMPACT_TAPPED, b: 0 }
  }
  if (!bothTapped) return { a: TOKEN_PAIR, b: PILE_EDGE }
  if (!opts.compact) return { a: TOKEN_PAIR_TAPPED, b: PILE_EDGE }
  return { a: opts.tilted ? TOKEN_PAIR_COMPACT_TAPPED_TILTED : TOKEN_PAIR_COMPACT_TAPPED, b: PILE_EDGE }
}

function pileModel(pile: 'land' | 'token', count: number, tapped: number, opts: ItemOpts): ItemModel {
  let a = 0
  let b = 0
  const tappedCount = Math.min(Math.max(tapped, 0), count)
  for (let i = 0; i < count; i++) {
    const cur = i < tappedCount
    const left = i === 0 ? tapSide(cur, opts) : pairLeft(pile, cur && i - 1 < tappedCount, opts)
    const right = tapSide(cur, opts)
    a += 1 + left.a + right.a
    b += left.b + right.b
  }
  return { a, b }
}

function commanderModel(commanders: number, compactPod: boolean): ItemModel {
  const multi = commanders > 1
  const pad = multi ? 4 : 6
  const gap = multi ? 4 : 6
  const scale = multi && compactPod ? COMMANDER_POD_MULTI_SCALE : 1
  return { a: commanders * scale, b: 2 * (pad + 1) + Math.max(0, commanders - 1) * gap }
}

/** Width of one band item as `a * c + b` px, derived from CardSlot.css, BoardZone.css and CommandZone.css (BRD-28). */
export function itemModel(item: ItemKind, opts: ItemOpts): ItemModel {
  if (item.kind === 'pile') return pileModel(item.pile, item.count, item.tapped, opts)
  if (item.kind === 'commander') return commanderModel(item.commanders, item.compactPod)
  const mutate = item.mutateParts ?? 0
  // CMB-14: the gap a combat column opens before itself is part of the item's width, so the row the
  // solver sizes is the row the board draws and the cards never run past the seat's frame.
  const gap = item.gapBefore ?? 0
  if (mutate > 0) {
    // BRD-85: the pile turns whole. An attachment stays upright behind it, so it never gets narrower than that.
    const width = 1 + 2 * tapSide(item.tapped, opts).a
    return { a: (item.attachments > 0 ? Math.max(1, width) : width) + gap, b: ATTACH_STEP * item.attachments + MUTATE_STEP * mutate }
  }
  if (item.attachments > 0) {
    return { a: (item.sideways ? CARD_RATIO : 1) + gap, b: ATTACH_STEP * item.attachments }
  }
  // BRD-81: a card that lies down is as wide as a card is tall; tapped it stands up, and at 45° it
  // fills the same box as before.
  if (item.sideways) return { a: (item.tapped && !opts.tilted ? 1 : CARD_RATIO) + gap, b: 0 }
  const side = tapSide(item.tapped, opts)
  return { a: 1 + gap + 2 * side.a, b: 0 }
}

import { CARD_RATIO } from '../../cards/sidewaysCard'

export interface ItemModel {
  a: number
  b: number
}

export type ItemKind =
  | { kind: 'card'; tapped: boolean; attachments: number; mutateParts?: number; gapBefore?: number; sideways?: boolean }
  /** `picks`: TGT-13, the most copies a target question can take out of the pile, which keeps room for them beside it. */
  | { kind: 'pile'; pile: 'land' | 'token'; count: number; tapped: number; picks?: number }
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
/** BRD-20: from the sixth card on, each card of a pile sits exactly on the one before it. */
const PILE_EDGES_DRAWN = 5
/** TGT-13: between a pile and the copies picked from it. */
const PICK_GAP = 10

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

/**
 * TGT-13: where the two halves of a pile that is being picked from are drawn. Both keep the same
 * room from the first pick to the last, however many copies each one holds: `after` is the margin
 * that fills what the source pile has given up, and the picked pile lies inside it (`before` takes
 * it back there) with `rest` filling what it does not use yet. `stacked` is the left margin that
 * lays a card exactly on the one before it, whichever way the cards are turned.
 */
export function pickedPileRoom(
  pile: 'land' | 'token',
  counts: { total: number; picked: number; most: number },
  tapped: boolean,
  opts: ItemOpts,
): { after: ItemModel; before: ItemModel; rest: ItemModel; stacked: number } {
  const drawn = (count: number) => {
    const shown = Math.min(count, PILE_EDGES_DRAWN)
    return pileModel(pile, shown, tapped ? shown : 0, opts)
  }
  const less = (x: ItemModel, y: ItemModel): ItemModel => ({ a: x.a - y.a, b: x.b - y.b })
  const room = drawn(counts.most)
  const given = less(drawn(counts.total), drawn(counts.total - counts.picked))
  return {
    after: { a: given.a + room.a, b: given.b + room.b + PICK_GAP },
    before: less(NONE, room),
    rest: less(room, drawn(counts.picked)),
    stacked: -1 - tapSide(tapped, opts).a,
  }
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
  if (item.kind === 'pile') {
    const model = pileModel(item.pile, item.count, item.tapped, opts)
    if (!item.picks) return model
    const { after } = pickedPileRoom(item.pile, { total: item.count, picked: 0, most: item.picks }, item.tapped > 0, opts)
    return { a: model.a + after.a, b: model.b + after.b }
  }
  if (item.kind === 'commander') return commanderModel(item.commanders, item.compactPod)
  const mutate = item.mutateParts ?? 0
  // CMB-14: the gap a combat column opens before itself is part of the item's width, so the row the
  // solver sizes is the row the board draws and the cards never run past the seat's frame.
  const gap = item.gapBefore ?? 0
  // BRD-81: a card that lies down is as wide as a card is tall; tapped it stands up, and at 45° it
  // fills the same box as before.
  const lying = item.tapped && !opts.tilted ? 1 : CARD_RATIO
  const width = item.sideways ? lying : 1 + 2 * tapSide(item.tapped, opts).a
  // BRD-88: an attachment stays upright behind its card, so the item never gets narrower than that.
  return { a: (item.attachments > 0 ? Math.max(1, width) : width) + gap, b: ATTACH_STEP * item.attachments + MUTATE_STEP * mutate }
}

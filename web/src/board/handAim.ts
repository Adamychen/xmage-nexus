import { HAND_BAR_LIFT_SINK_K, HAND_CARD_ASPECT } from './handSizing'

/** One slot of the fan as the layout places it, in client px: no transform is in these numbers. */
export interface HandAimSlot {
  id: string
  left: number
  top: number
  width: number
  bottom: number
  rot: number
  rise: number
  /** The commander at the end of the fan: upright, half a card tall, and never sunk (BRD-34). */
  upright: boolean
}

export interface HandAimFan {
  slots: ReadonlyArray<HandAimSlot>
  cardW: number
  sink: number
}

function covers(slot: HandAimSlot, { cardW, sink }: HandAimFan, x: number, y: number): boolean {
  if (slot.upright) return x >= slot.left && x <= slot.left + slot.width && y >= slot.top - slot.rise
  const cardH = cardW * HAND_CARD_ASPECT
  const rad = (slot.rot * Math.PI) / 180
  const dx = x - (slot.left + cardW / 2)
  const dy = y - (slot.bottom + cardH / 2)
  const across = dx * Math.cos(rad) + dy * Math.sin(rad)
  const along = dy * Math.cos(rad) - dx * Math.sin(rad)
  return Math.abs(across) <= cardW / 2 && along >= -1.5 * cardH - slot.rise + sink * HAND_BAR_LIFT_SINK_K
}

/** HND-3: the card a pointer aims at is the one on top at that point of the lifted fan, drawn as if
 *  no card were grown: the grown one covers its neighbours, so the cards on screen cannot tell.
 *  A card reaches down past the edge of the window, and the gap before the commander is shared
 *  between the two cards beside it. Above the fan there is no card to aim at. */
export function aimedHandCard(fan: HandAimFan, x: number, y: number): string | null {
  const { slots, cardW } = fan
  for (let i = slots.length - 1; i >= 0; i--) {
    if (covers(slots[i], fan, x, y)) return slots[i].id
  }
  const first = slots.findIndex((slot) => slot.upright)
  if (first < 1) return null
  const last = slots[first - 1]
  const upright = slots[first]
  if (x < last.left + cardW / 2 || x > upright.left || y < upright.top - upright.rise) return null
  return x < (last.left + cardW + upright.left) / 2 ? last.id : upright.id
}

/** Reads the fan the way `HandBar.css` draws it. `offsetLeft` leaves the transforms out, so a card
 *  on its way up or down is already where it is going. */
export function readHandFan(bar: HTMLElement): HandAimFan {
  const box = bar.getBoundingClientRect()
  const px = (el: HTMLElement, name: string) => parseFloat(el.style.getPropertyValue(name)) || 0
  return {
    cardW: px(bar, '--card-w'),
    sink: px(bar, '--sink'),
    slots: Array.from(bar.querySelectorAll<HTMLElement>('.hand-card-slot')).map((el) => ({
      id: handSlotId(el) ?? '',
      left: box.left + el.offsetLeft,
      top: box.top + el.offsetTop,
      width: el.offsetWidth,
      bottom: box.top + el.offsetTop + el.offsetHeight,
      rot: px(el, '--rot'),
      rise: px(el, '--rise'),
      upright: el.dataset.trailingId !== undefined,
    })),
  }
}

export function handSlotId(el: HTMLElement): string | undefined {
  return el.dataset.handId ?? el.dataset.trailingId
}

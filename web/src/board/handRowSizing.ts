import { HAND_CARD_ASPECT } from './handSizing'

/** HND-7: the tallest a card of the row may be, as a share of the board's height. The own board gets
 *  six tenths of the window less its strips, so at a fifth its permanents keep about the size they
 *  have over the fan; at the 329 px the default width asks for, a 900 px window left them none. */
export const HAND_ROW_MAX_BOARD_H_RATIO = 0.2
export const HAND_ROW_PADDING_PX = 12

/** The width the player asked for, or the largest the board can spare (whole pixels, BRD-21). */
export function handRowCardW(wantedW: number, boardH: number): number {
  if (boardH <= 0) return wantedW
  return Math.min(wantedW, Math.floor((boardH * HAND_ROW_MAX_BOARD_H_RATIO) / HAND_CARD_ASPECT))
}

/** The whole row: its cards, whole, and the air above and below them. */
export function handRowHeight(cardW: number): number {
  return Math.ceil(cardW * HAND_CARD_ASPECT) + HAND_ROW_PADDING_PX * 2
}

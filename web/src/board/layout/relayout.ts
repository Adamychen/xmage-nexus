export const BOARD_RELAYOUT_EVENT = 'board-relayout'

/**
 * BRD-10: a whole board moved or changed scale on screen with nothing inside it laid out again. Apart
 * from the event above because only what is drawn over the boards has to follow: that one also makes
 * the layout engine, the hand and the open piles measure again, and none of them depends on it.
 */
export const BOARD_PLACED_EVENT = 'board-placed'

/** Side panels the own hand must not cover: the bottom-left player panel (its mana pool row) and the command wheel. */
export const HAND_SIDE_PANELS = '.pz-bottom-row:not(.arena-own-row), [data-testid="game-dock"], .spotlight-panel, .hand-side-panel'
const SCALED_COPY = '.spotlight-copy'
const SPOTLIGHT_MAIN_ROW = '.spotlight-main .pz-bottom-row'

/** Every side panel of the board being played, leaving out the miniatures of the others. */
export function ownSidePanels(scope: Element): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(HAND_SIDE_PANELS)).filter((panel) => !panel.closest(SCALED_COPY))
}

/** The ones standing beside the hand, at the height the hand is drawn at. */
export function sidePanelsBeside(scope: Element, hand: Pick<DOMRect, 'top' | 'bottom'>): HTMLElement[] {
  return ownSidePanels(scope)
    .filter((panel) => !panel.matches(SPOTLIGHT_MAIN_ROW))
    .filter((panel) => {
      const r = panel.getBoundingClientRect()
      return r.width > 0 && r.top < hand.bottom && r.bottom > hand.top
    })
}

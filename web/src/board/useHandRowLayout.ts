import { useEffect, useRef, useState, type RefObject } from 'react'
import { HAND_BAR_MIN_CARD_W, computeHandSideReserve, type HandSideReserve } from './handSizing'
import { ownSidePanels, sidePanelsBeside } from './handSidePanels'
import { handRowCardW, handRowHeight } from './handRowSizing'
import { BOARD_RELAYOUT_EVENT } from './layout/relayout'

export interface HandRowLayout {
  cardW: number
  height: number
  sides: HandSideReserve
}

/**
 * HND-7: the row stands on the same floor as the piles and the action button, between them, and the
 * own board leaves it that height (`--hand-reserve`), as it does for the fan (BRD-16). The height
 * comes from the board's alone, never from the width left for the row, so nothing it makes the board
 * do comes back to change it.
 */
export function useHandRowLayout(rowRef: RefObject<HTMLElement | null>, wantedW: number, empty: boolean): HandRowLayout {
  const [boardH, setBoardH] = useState(() => window.innerHeight)
  const [sides, setSides] = useState<HandSideReserve>({ left: 0, right: 0 })
  const scopeRef = useRef<HTMLElement | null>(null)
  const cardW = handRowCardW(wantedW, boardH)
  const height = handRowHeight(cardW)

  // Not a layout effect: the fan takes its own reserve away in a passive cleanup, and switching from
  // it to the row has to write this one after that.
  useEffect(() => {
    const scope = rowRef.current?.closest<HTMLElement>('.board-wrap')
    if (empty || !scope) return
    scopeRef.current = scope
    scope.style.setProperty('--hand-reserve', `${height}px`)
  }, [rowRef, height, empty])

  useEffect(() => {
    if (empty) return
    return () => { scopeRef.current?.style.removeProperty('--hand-reserve') }
  }, [empty])

  useEffect(() => {
    const row = rowRef.current
    const host = row?.parentElement
    if (empty || !row || !host) return
    const scope = row.closest<HTMLElement>('.board-wrap') ?? host

    const measure = () => {
      const hostRect = host.getBoundingClientRect()
      if (hostRect.width <= 0 || host.offsetWidth <= 0) return
      setBoardH(host.offsetHeight)
      const zoom = hostRect.width / host.offsetWidth
      const main = scope.querySelector<HTMLElement>('.spotlight-main')?.getBoundingClientRect()
      const band = main && main.width > 0 ? main : hostRect
      const panels = sidePanelsBeside(scope, row.getBoundingClientRect())
      const dock = panels.filter((panel) => panel.dataset.testid === 'game-dock')
      const besides = (els: HTMLElement[]) => computeHandSideReserve(band, els.map((el) => el.getBoundingClientRect()))
      // As in the fan (BRD-34): with no room between both, the piles give way and the button does not.
      const room = (r: HandSideReserve) => band.width - r.left - r.right >= HAND_BAR_MIN_CARD_W * 2 * zoom
      const reserve = [panels, dock].map(besides).find(room) ?? { left: 0, right: 0 }
      const left = Math.round((band.left - hostRect.left + reserve.left) / zoom)
      const right = Math.round((hostRect.right - band.right + reserve.right) / zoom)
      setSides((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
    }

    measure()
    window.addEventListener('resize', measure)
    window.addEventListener(BOARD_RELAYOUT_EVENT, measure)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(host)
    ro?.observe(row)
    ownSidePanels(scope).forEach((panel) => ro?.observe(panel))
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure)
    mo?.observe(scope, { childList: true })
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener(BOARD_RELAYOUT_EVENT, measure)
      ro?.disconnect()
      mo?.disconnect()
    }
  }, [rowRef, empty])

  return { cardW, height, sides }
}

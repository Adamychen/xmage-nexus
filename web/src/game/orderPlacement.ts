import { useLayoutEffect } from 'react'
import { BOARD_PLACED_EVENT, BOARD_RELAYOUT_EVENT } from '../board/layout/relayout'

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** What a target can be picked on, wherever the board draws it (TGT-5, TGT-8). */
const CANDIDATE_SELECTOR = '.targetable'
const SEAT_SELECTOR = '.player-info-bar'
/** What the order never goes below: the own hand, with the costs over it, and the buttons that answer. */
const FLOOR_SELECTOR = '.hand-bar, .hand-card-cost, .hand-row, .game-dock'
/** The wash behind the words, in `em` of the order (`.board-order::before` in GameDock.css). */
const WASH_X = 5.5
const WASH_Y = 0.42
const AIR = 2
/** The size the order keeps is the first one that fits somewhere. */
const SCALES = [1, 0.85, 0.7, 0.55]

function overlap(a: Box, b: Box): number {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
    * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
}

/**
 * PRM-18: where a box goes so that it covers no obstacle, as close as it can to where it was going to
 * be. With no such place, where it covers the least.
 */
export function clearTop(box: Box, limits: { min: number; max: number }, obstacles: readonly Box[]): { top: number; covered: number } {
  const height = box.bottom - box.top
  const last = Math.max(limits.min, limits.max - height)
  const inside = (top: number) => Math.min(last, Math.max(limits.min, top))
  const tops = [box.top, ...obstacles.flatMap((o) => [o.top - height, o.bottom])].map(inside)
  let best = { top: inside(box.top), covered: Infinity }
  for (const top of tops) {
    const at = { ...box, top, bottom: top + height }
    const covered = obstacles.reduce((sum, o) => sum + overlap(at, o), 0)
    const closer = Math.abs(top - box.top) < Math.abs(best.top - box.top)
    if (covered < best.covered || (covered === best.covered && closer)) best = { top, covered }
  }
  return best
}

/** The part of an element that is seen: a band that scrolls cuts the cards at its ends. */
function visibleBox(el: Element, wrap: Element): Box | null {
  const { left, top, right, bottom } = el.getBoundingClientRect()
  const box = { left, top, right, bottom }
  for (let p = el.parentElement; p && p !== wrap; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p)
    if (overflowX === 'visible' && overflowY === 'visible') continue
    const clip = p.getBoundingClientRect()
    box.left = Math.max(box.left, clip.left)
    box.top = Math.max(box.top, clip.top)
    box.right = Math.min(box.right, clip.right)
    box.bottom = Math.min(box.bottom, clip.bottom)
  }
  return box.right > box.left && box.bottom > box.top ? box : null
}

function visibleBoxes(wrap: Element, selector: string): Box[] {
  return Array.from(wrap.querySelectorAll(selector)).flatMap((el) => visibleBox(el, wrap) ?? [])
}

/** The movements under way that end: a card on its way is not yet where it will be picked. */
function arrivals(wrap: Element): Promise<unknown>[] {
  const moving = new Set<Animation>()
  for (const el of wrap.querySelectorAll(CANDIDATE_SELECTOR)) {
    for (let p: Element | null = el; p && p !== wrap; p = p.parentElement) {
      for (const animation of p.getAnimations?.() ?? []) {
        if (animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime)) moving.add(animation)
      }
    }
  }
  return Array.from(moving, (animation) => animation.finished)
}

function place(slot: HTMLElement, wrap: HTMLElement) {
  slot.style.removeProperty('top')
  slot.style.removeProperty('--order-scale')
  const order = slot.querySelector('.board-order')
  if (!order) return
  const candidates = visibleBoxes(wrap, CANDIDATE_SELECTOR)
  if (candidates.length === 0) return
  const area = wrap.getBoundingClientRect()
  const zoom = wrap.offsetHeight > 0 ? area.height / wrap.offsetHeight : 1
  if (!(zoom > 0)) return
  const obstacles = [...candidates, ...visibleBoxes(wrap, SEAT_SELECTOR)]
  const floor = Math.min(area.bottom, ...visibleBoxes(wrap, FLOOR_SELECTOR).map((b) => b.top).filter((top) => top > area.top + area.height / 2))
  const start = slot.getBoundingClientRect().top

  let best = { top: start, covered: Infinity, scale: 1 }
  for (const scale of SCALES) {
    slot.style.setProperty('--order-scale', String(scale))
    const words = order.getBoundingClientRect()
    const em = parseFloat(getComputedStyle(order).fontSize) * zoom
    const above = WASH_Y * em + AIR
    const box = { left: words.left - WASH_X * em, right: words.right + WASH_X * em, top: words.top - above, bottom: words.bottom + above }
    const found = clearTop(box, { min: area.top, max: floor }, obstacles)
    if (found.covered < best.covered) best = { top: start + found.top - box.top, covered: found.covered, scale }
    if (best.covered === 0) break
  }
  slot.style.setProperty('--order-scale', String(best.scale))
  if (best.top !== start) slot.style.top = `${(best.top - area.top) / zoom}px`
}

/**
 * PRM-18: keeps the order off what the player has to choose from. It is measured again whenever the
 * board moves, as the arrows are (BRD-10), and when the words or the candidates change.
 */
export function useOrderPlacement(slot: HTMLElement | null, targets: unknown) {
  useLayoutEffect(() => {
    const wrap = slot?.closest<HTMLElement>('.board-wrap')
    if (!slot || !wrap) return
    let live = true
    const settle = () => {
      place(slot, wrap)
      const moving = slot.childElementCount > 0 ? arrivals(wrap) : []
      if (moving.length > 0) void Promise.allSettled(moving).then(() => { if (live) place(slot, wrap) })
    }
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && wrap.contains(e.target)) place(slot, wrap)
    }
    settle()
    const words = new MutationObserver(settle)
    words.observe(slot, { childList: true, subtree: true, characterData: true })
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(settle)
    size?.observe(wrap)
    window.addEventListener(BOARD_RELAYOUT_EVENT, settle)
    window.addEventListener(BOARD_PLACED_EVENT, settle)
    document.addEventListener('scroll', onScroll, true)
    document.fonts?.addEventListener?.('loadingdone', settle)
    return () => {
      live = false
      words.disconnect()
      size?.disconnect()
      window.removeEventListener(BOARD_RELAYOUT_EVENT, settle)
      window.removeEventListener(BOARD_PLACED_EVENT, settle)
      document.removeEventListener('scroll', onScroll, true)
      document.fonts?.removeEventListener?.('loadingdone', settle)
    }
  }, [slot, targets])
}

import { useLayoutEffect, type RefObject } from 'react'
import { resolveBadgeLayout, type BadgeBox } from './badgeLayout'

type RectOf = (el: HTMLElement) => DOMRect

/**
 * How to measure a mark of the card. The marks move along the card, so on a card that is turned
 * (tapped) a box read from the screen says nothing: its centre is turned back around the centre of
 * the card and its size is the one it has before the turn.
 */
function rectReader(slot: HTMLElement, slotRect: DOMRect): { rectOf: RectOf; card: DOMRect } {
  const transform = getComputedStyle(slot).transform
  const turn = transform && transform !== 'none' && typeof DOMMatrix !== 'undefined' ? new DOMMatrix(transform) : null
  if (!turn || (Math.abs(turn.b) < 0.001 && Math.abs(turn.c) < 0.001)) {
    return { rectOf: (el) => el.getBoundingClientRect(), card: slotRect }
  }
  const back = new DOMMatrix([turn.a, turn.b, turn.c, turn.d, 0, 0]).inverse()
  const cx = slotRect.left + slotRect.width / 2
  const cy = slotRect.top + slotRect.height / 2
  const upright = (x: number, y: number, w: number, h: number) => new DOMRect(cx + x - w / 2, cy + y - h / 2, w, h)
  return {
    rectOf: (el) => {
      const r = el.getBoundingClientRect()
      const p = back.transformPoint({ x: r.left + r.width / 2 - cx, y: r.top + r.height / 2 - cy })
      return upright(p.x, p.y, el.offsetWidth, el.offsetHeight)
    },
    card: upright(0, 0, slot.offsetWidth, slot.offsetHeight),
  }
}

function zoneRect(el: HTMLElement, rectOf: RectOf): DOMRect {
  const kids = [...el.children].filter((c) => c instanceof HTMLElement) as HTMLElement[]
  if (el.dataset.badgeZone !== 'keyword' || kids.length === 0) return rectOf(el)
  const rects = kids.map(rectOf)
  const left = Math.min(...rects.map((r) => r.left))
  const right = Math.max(...rects.map((r) => r.right))
  const top = Math.min(...rects.map((r) => r.top))
  const bottom = Math.max(...rects.map((r) => r.bottom))
  return new DOMRect(left, top, right - left, bottom - top)
}

export function useBadgeLayout(slotRef: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const slot = slotRef.current
    if (!slot) return
    let last = ''
    const run = (force: boolean) => {
      const zones = [...slot.querySelectorAll<HTMLElement>('[data-badge-zone]')].filter((z) => z.offsetWidth > 0 || z.dataset.badgeZone !== 'hint')
      const signature = zones.map((z) => `${z.dataset.badgeZone}:${z.childElementCount}:${z.textContent?.length ?? 0}:${z.className}`).join('|')
      if (!force && signature === last) return
      last = signature
      for (const z of zones) {
        z.style.translate = ''
        z.removeAttribute('data-badge-hidden')
      }
      if (zones.length < 2) return
      const { rectOf, card: slotRect } = rectReader(slot, slot.getBoundingClientRect())
      const mid = slotRect.top + slotRect.height / 2
      const boxes: BadgeBox[] = zones.map((z, i) => {
        const r = zoneRect(z, rectOf)
        return {
          id: String(i),
          zone: z.dataset.badgeZone ?? '',
          edge: (r.top + r.bottom) / 2 < mid ? 'top' : 'bottom',
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
        }
      })
      const { shifts, hidden } = resolveBadgeLayout(boxes, { top: slotRect.top, bottom: slotRect.bottom })
      zones.forEach((z, i) => {
        const dy = shifts.get(String(i)) ?? 0
        if (dy) z.style.translate = `0 ${dy}px`
        if (hidden.has(String(i))) z.setAttribute('data-badge-hidden', 'true')
      })
    }
    run(false)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => run(true))
    observer.observe(slot)
    slot.querySelectorAll('[data-badge-zone]').forEach((z) => observer.observe(z))
    return () => observer.disconnect()
  })
}

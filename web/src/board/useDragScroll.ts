import { useEffect } from 'react'

const DRAG_THRESHOLD_PX = 5

/**
 * useDragScroll provides smooth click-and-drag horizontal panning ("Hand tool")
 * for battlefield card bands, while preserving standard card click interactions.
 * Also converts vertical mouse wheel into horizontal scroll when overflowing.
 */
export function useDragScroll<T extends HTMLElement = HTMLDivElement>(el: T | null) {
  useEffect(() => {
    if (!el) return

    let isDown = false
    let startX = 0
    let initialScrollLeft = 0
    let hasDragged = false
    let clickGuard: ((e: MouseEvent) => void) | null = null
    let clickGuardTimer: ReturnType<typeof setTimeout> | null = null

    const releaseClickGuard = () => {
      if (clickGuardTimer != null) clearTimeout(clickGuardTimer)
      clickGuardTimer = null
      if (clickGuard) window.removeEventListener('click', clickGuard, { capture: true })
      clickGuard = null
    }

    const updateOverflow = () => {
      if (!el) return
      const hasOverflow = el.scrollWidth > el.clientWidth + 2
      el.classList.toggle('has-overflow', hasOverflow)
      // BRD-27: the sides that still have cards out of view, for the fade of the band's mask.
      const left = hasOverflow ? el.scrollLeft : 0
      el.toggleAttribute('data-more-before', left > 2)
      el.toggleAttribute('data-more-after', hasOverflow && left + el.clientWidth < el.scrollWidth - 2)
    }

    updateOverflow()

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateOverflow) : null
    if (ro) ro.observe(el)

    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(updateOverflow) : null
    // The layout engine can regroup a band's lines, and a tap widens a card, at the same band size.
    if (mo) mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-band-overflow', 'data-band-cols', 'data-tapped'] })

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      if (el.scrollWidth <= el.clientWidth + 2) return

      isDown = true
      startX = e.pageX
      initialScrollLeft = el.scrollLeft
      hasDragged = false
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!isDown) return
      const currentX = e.pageX
      const deltaX = currentX - startX

      if (!hasDragged && Math.abs(deltaX) >= DRAG_THRESHOLD_PX) {
        hasDragged = true
        el.classList.add('is-dragging')
      }

      if (hasDragged) {
        e.preventDefault()
        el.scrollLeft = initialScrollLeft - deltaX
      }
    }

    const onPointerUp = () => {
      if (!isDown) return
      isDown = false
      el.classList.remove('is-dragging')

      if (hasDragged) {
        releaseClickGuard()
        clickGuard = (clickEvt: MouseEvent) => {
          clickEvt.stopImmediatePropagation()
          clickEvt.preventDefault()
        }
        window.addEventListener('click', clickGuard, { capture: true, once: true })
        clickGuardTimer = setTimeout(releaseClickGuard, 60)
      }
    }

    const onPointerCancel = () => {
      isDown = false
      hasDragged = false
      el.classList.remove('is-dragging')
    }

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2) return
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault()
        el.scrollLeft += e.deltaY
      }
    }

    el.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('scroll', updateOverflow, { passive: true })

    return () => {
      releaseClickGuard()
      ro?.disconnect()
      mo?.disconnect()
      el.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('scroll', updateOverflow)
    }
  }, [el])
}

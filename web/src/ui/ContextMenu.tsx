import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { menuKeyDown, useMenuFocus } from './anchoredPanel'
import { useEscape } from './useEscape'
import './primitives.css'

const VIEWPORT_MARGIN = 8

export interface MenuPoint {
  x: number
  y: number
}

export default function ContextMenu({ at, label, onClose, children }: { at: MenuPoint; label: string; onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const returnTo = useRef<Element | null>(document.activeElement)
  useEscape(onClose, true)
  useMenuFocus(true, panelRef)

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    const width = panel.offsetWidth
    const height = panel.offsetHeight + (document.querySelector<HTMLElement>('.app-attribution')?.offsetHeight ?? 0)
    panel.style.left = `${Math.max(VIEWPORT_MARGIN, Math.min(at.x, window.innerWidth - width - VIEWPORT_MARGIN))}px`
    panel.style.top = `${Math.max(VIEWPORT_MARGIN, Math.min(at.y, window.innerHeight - height - VIEWPORT_MARGIN))}px`
  }, [at])

  useEffect(() => {
    const origin = returnTo.current
    const onPointerDown = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) onClose()
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', onClose)
      if (origin instanceof HTMLElement && document.contains(origin)) origin.focus({ preventScroll: true })
    }
  }, [onClose])

  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      aria-label={label}
      className="ui-popover ui-popover--fixed ui-menu-panel ui-context-menu"
      onKeyDown={(e) => menuKeyDown(e, panelRef.current, onClose)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={onClose}
    >
      {children}
    </div>,
    document.body,
  )
}

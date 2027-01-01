import { useLayoutEffect, type RefObject } from 'react'

/** Height a standing card needs for the number over its power and toughness, before any keyword. */
const CLASSIC_NEED = 70
/** A compact tile keeps its name on the plate at its foot and starts its keywords higher. */
const COMPACT_NEED = 48
/** The least a keyword badge of the column takes, its gap included. */
const KEYWORD_NEED = 12
const COLUMN = 4

export function hintFits(height: number, keywords: number, compact: boolean): boolean {
  return height >= (compact ? COMPACT_NEED : CLASSIC_NEED) + Math.min(keywords, COLUMN) * KEYWORD_NEED
}

/**
 * BRD-82: a card too short for the number and the keywords over it gives the number up, which the
 * preview still says, and keeps its power and toughness and its keywords.
 */
export function useHintRoom(plateRef: RefObject<HTMLElement | null>, hasHint: boolean, keywords: number, compact: boolean): void {
  useLayoutEffect(() => {
    const slot = plateRef.current?.closest<HTMLElement>('.card-slot')
    if (!slot || !hasHint) return
    const measure = () => {
      const height = slot.offsetHeight
      slot.toggleAttribute('data-hint-short', height > 0 && !hintFits(height, keywords, compact))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(slot)
    return () => {
      observer.disconnect()
      slot.removeAttribute('data-hint-short')
    }
  }, [plateRef, hasHint, keywords, compact])
}

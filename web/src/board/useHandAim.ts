import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { aimedHandCard, handSlotId, readHandFan } from './handAim'

interface PointerAt {
  pointerType?: string
  target: EventTarget | null
  clientX: number
  clientY: number
}

interface HandAimArgs {
  barRef: RefObject<HTMLDivElement | null>
  /** While a card is pressed or dragged it stays the grown one. */
  heldRef: RefObject<unknown>
  /** Changes whenever the slots move, so a still pointer aims again. */
  layoutKey: string
  onGrow: (id: string | null) => void
}

const slotOf = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>('.hand-card-slot') : null)

/** HND-3: which card of the fan is grown. Position decides it, not `:hover`: the grown card covers
 *  the strip of its neighbours, so the browser would keep the pointer on it. */
export function useHandAim({ barRef, heldRef, layoutKey, onGrow }: HandAimArgs) {
  const [grownId, setGrownId] = useState<string | null>(null)
  const grownRef = useRef<string | null>(null)
  const pointRef = useRef<{ x: number; y: number } | null>(null)
  const onGrowRef = useRef(onGrow)
  useEffect(() => {
    onGrowRef.current = onGrow
  })

  const grow = useCallback((id: string | null) => {
    if (id === grownRef.current) return
    grownRef.current = id
    setGrownId(id)
    onGrowRef.current(id)
  }, [])

  const leave = useCallback(() => {
    pointRef.current = null
    if (!heldRef.current) grow(null)
  }, [grow, heldRef])

  const track = useCallback((e: PointerAt) => {
    // A finger picks the card it touches: there is nothing to aim while it is not on the screen.
    if (e.pointerType === 'touch') return leave()
    const slot = slotOf(e.target)
    const bar = barRef.current
    if (!slot || !bar?.contains(slot)) return leave()
    pointRef.current = { x: e.clientX, y: e.clientY }
    if (heldRef.current) return
    const aimed = aimedHandCard(readHandFan(bar), e.clientX, e.clientY)
    if (aimed) grow(aimed)
    else if (handSlotId(slot) !== grownRef.current) grow(null)
  }, [barRef, grow, heldRef, leave])

  /** Aims again from where the pointer already is, after the cards moved under it. */
  const reaim = useCallback(() => {
    const bar = barRef.current
    if (!bar) return grow(null)
    if (grownRef.current === null || heldRef.current) return
    const fan = readHandFan(bar)
    const point = pointRef.current
    const aimed = point && aimedHandCard(fan, point.x, point.y)
    if (aimed) grow(aimed)
    else if (!point || !fan.slots.some((slot) => slot.id === grownRef.current)) grow(null)
  }, [barRef, grow, heldRef])

  useLayoutEffect(reaim, [reaim, layoutKey])

  // A card that leaves the hand under the pointer takes its `pointerleave` with it: whatever the
  // pointer is over next outside the fan is what says it left.
  const active = grownId !== null
  useEffect(() => {
    if (!active) return
    const onElsewhere = (e: Event) => {
      const slot = slotOf(e.target)
      if (!slot || !barRef.current?.contains(slot)) leave()
    }
    document.addEventListener('pointerover', onElsewhere, true)
    return () => document.removeEventListener('pointerover', onElsewhere, true)
  }, [active, barRef, leave])

  return { grownId, grownRef, track, leave, reaim }
}

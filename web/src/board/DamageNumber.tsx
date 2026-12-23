import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { fxDuration, fxEnabled } from './fx'
import { inverseZoom } from '../appearance/zoom'
import { getState } from '../state/state'
import { hitWeight } from './hitWeight'
import { bodySurface } from './overlayRoot'
import './DamageNumber.css'

export const DAMAGE_NUMBER_MS = 700
const MAX_PER_TARGET = 4

export interface DamageNumberItem {
  id: number
  amount: number
  /** Where the hit card stood, when it is no longer there to carry the number. */
  at?: DOMRect
}

/** The numbers of the cards that left the board before their hit landed. */
export const FALLEN = 'fallen'

const EMPTY: DamageNumberItem[] = []
const itemsByTarget = new Map<string, DamageNumberItem[]>()
const listeners = new Set<() => void>()
let counter = 0

function notify(): void {
  listeners.forEach((fn) => fn())
}

export function spawnDamageNumber(targetKey: string, amount: number, at?: DOMRect): void {
  if (amount <= 0 || !fxEnabled()) return
  const item: DamageNumberItem = { id: ++counter, amount, ...(at ? { at } : null) }
  const current = itemsByTarget.get(targetKey) ?? EMPTY
  itemsByTarget.set(targetKey, [...current, item].slice(-MAX_PER_TARGET))
  notify()
}

export function damageNumbersFor(targetKey: string): DamageNumberItem[] {
  return itemsByTarget.get(targetKey) ?? EMPTY
}

export function dismissDamageNumber(targetKey: string, id: number): void {
  const current = itemsByTarget.get(targetKey)
  if (!current?.some((item) => item.id === id)) return
  const next = current.filter((item) => item.id !== id)
  if (next.length === 0) itemsByTarget.delete(targetKey)
  else itemsByTarget.set(targetKey, next)
  notify()
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  return () => {
    listeners.delete(callback)
  }
}

export function useDamageNumbers(targetKey: string): DamageNumberItem[] {
  return useSyncExternalStore(subscribe, () => itemsByTarget.get(targetKey) ?? EMPTY, () => EMPTY)
}

const TOP_SHARE = 0.34

/** Portaled above the particle canvas, which would otherwise hide it, and placed once over its host. */
export function DamageNumber({ amount, at, onDone }: { amount: number; at?: DOMRect; onDone: () => void }) {
  const doneRef = useRef(onDone)
  doneRef.current = onDone
  const markerRef = useRef<HTMLSpanElement>(null)
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const host = at ?? markerRef.current?.parentElement?.getBoundingClientRect()
    if (host) setSpot({ left: host.left + host.width / 2, top: host.top + host.height * TOP_SHARE })
  }, [at])

  useEffect(() => {
    const timer = setTimeout(() => doneRef.current(), fxDuration(DAMAGE_NUMBER_MS))
    return () => clearTimeout(timer)
  }, [])

  const style = spot && ({ ...spot, zoom: inverseZoom(getState().settings.uiScale), '--dmg-scale': 1 + 0.9 * hitWeight(amount) } as CSSProperties)
  return (
    <>
      <span ref={markerRef} hidden />
      {style && createPortal(
        <span className="damage-number" style={style} aria-hidden="true" onAnimationEnd={() => doneRef.current()}>
          {`-${amount}`}
        </span>,
        bodySurface(),
      )}
    </>
  )
}

export function DamageNumbers({ targetKey }: { targetKey: string }) {
  const items = useDamageNumbers(targetKey)
  if (items.length === 0) return null
  return (
    <>
      {items.map((item) => (
        <DamageNumber
          key={item.id}
          amount={item.amount}
          at={item.at}
          onDone={() => dismissDamageNumber(targetKey, item.id)}
        />
      ))}
    </>
  )
}

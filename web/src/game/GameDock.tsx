import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { HandPromptSlotContext } from '../board/BoardShell'
import { useFeedbackFx } from '../board/feedbackFx'
import { useOrderPlacement } from './orderPlacement'
import './GameDock.css'

const DOCK_GAP = 8
const DOCK_FALLBACK = 104
const POOL_AIR = 4
const BOTTOM_RESOURCES_SELECTOR = '.pz-bottom-row .resource-bar'
const BOTTOM_ROW_SELECTOR = '.pz-bottom-row'
const SEAT_COPY_SELECTOR = '.spotlight-copy'

const PromptSlotContext = createContext<HTMLElement | null>(null)

const HandPromptContext = createContext<HTMLElement | null>(null)

/** PRM-18: the slot across the middle of the board, where the order being given is read. */
const OrderPromptContext = createContext<HTMLElement | null>(null)

/** PRM-19: the slot the big action button sits in, which a prompt takes over with its own action. */
const ActionPromptContext = createContext<HTMLElement | null>(null)

/** MNA-12: the slot over the action button the own floating mana is drawn in. */
const PoolSlotContext = createContext<HTMLElement | null>(null)

interface PromptSlotProviderProps {
  value: HTMLElement | null
  /** Slot above the own hand, published by the board through `onHandSlot`. */
  hand?: HTMLElement | null
  onHandSlot?: ((el: HTMLElement | null) => void) | null
  /** PRM-18: slot across the middle of the board, for the order being given. */
  order?: HTMLElement | null
  /** PRM-19: slot of the big action button, when a prompt owns it. */
  actionSlot?: HTMLElement | null
  /** MNA-12: slot of the own pool, when the dock draws it. */
  poolSlot?: HTMLElement | null
  children: ReactNode
}

export function PromptSlotProvider({ value, hand = null, onHandSlot = null, order = null, actionSlot = null, poolSlot = null, children }: PromptSlotProviderProps) {
  return (
    <PromptSlotContext.Provider value={value}>
      <ActionPromptContext.Provider value={actionSlot}>
      <PoolSlotContext.Provider value={poolSlot}>
      <OrderPromptContext.Provider value={order}>
        <HandPromptContext.Provider value={hand}>
          <HandPromptSlotContext.Provider value={onHandSlot}>{children}</HandPromptSlotContext.Provider>
        </HandPromptContext.Provider>
      </OrderPromptContext.Provider>
      </PoolSlotContext.Provider>
      </ActionPromptContext.Provider>
    </PromptSlotContext.Provider>
  )
}

export function DockPrompt({ children }: { children: ReactNode }) {
  const slot = useContext(PromptSlotContext)
  return slot ? createPortal(children, slot) : <>{children}</>
}

/**
 * PRM-18: the order the player is being given, read across the middle of the board instead of in
 * the corner the controls live in. With no board to lay it over (a dialog standing in for the
 * bar), it falls back to the dock, where it is still beside what answers it.
 */
export function OrderPrompt({ children }: { children: ReactNode }) {
  const slot = useContext(OrderPromptContext)
  return slot ? createPortal(children, slot) : <DockPrompt>{children}</DockPrompt>
}

/**
 * PRM-19: the one action a prompt is answered with takes the place of the big button, which has
 * nothing to do while the prompt is open anyway. With no slot (the button is carrying the prompt's
 * action itself, as combat does), it falls back into the bar.
 */
export function PromptAction({ children }: { children: ReactNode }) {
  const slot = useContext(ActionPromptContext)
  return slot ? createPortal(children, slot) : <>{children}</>
}

/**
 * MNA-12: during a payment the prompt's own pool stands where the floating mana already was, so it
 * neither moves nor is drawn twice. With no slot (a phone), it stays in the bar.
 */
export function PoolPrompt({ children }: { children: ReactNode }) {
  const slot = useContext(PoolSlotContext)
  return slot ? createPortal(children, slot) : <>{children}</>
}

/** Prompt about the own hand: floats above the fan when the board publishes
 *  its hand slot, otherwise falls back to the dock. */
export function HandPrompt({ children }: { children: ReactNode }) {
  const slot = useContext(HandPromptContext)
  return slot ? createPortal(children, slot) : <DockPrompt>{children}</DockPrompt>
}

function ownResourceBar(wrap: HTMLElement): HTMLElement | null {
  return Array.from(wrap.querySelectorAll<HTMLElement>(BOTTOM_RESOURCES_SELECTOR)).find((el) => !el.closest(SEAT_COPY_SELECTOR)) ?? null
}

function ownBottomRow(wrap: HTMLElement): HTMLElement | null {
  return Array.from(wrap.querySelectorAll<HTMLElement>(BOTTOM_ROW_SELECTOR)).find((el) => !el.closest(SEAT_COPY_SELECTOR)) ?? null
}

/** At phone width the piles are not always the tallest thing of the row: they can be a strip under the
 *  chip (BRD-36), and the plaques are a row over it (BRD-80). The button stands over all of them. */
function ownResourcesTop(bar: HTMLElement): number {
  const beside = bar.closest(BOTTOM_ROW_SELECTOR)?.querySelectorAll(':scope > .player-info-bar, :scope > .plaque-column.is-row .plaque') ?? []
  return Math.min(...[bar, ...beside].map((el) => el.getBoundingClientRect().top))
}

export function useDockOffset(wrapRef: RefObject<HTMLElement | null>, deps: readonly unknown[]) {
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const measure = () => {
      const bar = ownResourceBar(wrap)
      const wrapRect = wrap.getBoundingClientRect()
      const zoom = wrap.offsetHeight > 0 ? wrapRect.height / wrap.offsetHeight : 1
      const px = bar && zoom > 0
        ? Math.round(Math.max(0, (wrapRect.bottom - ownResourcesTop(bar)) / zoom) + DOCK_GAP)
        : DOCK_FALLBACK
      wrap.style.setProperty('--dock-bottom', `${px}px`)
      const row = ownBottomRow(wrap)
      if (row && zoom > 0) {
        wrap.style.setProperty('--own-bar-offset', `${Math.round(Math.max(0, (wrapRect.bottom - row.getBoundingClientRect().top) / zoom))}px`)
      } else {
        wrap.style.removeProperty('--own-bar-offset')
      }
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(wrap)
    const bar = ownResourceBar(wrap)
    if (bar) observer.observe(bar)
    const row = ownBottomRow(wrap)
    if (row) observer.observe(row)
    return () => observer.disconnect()
  }, deps)
}

/**
 * MNA-12: the board leaves its cards out of the height the hand takes, which is also what keeps them
 * clear of the dock. A short hand takes less than the dock with a pool on top, so while there is mana
 * the board is told how high the pool reaches and its bottom row is at least that tall.
 */
function usePoolReserve(dockRef: RefObject<HTMLElement | null>, hasSlot: boolean) {
  useLayoutEffect(() => {
    const dock = dockRef.current
    const wrap = dock?.closest<HTMLElement>('.board-wrap')
    const slot = dock?.querySelector<HTMLElement>('.game-dock-pool')
    if (!dock || !wrap || !slot || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      const box = wrap.getBoundingClientRect()
      const zoom = wrap.offsetHeight > 0 ? box.height / wrap.offsetHeight : 1
      if (slot.childElementCount === 0 || !(zoom > 0)) {
        wrap.style.removeProperty('--pool-reserve')
        return
      }
      wrap.style.setProperty('--pool-reserve', `${Math.ceil((box.bottom - slot.getBoundingClientRect().top) / zoom) + POOL_AIR}px`)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(wrap)
    observer.observe(dock)
    observer.observe(slot)
    return () => {
      observer.disconnect()
      wrap.style.removeProperty('--pool-reserve')
    }
  }, [dockRef, hasSlot])
}

interface GameDockProps {
  action: ReactNode
  rewind?: ReactNode
  onPromptSlot: (el: HTMLElement | null) => void
  /** MNA-12: the own floating mana, drawn on top of the dock's column. */
  pool?: ReactNode
  /** Publishes the pool's slot. Without it the dock draws no pool. */
  onPoolSlot?: ((el: HTMLElement | null) => void) | null
}

/**
 * PRM-18 / FX-10: the slot the order is read in. It yields the rail while the turn banner is up,
 * which is the one thing that speaks louder, so the two are never on screen together. The banner
 * is read from the FX store and not from the DOM, so the handover is decided, not guessed.
 * `targets` is what the player can choose from, which the order keeps clear of.
 */
export function OrderSlot({ onSlot, targets }: { onSlot: (el: HTMLElement | null) => void; targets?: unknown }) {
  const { banner } = useFeedbackFx()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  useOrderPlacement(slot, targets)
  useLayoutEffect(() => onSlot(slot), [onSlot, slot])
  return (
    <div
      className={`board-order-slot${banner ? ' is-yielding' : ''}`}
      data-testid="board-order-slot"
      data-yielding={banner ? '1' : undefined}
      ref={setSlot}
      role="status"
      aria-live="polite"
    />
  )
}

export default function GameDock({ action, rewind = null, onPromptSlot, pool = null, onPoolSlot = null }: GameDockProps) {
  const dockRef = useRef<HTMLDivElement>(null)
  usePoolReserve(dockRef, onPoolSlot !== null)
  return (
    <div className="game-dock" data-testid="game-dock" ref={dockRef}>
      {/* MNA-12: the slot stays mounted with no mana in it: it is where the mana orbs land and leave. */}
      {onPoolSlot && (
        <div className="game-dock-pool" data-testid="game-dock-pool" data-side="my" ref={onPoolSlot}>
          {pool}
        </div>
      )}
      <div className="game-dock-prompt" ref={onPromptSlot} />
      <div className="game-dock-row">
        {rewind && (
          <div className="game-dock-rewind" data-testid="game-dock-rewind">
            {rewind}
          </div>
        )}
        {action}
      </div>
    </div>
  )
}

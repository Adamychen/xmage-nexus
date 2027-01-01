import { useEffect, useMemo, useRef, useState } from 'react'
import type { CardView } from '../net/types'
import CardSlot from './CardSlot'
import { ManaPip, parseManaSymbols } from '../decks/ArenaManaSymbols'
import {
  computeHandArc,
  computeHandBarSizing,
  computeHandHoverScale,
  computeHandSideReserve,
  fitHandToMainArea,
  handFanSpill,
  computeCostPipLayout,
  computeCostPipSize,
  handLandsGap,
  handRestHeight,
  handRestStripWidth,
  handTrailingRatio,
  type HandSideReserve,
  HAND_ARC_PLAYABLE_RISE_PX,
  HAND_BAR_MAX_CARD_W,
  HAND_BAR_MIN_CARD_W,
  HAND_BAR_PANEL_GAP_PX,
  HAND_BAR_PEEK_RATIO,
  HAND_BAR_REST_OVERLAP_RATIO,
  HAND_CARD_ASPECT,
  HAND_BAR_PADDING_Y,
} from './handSizing'
import { costWithCommanderTax } from './commanders'
import { ownSidePanels, sidePanelsBeside } from './handSidePanels'
import { handSlotId } from './handAim'
import { handDropIndex, moveHandCard, reconcileHandOrder } from './handOrder'
import { useDrawSlide } from './useDrawSlide'
import { useHandAim } from './useHandAim'
import { useSettings } from '../state/store'
import type { HandTrailingCard } from './handCommander'
import './HandBar.css'
import './drawSlide.css'

const HAND_DRAG_THRESHOLD_PX = 8
const NO_TRAILING: HandTrailingCard[] = []
/** BRD-21: the bar's card size feeds the reserve it leaves the board, which feeds the width it
 *  measures itself from, so two answers close together chase each other. The sizes are whole pixels
 *  now (`computeHandBarSizing`), which is what stops the chase without giving the bar a memory of
 *  the path it came by; half a pixel of slack is enough to absorb a rounding of the measurement. */
const CARD_W_HYSTERESIS_PX = 0.5
const RESERVE_HYSTERESIS_PX = 1
import { BOARD_RELAYOUT_EVENT } from './layout/relayout'
import './targetZone.css'

/** Mana cost as bubbles over the card's top edge (split cards show both halves): what casting the
 *  card costs now, so a commander's tax is already in it (BRD-34). Other modifiers are not, because
 *  the server never sends a card's modified cost. They sit at the left of the card, in the strip the
 *  next card leaves uncovered, and a long cost stacks its bubbles to stay inside that strip. */
function HandCardCost({ card, pipSize, stripW, tax = 0 }: { card: CardView; pipSize: number; stripW: number; tax?: number }) {
  if (card.faceDown) return null
  const printed = [...(card.manaCostLeftStr ?? []), ...(card.manaCostRightStr ?? [])].flatMap((s) => (s.includes('{') ? parseManaSymbols(s) : [s]))
  const symbols = costWithCommanderTax(printed, tax)
  if (symbols.length === 0) return null
  const { step } = computeCostPipLayout(stripW, pipSize, symbols.length)
  return (
    <div className="hand-card-cost" aria-hidden="true">
      <div className="hand-card-cost-pips" style={{ '--pip-overlap': `${step - pipSize}px` } as React.CSSProperties}>
        {symbols.map((sym, i) => (
          <ManaPip key={`${sym}-${i}`} symbol={sym} size={pipSize} />
        ))}
      </div>
    </div>
  )
}

interface HandBarProps {
  cards: Record<string, CardView>
  onCardClick?: (id: string) => void
  onHover?: (card: CardView | null, rect?: DOMRect) => void
  playableIds?: Set<string>
  targetIds?: Set<string>
  /** Keeps the whole hand lifted (opening-hand decision). */
  raised?: boolean
  /** Slot above the hand where prompts about the hand (mulligan) are portaled. */
  promptSlotRef?: (el: HTMLElement | null) => void
  /** BRD-32: drawn apart after the fan, like more cards (the own commander, with its tax). */
  trailing?: HandTrailingCard[]
  onTrailingClick?: (id: string) => void
}

export default function HandBar({
  cards,
  onCardClick,
  onHover,
  playableIds = new Set(),
  targetIds = new Set(),
  raised = false,
  promptSlotRef,
  trailing = NO_TRAILING,
  onTrailingClick,
}: HandBarProps) {
  const { showHandCost: showHandCostSetting, cardRender } = useSettings()
  const showHandCost = showHandCostSetting && cardRender !== 'rendered'
  const serverIds = Object.keys(cards)
  const [order, setOrder] = useState<string[]>(serverIds)
  const orderedIds = reconcileHandOrder(order, serverIds)
  const orderedIdsRef = useRef(orderedIds)
  const entries = orderedIds.map((id) => [id, cards[id]] as const)
  const zoneRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ id: string; pointerId: number; startX: number; startY: number; active: boolean } | null>(null)
  const suppressClickRef = useRef(false)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [cardW, setCardW] = useState(HAND_BAR_MAX_CARD_W)
  const [gap, setGap] = useState(0)
  const [sideReserve, setSideReserve] = useState<HandSideReserve>({ left: 0, right: 0 })
  const { grownId, grownRef, track, leave, reaim } = useHandAim({
    barRef: zoneRef,
    heldRef: dragRef,
    layoutKey: [...orderedIds, ...trailing.map((item) => item.id), cardW, gap, sideReserve.left, sideReserve.right].join('|'),
    onGrow: (id) => {
      const card = id === null ? null : (cards[id] ?? trailing.find((item) => item.id === id)?.card ?? null)
      onHover?.(card, card ? zoneRef.current?.getBoundingClientRect() : undefined)
    },
  })
  const drawn = useDrawSlide(zoneRef, serverIds, !raised, { scope: '.board-shell', select: '.resource-bar.my .library-chip, .resource-bar.my .library-stack' })

  useEffect(() => {
    orderedIdsRef.current = orderedIds
  })

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      if (!drag.active) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < HAND_DRAG_THRESHOLD_PX) return
        drag.active = true
        setDraggingId(drag.id)
      }
      const zone = zoneRef.current
      if (!zone) return
      const centers = Array.from(zone.querySelectorAll<HTMLElement>('.hand-card-slot[data-hand-id]'))
        .filter((slot) => slot.dataset.handId !== drag.id)
        .map((slot) => {
          const r = (slot.querySelector('.hand-card') ?? slot).getBoundingClientRect()
          return r.left + r.width / 2
        })
      const current = orderedIdsRef.current
      const next = moveHandCard(current, drag.id, handDropIndex(e.clientX, centers))
      if (next.some((id, i) => id !== current[i])) {
        orderedIdsRef.current = next
        setOrder(next)
      }
    }
    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || e.pointerId !== drag.pointerId) return
      dragRef.current = null
      if (!drag.active) return
      suppressClickRef.current = true
      setDraggingId(null)
      reaim()
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 0)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [reaim])
  const clearRef = useRef<HandSideReserve>({ left: 0, right: 0 })
  const clearPassesRef = useRef(0)
  const panelRectsRef = useRef<DOMRect[]>([])
  const measureRef = useRef<(() => void) | null>(null)
  const [hoverScale, setHoverScale] = useState(1.5)
  const [viewportH, setViewportH] = useState<number | null>(null)
  const arcEntries = useMemo(() => computeHandArc(entries.length, cardW), [entries.length, cardW])
  const restH = handRestHeight(cardW, arcEntries.map((arc) => ({ rot: arc.rot, rise: arc.rise + HAND_ARC_PLAYABLE_RISE_PX })), 0)
  const reserveScopeRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (restH === 0) {
      reserveScopeRef.current?.style.removeProperty('--hand-reserve')
      return
    }
    const el = zoneRef.current
    const scope = el?.closest<HTMLElement>('.board-wrap')
    if (!el || !scope || viewportH === null) return
    reserveScopeRef.current = scope
    const paddingBottom = parseFloat(getComputedStyle(el).paddingBottom) || 0
    const next = Math.ceil(restH + paddingBottom) + handLandsGap(viewportH)
    const prev = parseFloat(scope.style.getPropertyValue('--hand-reserve'))
    if (Number.isFinite(prev) && Math.abs(prev - next) <= RESERVE_HYSTERESIS_PX) return
    scope.style.setProperty('--hand-reserve', `${next}px`)
  }, [restH, viewportH])

  useEffect(() => () => { reserveScopeRef.current?.style.removeProperty('--hand-reserve') }, [])

  useEffect(() => {
    const el = zoneRef.current
    if (!el || entries.length === 0) return
    const host = el.parentElement ?? el
    const scope = el.closest<HTMLElement>('.board-wrap') ?? host

    const measure = () => {
      const hostRect = host.getBoundingClientRect()
      if (hostRect.width <= 0) return
      const barRect = el.getBoundingClientRect()
      const panels = sidePanelsBeside(scope, barRect)
      const dockPanel = panels.map((panel) => panel.dataset.testid === 'game-dock')
      const panelRects = panels.map((panel) => panel.getBoundingClientRect())
      // BRD-6: with a side panel the hand belongs to the board being played on, so its band is the
      // main area and the panel falls outside it instead of eating the fan's width from one side.
      const area = scope.querySelector<HTMLElement>('.spotlight-main')
      const areaRect = area?.getBoundingClientRect()
      const band = areaRect && areaRect.width > 0 ? areaRect : hostRect
      const base = computeHandSideReserve({ left: band.left, right: band.right }, panelRects)
      const spill = handFanSpill(entries.length, HAND_BAR_MAX_CARD_W)
      const trailingSpill = trailing.length > 0 ? Math.ceil(HAND_BAR_MAX_CARD_W * 0.2) : 0
      const outside = { left: Math.max(0, band.left - hostRect.left), right: Math.max(0, hostRect.right - band.right) }
      let reserve = {
        left: outside.left + (base.left > 0 ? base.left + spill + clearRef.current.left : 0),
        right: outside.right + (base.right > 0 ? base.right + (trailing.length > 0 ? trailingSpill : spill) + clearRef.current.right : 0),
      }
      panelRectsRef.current = panelRects
      // BRD-34: at a narrow window with the side panel the piles on one side and the dock on the
      // other ask for more room than the bar has. Bailing out left the bar with the size it starts
      // with, 156 px cards and no reserve at all, and the commander at its end was drawn past the
      // window's edge and under the dock. The dock is the one that must be kept clear, because it
      // takes the clicks and the hover; the piles are a row of half cards the fan may lean over.
      const MIN_BAND_W = HAND_BAR_MIN_CARD_W * 2
      let docked = computeHandSideReserve({ left: band.left, right: band.right }, panelRects.filter((_, i) => dockPanel[i]))
      let availW = hostRect.width - reserve.left - reserve.right
      const pilesKept = base.left > 0 && availW >= MIN_BAND_W
      if (availW < MIN_BAND_W) {
        // The dock keeps its room whatever happens: it takes the clicks and the hover, and a card
        // under it cannot be read or picked. What gives way is the piles row, half cards the fan
        // may lean over, and the cards shrink to what is left.
        reserve.left = outside.left + (docked.left > 0 ? docked.left : 0)
        reserve.right = outside.right + (docked.right > 0 ? docked.right : 0)
        availW = hostRect.width - reserve.left - reserve.right
      }
      if (availW < MIN_BAND_W) {
        docked = { left: 0, right: 0 }
        reserve.left = outside.left
        reserve.right = outside.right
        availW = hostRect.width - reserve.left - reserve.right
      }
      if (availW <= 0) return
      let sizing = computeHandBarSizing(availW, entries.length, handTrailingRatio(trailing.length))
      if (band === areaRect) {
        // HND-2: whatever gave way above, the fan never crosses into the side panel nor over the dock.
        const edge = {
          left: outside.left + Math.max(0, docked.left - HAND_BAR_PANEL_GAP_PX),
          right: outside.right + Math.max(0, docked.right - HAND_BAR_PANEL_GAP_PX),
        }
        const fit = fitHandToMainArea(hostRect.width, reserve, edge, entries.length, { trailingCount: trailing.length, tighten: !pilesKept })
        reserve = fit.reserve
        sizing = fit.sizing
      }
      setSideReserve(reserve)
      setCardW((prev) => (Math.abs(prev - sizing.cardW) < CARD_W_HYSTERESIS_PX ? prev : sizing.cardW))
      setGap(sizing.gap)
      setHoverScale(computeHandHoverScale(sizing.cardW, window.innerHeight))
      setViewportH(window.innerHeight)
    }

    // BRD-21: the clearances the fan adds (below) are a refinement of one layout, not a fact about
    // the hand: carried across a resize they made the board path-dependent, so a window taken to
    // 1000 px and back to 1600 drew narrower bands than it had at 1600. Each new width starts over.
    const remeasure = () => {
      clearRef.current = { left: 0, right: 0 }
      clearPassesRef.current = 0
      measure()
    }

    measureRef.current = measure
    measure()
    window.addEventListener('resize', remeasure)
    // BRD-21: the width the bar fits its cards in comes from the board's own layout, so it measures
    // again as soon as the board has solved. Waiting for a resize or a stray mutation instead left
    // the bar a couple of pixels wide of its size until something else nudged it, after the board
    // had settled.
    window.addEventListener(BOARD_RELAYOUT_EVENT, measure)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(host)
    ownSidePanels(scope).forEach((panel) => ro?.observe(panel))
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(measure)
    mo?.observe(scope, { childList: true })
    return () => {
      window.removeEventListener('resize', remeasure)
      window.removeEventListener(BOARD_RELAYOUT_EVENT, measure)
      ro?.disconnect()
      mo?.disconnect()
    }
  }, [entries.length, trailing.length])

  // BRD-32: the outer cards of the drawn fan (rotation, overlap, the commander's gap) must clear the
  // side panels. Once the fan has settled (its slide lasts 0.25 s) an overlap still measured widens
  // that side's reserve by it, at most a few times per hand.
  useEffect(() => {
    clearRef.current = { left: 0, right: 0 }
    clearPassesRef.current = 0
  }, [entries.length, trailing.length])
  useEffect(() => {
    const el = zoneRef.current
    if (!el || panelRectsRef.current.length === 0 || clearPassesRef.current >= 3) return
    const timer = window.setTimeout(() => {
      const cards = Array.from(el.querySelectorAll<HTMLElement>('.hand-card')).map((c) => c.getBoundingClientRect())
      if (cards.length === 0) return
      const left = Math.min(...cards.map((r) => r.left))
      const right = Math.max(...cards.map((r) => r.right))
      const bar = el.getBoundingClientRect()
      const mid = (bar.left + bar.right) / 2
      let addL = 0
      let addR = 0
      for (const p of panelRectsRef.current) {
        if ((p.left + p.right) / 2 < mid) addL = Math.max(addL, Math.ceil(p.right + HAND_BAR_PANEL_GAP_PX / 2 - left))
        else addR = Math.max(addR, Math.ceil(right + HAND_BAR_PANEL_GAP_PX / 2 - p.left))
      }
      if (addL <= 0 && addR <= 0) return
      clearPassesRef.current += 1
      clearRef.current = { left: clearRef.current.left + Math.max(0, addL), right: clearRef.current.right + Math.max(0, addR) }
      measureRef.current?.()
    }, 320)
    return () => window.clearTimeout(timer)
  }, [cardW, gap, sideReserve])

  if (entries.length === 0 && trailing.length === 0) return null

  const cardH = cardW * HAND_CARD_ASPECT
  const stripW = handRestStripWidth(cardW, gap)
  const pipSize = computeCostPipSize(stripW, cardW)
  const isTargetZone = entries.some(([id]) => targetIds.has(id))

  /** HND-3: the grown card covers others and its own hit area reaches past its picture, so a click
   *  that lands beside the picture is handed to it. A keyboard or scripted click (`detail` 0) names its card. */
  const handToGrown = (e: React.MouseEvent, hand: (card: HTMLElement) => void) => {
    if (e.type === 'click' && suppressClickRef.current) return e.stopPropagation()
    const slot = Array.from(zoneRef.current?.querySelectorAll<HTMLElement>('.hand-card-slot') ?? []).find((el) => handSlotId(el) === grownRef.current)
    const card = slot?.querySelector<HTMLElement>('.hand-card')
    if (!card || card.contains(e.target as Node)) return
    e.stopPropagation()
    e.preventDefault()
    hand(card)
  }

  return (
    <div
      ref={zoneRef}
      className={`hand-bar${raised ? ' is-raised' : ''}${isTargetZone ? ' target-zone' : ''}${draggingId ? ' is-reordering' : ''}${grownId !== null ? ' is-pointed' : ''}`}
      data-testid="hand-bar"
      data-hand-count={entries.length}
      style={
        {
          left: `${sideReserve.left}px`,
          right: `${sideReserve.right}px`,
          '--card-w': `${cardW}px`,
          '--hand-gap': `${gap}px`,
          '--hand-rest-overlap': HAND_BAR_REST_OVERLAP_RATIO,
          '--hover-scale': hoverScale,
          '--sink': `${cardH * HAND_BAR_PEEK_RATIO}px`,
          height: `${cardH * HAND_BAR_PEEK_RATIO + HAND_BAR_PADDING_Y}px`,
        } as React.CSSProperties
      }
      onPointerMove={track}
      onPointerOver={track}
      onPointerLeave={leave}
      onTransitionEnd={(e) => {
        if (e.propertyName === 'margin-left') reaim()
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        track(e)
        const slot = (e.target as Element).closest<HTMLElement>('.hand-card-slot')
        const id = grownRef.current ?? slot?.dataset.handId
        if (!id || !cards[id] || entries.length < 2) return
        dragRef.current = { id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, active: false }
      }}
      onClickCapture={(e) => {
        if (e.detail > 0) handToGrown(e, (card) => card.click())
      }}
      onContextMenuCapture={(e) => {
        const { button, clientX, clientY } = e
        if (button === 2) handToGrown(e, (card) => card.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX, clientY })))
      }}
    >
      {entries.map(([id, card], i) => {
        const arc = arcEntries[i] ?? { rot: 0, rise: 0 }
        const draw = drawn.get(id)
        const isInteractive = playableIds.has(id) || targetIds.has(id)
        const rise = arc.rise + (isInteractive ? HAND_ARC_PLAYABLE_RISE_PX : 0)
        return (
          <div
            key={id}
            className={`hand-card-slot${draggingId === id ? ' is-dragging' : ''}${grownId === id ? ' is-grown' : ''}${draw ? ` draw-${draw}` : ''}`}
            data-hand-id={id}
            style={{ '--rot': `${arc.rot}deg`, '--rise': `${rise}px` } as React.CSSProperties}
            onFocus={onHover ? (e) => onHover(card, e.currentTarget.getBoundingClientRect()) : undefined}
            onBlur={onHover ? () => onHover(null) : undefined}
          >
            <CardSlot
              cardId={id}
              card={card}
              onClick={
                onCardClick
                  ? () => {
                      if (suppressClickRef.current) return
                      onCardClick(id)
                    }
                  : undefined
              }
              isPlayable={playableIds.has(id)}
              isTarget={targetIds.has(id)}
              className="hand-card"
            />
            {showHandCost && <HandCardCost card={card} pipSize={pipSize} stripW={stripW} />}
          </div>
        )
      })}
      {trailing.map((item, i) => (
        <div
          key={item.id}
          className={`hand-card-slot hand-trailing${i === 0 ? ' is-first' : ''}${grownId === item.id ? ' is-grown' : ''}`}
          data-testid="hand-trailing"
          data-trailing-id={item.id}
          style={{ '--rot': '0deg', '--rise': `${playableIds.has(item.id) ? HAND_ARC_PLAYABLE_RISE_PX : 0}px` } as React.CSSProperties}
        >
          <CardSlot
            cardId={item.id}
            card={item.card}
            onClick={onTrailingClick ? () => onTrailingClick(item.id) : undefined}
            isPlayable={playableIds.has(item.id)}
            isTarget={targetIds.has(item.id)}
            className="hand-card hand-trailing-card"
          />
          {showHandCost && <HandCardCost card={item.card} pipSize={pipSize} stripW={cardW} tax={item.tax} />}
        </div>
      ))}
      {promptSlotRef && <div className="hand-bar-prompt" ref={promptSlotRef} />}
    </div>
  )
}

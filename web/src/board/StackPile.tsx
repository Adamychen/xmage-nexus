import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { spreadLayout } from './stackSpread'
import { PILE_FAN_MAX } from './stackGroups'
import { BOARD_RELAYOUT_EVENT } from './layout/relayout'
import { useTranslation } from '../i18n'
import Icon from '../ui/Icon'

const SPREAD_GAP = 6
const BAND_EDGE = 4
const SPREAD_SETTLE_MS = 250

function pileItems(pile: HTMLElement): HTMLElement[] {
  return (Array.from(pile.children) as HTMLElement[]).filter((c) => !c.classList.contains('stack-group-badge'))
}

function spread(pile: HTMLElement): void {
  const band = pile.parentElement
  const pileRect = pile.getBoundingClientRect()
  if (!band || pile.offsetWidth === 0) return
  const scale = pileRect.width / pile.offsetWidth || 1
  const items = pileItems(pile)
  const collapsed = items.map((el) => {
    const r = el.getBoundingClientRect()
    const current = parseFloat(getComputedStyle(el).left) || 0
    return { left: r.left - current * scale, width: r.width }
  })
  const bandRect = band.getBoundingClientRect()
  const edge = BAND_EDGE * scale
  const after = followers(pile)
  const restRight = after.reduce(
    (right, el) => Math.max(right, el.getBoundingClientRect().right - (parseFloat(getComputedStyle(el).left) || 0) * scale),
    pileRect.right,
  )
  const contained = band.hasAttribute('data-band-overflow')
  const limit = contained ? bandRect.right : fanLimit(band, bandRect)
  const floor = contained ? bandRect.left : fanFloor(pile, band, bandRect)
  const room = Math.max(0, limit - edge - restRight)
  const layout = spreadLayout(collapsed, SPREAD_GAP * scale, pileRect.right + room, floor + edge)
  items.forEach((el, i) => el.style.setProperty('--spread-x', `${layout.dx[i] / scale}px`))
  pile.style.setProperty('--spread-l', `${(layout.stripLeft - pileRect.left) / scale}px`)
  pile.style.setProperty('--spread-w', `${layout.stripWidth / scale}px`)
  const push = Math.max(0, layout.stripLeft + layout.stripWidth - pileRect.right) / scale
  for (const el of after) {
    el.dataset.spreadPushed = ''
    el.style.setProperty('--spread-push', `${push}px`)
  }
  pile.dataset.spread = ''
}

function fanLimit(band: HTMLElement, bandRect: DOMRect): number {
  const next = band.nextElementSibling as HTMLElement | null
  if (!next) return bandRect.right
  const left = next.getBoundingClientRect().left
  return left > bandRect.right ? left : bandRect.right
}

function fanFloor(pile: HTMLElement, band: HTMLElement, bandRect: DOMRect): number {
  const before = pile.previousElementSibling as HTMLElement | null
  if (before) return before.getBoundingClientRect().right
  const prev = band.previousElementSibling as HTMLElement | null
  if (!prev) return Math.min(bandRect.left, band.parentElement?.getBoundingClientRect().left ?? bandRect.left)
  const items = Array.from(prev.children) as HTMLElement[]
  const prevRect = prev.getBoundingClientRect()
  const contentRight = items.reduce((right, el) => Math.max(right, el.getBoundingClientRect().right), prevRect.left)
  return Math.min(bandRect.left, contentRight)
}

function announceRelayout(): void {
  window.dispatchEvent(new Event(BOARD_RELAYOUT_EVENT))
}

function announceSettledRelayout(): void {
  announceRelayout()
  setTimeout(announceRelayout, SPREAD_SETTLE_MS)
}

function followers(pile: HTMLElement): HTMLElement[] {
  const out: HTMLElement[] = []
  for (let el = pile.nextElementSibling; el; el = el.nextElementSibling) out.push(el as HTMLElement)
  return out
}

function unpush(pile: HTMLElement): void {
  for (const el of followers(pile)) {
    delete el.dataset.spreadPushed
    el.style.removeProperty('--spread-push')
  }
}

function collapse(pile: HTMLElement): void {
  delete pile.dataset.spread
  unpush(pile)
}

function leave(pile: HTMLElement): boolean {
  if (pile.dataset.spread === undefined) return false
  collapse(pile)
  announceSettledRelayout()
  return true
}

interface StackPileProps {
  className: string
  name: string
  count: number
  cardIds: string[]
  landName?: string
  fanDelayMs?: number
  /** BRD-20: the pile fans out only from its count badge (land piles), never on hover. */
  fanOnBadge?: boolean
  onFanChange?: (fanned: boolean) => void
  /** CMB-15: with a combat selection open the pile is a button that takes one copy out of it per
   *  click. While it is set the pile does not fan: the pile itself is what the player is aiming at. */
  onPick?: () => void
  /** TGT-13: which half of a pile under a target question this is. Its cards keep the pointer, so the
   *  top one still shows its preview, and the click they let through is the pile's. */
  pick?: 'source' | 'chosen'
  style?: CSSProperties
  children: ReactNode
}

/**
 * Pile of identical permanents that fans out on hover as an overlay: the pile
 * keeps its collapsed footprint (nothing else in the band moves or re-fits) and
 * an invisible strip covers the fanned cards, so the hover area only grows
 * while spread and cannot flip back and forth under a still pointer. The
 * permanents after the pile are shifted aside (visually only) by however far
 * the fan reaches past the pile, so a mana rock beside a land pile is never
 * covered.
 */
export default function StackPile({ className, name, count, cardIds, landName, fanDelayMs = 0, fanOnBadge = false, onFanChange, onPick, pick, style, children }: StackPileProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const fanTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const cardKey = cardIds.join('|')

  const cancelFan = useCallback(() => {
    if (fanTimer.current !== null) clearTimeout(fanTimer.current)
    fanTimer.current = null
  }, [])

  const onFanChangeRef = useRef(onFanChange)
  useLayoutEffect(() => {
    onFanChangeRef.current = onFanChange
  })

  const pointerWatch = useRef<((e: PointerEvent) => void) | null>(null)
  const stopWatching = useCallback(() => {
    if (pointerWatch.current) document.removeEventListener('pointermove', pointerWatch.current)
    pointerWatch.current = null
  }, [])

  const close = useCallback(
    (pile: HTMLElement) => {
      cancelFan()
      stopWatching()
      setOpen(false)
      if (leave(pile)) onFanChangeRef.current?.(false)
    },
    [cancelFan, stopWatching],
  )

  const fan = useCallback(
    (pile: HTMLElement) => {
      cancelFan()
      // BRD-20: a pile of dozens cannot be fanned into readable cards, so it stays closed; the
      // copies the game asks the player to pick are taken from the closed pile (CMB-15, TGT-13).
      if (count > PILE_FAN_MAX) return
      spread(pile)
      setOpen(true)
      announceSettledRelayout()
      onFanChangeRef.current?.(true)
      stopWatching()
      const watch = (e: PointerEvent) => {
        if (!(e.target instanceof Node) || !pile.contains(e.target)) close(pile)
      }
      pointerWatch.current = watch
      document.addEventListener('pointermove', watch)
    },
    [cancelFan, close, count, stopWatching],
  )

  useEffect(() => () => {
    cancelFan()
    stopWatching()
  }, [cancelFan, stopWatching])

  const refresh = useCallback(() => {
    const pile = ref.current
    if (pile && pile.dataset.spread !== undefined) spread(pile)
  }, [])

  useLayoutEffect(() => refresh(), [refresh, cardKey])

  useLayoutEffect(() => {
    if (pick && ref.current) close(ref.current)
  }, [pick, close])

  useEffect(() => {
    window.addEventListener(BOARD_RELAYOUT_EVENT, refresh)
    window.addEventListener('resize', refresh)
    return () => {
      window.removeEventListener(BOARD_RELAYOUT_EVENT, refresh)
      window.removeEventListener('resize', refresh)
    }
  }, [refresh])

  return (
    <div
      ref={ref}
      className={className}
      style={style}
      data-stack-name={name}
      data-count={count}
      data-land-name={landName}
      title={`${name} (×${count})`}
      data-picking={onPick ? '' : undefined}
      data-pick={pick}
      onClick={onPick ? (e) => {
        e.stopPropagation()
        onPick()
      } : undefined}
      onPointerEnter={(e) => {
        if (fanOnBadge || onPick) return
        const pile = e.currentTarget
        cancelFan()
        if (fanDelayMs > 0 && e.pointerType === 'mouse') {
          fanTimer.current = setTimeout(() => fan(pile), fanDelayMs)
        } else {
          fan(pile)
        }
      }}
      onPointerLeave={(e) => close(e.currentTarget)}
      onMouseLeave={(e) => close(e.currentTarget)}
      role={onPick ? 'button' : undefined}
      tabIndex={onPick ? 0 : undefined}
      aria-pressed={pick ? pick === 'chosen' : undefined}
      onKeyDown={onPick ? (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        if (pick && e.repeat) return
        onPick()
      } : undefined}
    >
      {children}
      {fanOnBadge && !pick && count <= PILE_FAN_MAX ? (
        <button
          type="button"
          className="stack-group-badge land-group-badge is-toggle"
          aria-label={t('board', 'pile_fan_toggle', { count, name })}
          aria-expanded={open}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            const pile = ref.current
            if (!pile) return
            if (pile.dataset.spread !== undefined) close(pile)
            else fan(pile)
          }}
        >
          ×{count}
        </button>
      ) : (
        <span className="stack-group-badge land-group-badge">
          {pick === 'chosen' && <Icon name="check" size={10} />}×{count}
        </span>
      )}
    </div>
  )
}

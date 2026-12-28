import { useCallback, useLayoutEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import type { PlayerView } from '../net/types'
import { useChangeFlag } from '../game/useChangeFlag'
import { useTranslation } from '../i18n'
import PlaqueDetail from './PlaqueDetail'
import PlaqueFace, { PlaqueCountFace } from './PlaqueFace'
import { plaqueStatus, plaqueTitle } from './plaqueText'
import type { Plaque } from './plaques'
import './PlaqueColumn.css'

const NONE: ReadonlySet<string> = new Set()
/** The entry that stands for every plaque: the "+N" of a full column, the count of a phone seat. */
const ALL = 'all'

interface PlaqueColumnProps {
  player: PlayerView
  plaques: readonly Plaque[]
  /** `column` at the left of a board, `row` over the own chip on a phone, `single` beside a photo. */
  variant: 'column' | 'row' | 'single'
  onCardClick?: (id: string) => void
  playableIds?: ReadonlySet<string>
  targetIds?: ReadonlySet<string>
}

interface Reading {
  /** The entry the detail hangs from. */
  from: string
  anchor: HTMLElement
  shown: string | null
  pinned: boolean
}

/** How many plaques of one size fit in a line; all of them while it has not been measured. */
export function plaquesThatFit(room: number, plaque: number, gap: number): number {
  return room > 0 && plaque > 0 ? Math.max(1, Math.floor((room + gap) / (plaque + gap))) : Number.POSITIVE_INFINITY
}

function useCapacity(variant: PlaqueColumnProps['variant']) {
  const ref = useRef<HTMLDivElement>(null)
  const [capacity, setCapacity] = useState(Number.POSITIVE_INFINITY)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || variant === 'single') {
      setCapacity(Number.POSITIVE_INFINITY)
      return
    }
    const measure = () => {
      const plaque = el.firstElementChild as HTMLElement | null
      const gap = parseFloat(getComputedStyle(el).rowGap) || 0
      setCapacity(variant === 'row' ? plaquesThatFit(el.clientWidth, plaque?.offsetWidth ?? 0, gap) : plaquesThatFit(el.clientHeight, plaque?.offsetHeight ?? 0, gap))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [variant])
  return { ref, capacity }
}

/**
 * BRD-78: the emblems and the mechanics a player has in play, as plaques at the left edge of their
 * own board. BRD-79: pointing at one reads it, a click or a right click keeps it open.
 */
export default function PlaqueColumn({ player, plaques, variant, onCardClick, playableIds = NONE, targetIds = NONE }: PlaqueColumnProps) {
  const { t } = useTranslation()
  const { ref, capacity } = useCapacity(variant)
  const [reading, setReading] = useState<Reading | null>(null)
  const night = plaques.find((p) => p.kind === 'daynight')?.night ?? null
  const [turning] = useChangeFlag(night, 1000)
  const close = useCallback(() => setReading(null), [])

  if (plaques.length === 0) return null

  const single = variant === 'single'
  const fits = plaques.length <= capacity
  const drawn = single ? (plaques.length === 1 ? plaques : []) : fits ? plaques : plaques.slice(0, capacity - 1)
  const hidden = plaques.length - drawn.length

  const entry = (from: string, props: Record<string, unknown>, label: string, face: ReactNode, onPick?: () => void) => {
    const shown = from === ALL ? null : from
    const read = (e: { currentTarget: HTMLElement }, pinned: boolean) => setReading({ from, anchor: e.currentTarget, shown, pinned })
    const isOpen = reading?.from === from
    return (
      <button
        key={from}
        type="button"
        aria-label={label}
        aria-expanded={isOpen}
        onPointerEnter={(e: PointerEvent<HTMLElement>) => { if (e.pointerType !== 'touch' && !reading?.pinned) read(e, false) }}
        onPointerLeave={() => { if (isOpen && !reading.pinned) close() }}
        onFocus={(e: FocusEvent<HTMLElement>) => { if (!reading?.pinned && e.currentTarget.matches(':focus-visible')) read(e, false) }}
        onBlur={() => { if (isOpen && !reading.pinned) close() }}
        onClick={(e: MouseEvent<HTMLElement>) => {
          e.stopPropagation()
          if (onPick) {
            close()
            onPick()
          } else if (isOpen && reading.pinned) close()
          else read(e, true)
        }}
        onContextMenu={(e: MouseEvent<HTMLElement>) => {
          e.preventDefault()
          e.stopPropagation()
          read(e, true)
        }}
        {...props}
      >
        {face}
      </button>
    )
  }

  const shown = reading?.shown != null ? plaques.find((p) => p.key === reading.shown) ?? null : null
  const gone = reading != null && (!reading.anchor.isConnected || (reading.shown != null && !shown))
  return (
    <div
      ref={ref}
      className={`plaque-column is-${variant}`}
      role="group"
      aria-label={`${t('game', 'mechanics_title')}: ${player.name}`}
      data-testid="plaque-column"
    >
      {drawn.map((plaque) => {
        const wanted = plaque.ids.find((id) => targetIds.has(id) || playableIds.has(id))
        const status = plaqueStatus(plaque, t)
        const target = plaque.ids.some((id) => targetIds.has(id))
        return entry(
          plaque.key,
          {
            className: `plaque${target ? ' is-target' : wanted ? ' is-playable' : ''}${plaque.kind === 'daynight' && turning ? ' is-turning' : ''}`,
            'data-plaque': plaque.kind,
            'data-level': plaque.level,
            'data-count': plaque.count > 1 ? plaque.count : undefined,
            'data-card-id': plaque.ids[0],
            'data-plaque-ids': plaque.ids.join(' ') || undefined,
          },
          status ? `${plaqueTitle(plaque, t)}. ${status}` : plaqueTitle(plaque, t),
          <PlaqueFace plaque={plaque} />,
          wanted && onCardClick ? () => onCardClick(wanted) : undefined,
        )
      })}
      {hidden > 0 && entry(
        ALL,
        { className: 'plaque', 'data-plaque': 'more', 'data-count': hidden },
        `${t('game', 'mechanics_title')} (${plaques.length})`,
        <PlaqueCountFace label={single ? String(hidden) : `+${hidden}`} />,
      )}
      {reading && !gone && (
        <PlaqueDetail
          anchor={reading.anchor}
          player={player}
          plaques={plaques}
          shown={shown}
          fromList={reading.from === ALL}
          onShow={(key) => setReading({ ...reading, shown: key, pinned: true })}
          pinned={reading.pinned}
          onClose={close}
        />
      )}
    </div>
  )
}

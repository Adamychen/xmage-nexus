import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PlayerView } from '../net/types'
import { inverseZoom } from '../appearance/zoom'
import { useCardImageUrl } from '../cards/useCardImageUrl'
import DungeonMap from '../game/DungeonMap'
import FormattedText from '../game/FormattedText'
import { RING_MAX_LEVEL } from '../game/mechanicsState'
import { useTranslation } from '../i18n'
import type { CategoryT } from '../i18n/types'
import { useStore } from '../state/store'
import Icon from '../ui/Icon'
import IconButton from '../ui/IconButton'
import { useEscape } from '../ui/useEscape'
import { bodySurface } from './overlayRoot'
import PlaqueFace from './PlaqueFace'
import { placePlaqueDetail } from './plaquePlacement'
import { plaqueGloss, plaqueStatus, plaqueTitle } from './plaqueText'
import type { Plaque } from './plaques'
import './PlaqueDetail.css'

const FALLBACK_ROOMS = ['dungeon_fallback_1', 'dungeon_fallback_2', 'dungeon_fallback_3'] as const

function ringLevels(t: CategoryT<'game'>) {
  return [
    { title: t('game', 'ring_level_1_title'), rule: t('game', 'ring_level_1_rule') },
    { title: t('game', 'ring_level_2_title'), rule: t('game', 'ring_level_2_rule') },
    { title: t('game', 'ring_level_3_title'), rule: t('game', 'ring_level_3_rule') },
    { title: t('game', 'ring_level_4_title'), rule: t('game', 'ring_level_4_rule') },
  ].slice(0, RING_MAX_LEVEL)
}

function RingBody({ plaque }: { plaque: Plaque }) {
  const { t } = useTranslation()
  const level = plaque.level ?? 1
  return (
    <>
      <p className="plaque-bearer">
        <span className="plaque-bearer-label">{t('game', 'mechanics_ring_bearer')}</span> {plaque.bearer ?? t('game', 'mech_ring_no_bearer')}
      </p>
      <ol className="ring-levels-list">
        {ringLevels(t).map((item, i) => (
          <li
            key={i}
            className={`ring-level-card ${i < level ? 'unlocked' : 'locked'}${i + 1 === level ? ' current' : ''}`}
            aria-current={i + 1 === level || undefined}
          >
            <span className="level-title"><span className="level-num">{i + 1}.</span> {item.title}</span>
            <p className="level-rule">{item.rule}</p>
          </li>
        ))}
      </ol>
    </>
  )
}

function DungeonBody({ plaque }: { plaque: Plaque }) {
  const { t } = useTranslation()
  const dungeon = plaque.dungeon
  if (dungeon?.graph) return <DungeonMap graph={dungeon.graph} visited={dungeon.visited} />
  return (
    <div className="dungeon-rooms-flow">
      {FALLBACK_ROOMS.map((key, i) => (
        <div key={key} className={`dungeon-room-node${i === 0 ? ' active-room' : ''}`}>
          <span className="room-step">#{i + 1}</span>
          <span className="room-name">{t('game', key)}</span>
        </div>
      ))}
    </div>
  )
}

/** A designation the client has no words for shows its own card. */
function CardBody({ plaque }: { plaque: Plaque }) {
  const url = useCardImageUrl(plaque.art)
  return url ? <img className="plaque-detail-card" src={url} alt={plaque.name} /> : null
}

function PlaqueBody({ plaque }: { plaque: Plaque }) {
  const { t } = useTranslation()
  const gloss = plaqueGloss(plaque, t)
  if (plaque.kind === 'ring') return <RingBody plaque={plaque} />
  if (plaque.kind === 'dungeon') return <><DungeonBody plaque={plaque} /><p className="plaque-rule is-gloss">{gloss}</p></>
  if (!gloss && plaque.rules.length === 0) return <CardBody plaque={plaque} />
  return (
    <>
      {plaque.rules.map((rule, i) => <p key={i} className="plaque-rule"><FormattedText text={rule} /></p>)}
      {gloss && <p className={`plaque-rule${plaque.rules.length > 0 ? ' is-gloss' : ''}`}>{gloss}</p>}
    </>
  )
}

interface PlaqueDetailProps {
  anchor: HTMLElement
  player: PlayerView
  plaques: readonly Plaque[]
  /** The plaque being read; null for the list of them all. */
  shown: Plaque | null
  /** Opened from the list, so there is a list to go back to. */
  fromList: boolean
  onShow: (key: string | null) => void
  pinned: boolean
  onClose: () => void
}

/** BRD-79: what a plaque means, read beside it. The same frame for every kind. */
export default function PlaqueDetail({ anchor, player, plaques, shown, fromList, onShow, pinned, onClose }: PlaqueDetailProps) {
  const { t } = useTranslation()
  const uiScale = useStore((s) => s.settings.uiScale)
  const panelRef = useRef<HTMLDivElement>(null)
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null)
  useEscape(onClose, pinned)

  const place = useCallback(() => {
    const panel = panelRef.current
    if (!panel) return
    const { width, height } = panel.getBoundingClientRect()
    const next = placePlaqueDetail(anchor.getBoundingClientRect(), { width, height }, { width: window.innerWidth, height: window.innerHeight })
    setSpot((prev) => (prev && prev.left === next.left && prev.top === next.top ? prev : next))
  }, [anchor])
  useLayoutEffect(place)
  useEffect(() => {
    window.addEventListener('resize', place)
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(place)
    if (panelRef.current) ro?.observe(panelRef.current)
    return () => {
      window.removeEventListener('resize', place)
      ro?.disconnect()
    }
  }, [place])

  useEffect(() => {
    if (!pinned) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (!panelRef.current?.contains(target) && !anchor.contains(target)) onClose()
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    return () => window.removeEventListener('pointerdown', onPointerDown, true)
  }, [pinned, anchor, onClose])

  const title = shown ? plaqueTitle(shown, t) : t('game', 'mechanics_title')
  const status = shown ? plaqueStatus(shown, t) : ''
  const forTheTable = shown?.kind === 'daynight' || shown?.kind === 'plane'
  const body: ReactNode = shown ? (
    <PlaqueBody plaque={shown} />
  ) : (
    <ul className="plaque-list">
      {plaques.map((plaque) => {
        const more = plaqueStatus(plaque, t)
        return (
          <li key={plaque.key}>
            <button type="button" className="plaque-list-row" onClick={() => onShow(plaque.key)}>
              <PlaqueFace plaque={plaque} />
              <span className="plaque-list-name">{plaqueTitle(plaque, t)}</span>
              {more && <span className="plaque-list-status">{more}</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )

  // The wrapper undoes the page's zoom, because the plaque was measured in screen pixels, and the
  // panel takes it back, so its text keeps the size the player chose.
  return createPortal(
    <div
      ref={panelRef}
      className={`plaque-detail${pinned ? ' is-pinned' : ''}`}
      role={pinned ? 'dialog' : 'tooltip'}
      aria-label={title}
      data-testid="plaque-detail"
      data-detail={shown?.kind ?? 'list'}
      style={{ left: spot?.left ?? 0, top: spot?.top ?? 0, visibility: spot ? undefined : 'hidden', zoom: inverseZoom(uiScale) } as CSSProperties}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <div className="plaque-detail-panel" style={{ zoom: uiScale, '--detail-zoom': uiScale } as CSSProperties}>
        <header className="plaque-detail-head">
          {fromList && shown && (
            <IconButton icon="chevronLeft" size="sm" variant="ghost" label={t('game', 'mechanics_title')} onClick={() => onShow(null)} />
          )}
          <span className="plaque-detail-title">{title}</span>
          {status && <span className="plaque-detail-status">{status}</span>}
          {!forTheTable && <span className="plaque-detail-owner"><Icon name="user" size={11} /> {player.name}</span>}
        </header>
        <div className="plaque-detail-body">{body}</div>
      </div>
    </div>,
    bodySurface(),
  )
}

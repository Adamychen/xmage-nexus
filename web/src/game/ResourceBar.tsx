import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { CardView, PermanentView, PlayerView } from '../net/types'
import PileOverlay from '../board/PileOverlay'
import CrossZoneOverlay from '../board/CrossZoneOverlay'
import { crossZoneCounts } from '../board/crossZone'
import type { CrossZonePlayable } from '../board/crossZone'
import { cardsContainTarget, EMPTY_TARGET_IDS, EMPTY_TARGET_ZONES, type TargetZoneKind } from '../board/targetZones'
import CardSlot from '../board/CardSlot'
import { CountFlash, useCountFlash } from './useCountFlash'
import Icon from '../ui/Icon'
import Button from '../ui/Button'
import { useTranslation } from '../i18n'
import { useLibraryRunOut } from './libraryRunOut'
import ManaPoolView, { type ManaPoolKey } from './ManaPoolView'
import ManaUndoButton from './ManaUndoButton'
import { useNarrowScreen } from './useNarrowScreen'
import { useStore } from '../state/store'
import { sendPlayerManaType } from '../net/commands'
import { manaTypeOf } from './manaPayment'
import { payByHand } from './smartManaRun'
import { useSleeveFor } from '../appearance/useSleeve'
import { useTopCardPeek, visibleTopCardPeek } from './topCardPeek'
import './ResourceBar.css'
import '../board/targetZone.css'

type PileKind = 'graveyard' | 'exile' | 'library'

interface ResourceBarProps {
  player: PlayerView
  side: 'opp' | 'my'
  compact?: boolean
  micro?: boolean
  stats?: boolean
  poolOnly?: boolean
  pileCards?: boolean
  pileLabels?: boolean
  poolSize?: number
  noPiles?: boolean
  crossZonePlayables?: CrossZonePlayable[]
  onPlayCrossZone?: (id: string) => void
  onCardHover?: (card: CardView | PermanentView | null, rect?: DOMRect) => void
  targetIds?: Set<string>
  targetZone?: TargetZoneKind | null
  targetZones?: ReadonlySet<TargetZoneKind>
  onTargetClick?: (id: string) => void
}

function extractCards(cardsView: unknown): CardView[] {
  if (!cardsView || typeof cardsView !== 'object') return []
  if (Array.isArray(cardsView)) return cardsView.filter(Boolean) as CardView[]
  return Object.values(cardsView).filter(Boolean) as CardView[]
}

function SleeveBack({ sleeve }: { sleeve: ReturnType<typeof useSleeveFor> }) {
  return sleeve.kind === 'css' ? (
    <div className="stack-back-img sleeve-css-back" style={{ background: sleeve.css }} data-sleeve-id={sleeve.id}>
      <span className="sleeve-emblem" style={{ color: sleeve.accent }}>{sleeve.emblem}</span>
    </div>
  ) : (
    <img className="stack-back-img" src={sleeve.imageUrl} alt="" draggable={false} data-sleeve-id={sleeve.id} />
  )
}

export default function ResourceBar({
  player,
  side,
  compact = false,
  micro: microProp = false,
  stats = false,
  poolOnly = false,
  pileCards = false,
  pileLabels = false,
  poolSize = 14,
  noPiles = false,
  crossZonePlayables,
  onPlayCrossZone,
  onCardHover,
  targetIds,
  targetZone = null,
  targetZones = EMPTY_TARGET_ZONES,
  onTargetClick,
}: ResourceBarProps) {
  const { t } = useTranslation()
  const narrow = useNarrowScreen()
  const micro = microProp || stats
  const [openPile, setOpenPile] = useState<'graveyard' | 'exile' | 'crosszone' | 'library' | null>(null)
  const gameId = useStore((s) => s.gameId)
  const librarySleeve = useSleeveFor(player.playerId)
  const pool = player.manaPool ?? {}
  const canPayMana = side === 'my' && !!gameId
  const manaPromptOpen = useStore((s) => s.feedback?.mode === 'mana')
  const playableIds = useStore((s) => s.playableIds)
  const topCardPeek = useTopCardPeek()
  const peekedCard = side === 'my' ? visibleTopCardPeek(topCardPeek, player) : null
  const peekId = peekedCard?.id && peekedCard.id !== player.topCard?.id ? peekedCard.id : null
  const peekCard = peekId ? peekedCard : null
  const peekName = peekCard?.name && peekCard.name !== '?' ? peekCard.name : null
  const peekPlayable = !!peekId && !!onPlayCrossZone && (playableIds ?? []).includes(peekId)
  const peekSlot = peekCard ? (
    <div
      className="library-peek"
      data-testid="library-peek"
      title={peekName ? t('game', 'top_card_peek', { name: peekName }) : t('game', 'top_card_peek_anon')}
    >
      <CardSlot
        cardId={peekId ?? undefined}
        card={peekCard}
        className="library-peek-card"
        isPlayable={peekPlayable}
        onClick={peekPlayable && peekId ? () => onPlayCrossZone?.(peekId) : undefined}
        onHover={onCardHover}
      />
      <span className="top-card-badge">
        <Icon name="eye" size={micro ? 10 : 12} />
      </span>
    </div>
  ) : null
  const payMana = (key: ManaPoolKey) => {
    const manaType = manaTypeOf(key)
    if (!gameId || !manaType) return
    if (manaPromptOpen) payByHand()
    void sendPlayerManaType(gameId, player.playerId, manaType)
  }

  const libraryCount = player.libraryCount ?? 0
  const libraryTitle = player.topCard
    ? `${t('game', 'pile_library')}: ${player.libraryCount} (${player.topCard.name})`
    : `${t('game', 'pile_library')}: ${player.libraryCount}`

  const graveyardCards = useMemo(() => extractCards(player.graveyard), [player.graveyard])
  const graveyardCount = graveyardCards.length
  const topGraveyardCard = useMemo(() => (graveyardCards.length > 0 ? graveyardCards[graveyardCards.length - 1] : null), [graveyardCards])
  const graveyardTitle = topGraveyardCard
    ? `${t('game', 'pile_graveyard')}: ${graveyardCount} (${topGraveyardCard.name || topGraveyardCard.displayName})`
    : `${t('game', 'pile_graveyard')}: 0`

  const exileCards = useMemo(() => extractCards(player.exile), [player.exile])
  const exileCount = exileCards.length
  const topExileCard = useMemo(() => (exileCards.length > 0 ? exileCards[exileCards.length - 1] : null), [exileCards])
  const exileTitle = topExileCard
    ? `${t('game', 'pile_exile')}: ${exileCount} (${topExileCard.name || topExileCard.displayName})`
    : `${t('game', 'pile_exile')}: 0`

  const libraryFlash = useCountFlash(player.libraryCount ?? 0)
  const libraryRunOut = useLibraryRunOut(player.libraryCount)
  const graveyardFlash = useCountFlash(graveyardCount)
  const exileFlash = useCountFlash(exileCount)

  const crossZone = crossZonePlayables ?? []
  const counts = useMemo(() => crossZoneCounts(crossZone), [crossZone])
  const libraryPlayable = crossZone.some((p) => p.zone === 'library')
  const topCrossZoneCard = useMemo(() => (crossZone.length > 0 ? crossZone[0].card : null), [crossZone])

  const playableByZone = useMemo(() => {
    const map: Record<string, Set<string>> = {}
    for (const p of crossZone) {
      const key = p.zone === 'graveyard' ? 'graveyard' : p.zone === 'library' ? 'library' : 'exile'
      if (!map[key]) map[key] = new Set()
      map[key].add(p.id)
    }
    return map
  }, [crossZone])

  const libraryCards = useMemo(() => {
    const res: Record<string, CardView> = {}
    const count = player.libraryCount ?? 0
    if (count <= 0) return res

    if (player.topCard) {
      const topId = player.topCard.id || `lib-top-${player.playerId}`
      res[topId] = {
        ...player.topCard,
        id: topId,
        faceDown: false,
      }
    }

    const startIndex = player.topCard ? 2 : 1
    for (let i = startIndex; i <= count; i++) {
      const id = `lib-${player.playerId}-${i}`
      res[id] = {
        id,
        name: t('game', 'card_number', { count: i }),
        manaValue: 0,
        expansionSetCode: '',
        cardNumber: '0',
        faceDown: true,
        controllerId: player.playerId,
      }
    }
    return res
  }, [player.libraryCount, player.topCard, player.playerId])

  // ── Target zone (GAME_TARGET with targetZone): highlight the pile holding
  //    the card to pick. The local id match rules; if the prompt declares the
  //    zone but no id resolved there, the own pile stays as a "look here"
  //    fallback.
  const targetSet: ReadonlySet<string> = targetIds ?? EMPTY_TARGET_IDS
  const graveyardTargeted = useMemo(() => cardsContainTarget(player.graveyard, targetSet), [player.graveyard, targetSet])
  const exileTargeted = useMemo(() => cardsContainTarget(player.exile, targetSet), [player.exile, targetSet])
  const libraryTargeted = useMemo(() => {
    const top = player.topCard
    if (!top) return false
    return (top.id != null && targetSet.has(top.id)) || (top.parentId != null && targetSet.has(top.parentId))
  }, [player.topCard, targetSet])

  const pendingZone = (kind: PileKind) => targetZone === kind && !targetZones.has(kind) && side === 'my'
  const graveyardHighlight = graveyardTargeted || (pendingZone('graveyard') && graveyardCount > 0)
  const exileHighlight = exileTargeted || (pendingZone('exile') && exileCount > 0)
  const libraryHighlight = libraryTargeted || (pendingZone('library') && (player.libraryCount ?? 0) > 0)

  // Auto-opens the target pile (only when the real card is located: the
  // library overlay paints synthetic backs that are not clickable targets) and
  // closes it when the targeting ends.
  const autoOpenPile: PileKind | null =
    targetZone === 'graveyard' && graveyardTargeted ? 'graveyard'
      : targetZone === 'exile' && exileTargeted ? 'exile'
        : targetZone === 'library' && libraryTargeted ? 'library'
          : null
  const autoOpenedRef = useRef<PileKind | null>(null)
  useEffect(() => {
    if (autoOpenPile) {
      autoOpenedRef.current = autoOpenPile
      setOpenPile(autoOpenPile)
      return
    }
    const previous = autoOpenedRef.current
    if (previous) {
      autoOpenedRef.current = null
      setOpenPile((current) => (current === previous ? null : current))
    }
  }, [autoOpenPile])

  const renderPileOverlays = () => (
    <>
      {openPile === 'library' && (
        <PileOverlay
          title={`${t('game', 'pile_library')} - ${player.name || t('common', 'player')}`}
          cards={libraryCards}
          onClose={() => setOpenPile(null)}
          playableIds={playableByZone.library}
          onPlayCard={onPlayCrossZone}
          targetIds={targetIds}
          onTargetClick={onTargetClick}
          isLibrary={true}
        />
      )}
      {openPile === 'graveyard' && (
        <PileOverlay
          title={t('game', 'pile_graveyard')}
          cards={player.graveyard ?? {}}
          onClose={() => setOpenPile(null)}
          playableIds={playableByZone.graveyard}
          onPlayCard={onPlayCrossZone}
          targetIds={targetIds}
          onTargetClick={onTargetClick}
        />
      )}
      {openPile === 'exile' && (
        <PileOverlay
          title={t('game', 'pile_exile')}
          cards={player.exile ?? {}}
          onClose={() => setOpenPile(null)}
          playableIds={playableByZone.exile}
          onPlayCard={onPlayCrossZone}
          targetIds={targetIds}
          onTargetClick={onTargetClick}
        />
      )}
      {openPile === 'crosszone' && (
        <CrossZoneOverlay
          playables={crossZone}
          onClose={() => setOpenPile(null)}
          onPlay={(id) => {
            setOpenPile(null)
            onPlayCrossZone?.(id)
          }}
        />
      )}
    </>
  )

  if (poolOnly) {
    return (
      <div className="resource-bar-pool" data-side={side} data-testid="resource-pool">
        <ManaPoolView pool={pool} canPay={canPayMana} onPay={payMana} showAll={manaPromptOpen && side === 'my'} size={poolSize} />
        {Object.values(pool).every((n) => !n) && !manaPromptOpen && <em className="resource-pool-label">{t('game', 'mana_pool_label')}</em>}
      </div>
    )
  }

  const labeled = (key: 'pile_library' | 'pile_graveyard' | 'pile_exile' | 'pile_playable', count: number, node: ReactNode) =>
    pileLabels ? (
      <div className="pile-slot" data-testid="pile-slot">
        <span className="pile-card-caption" data-testid="pile-caption">
          <span className="pile-caption-long">{t('game', key)}</span>
          {key !== 'pile_playable' && <span className="pile-caption-short">{t('game', `${key}_short` as 'pile_library_short' | 'pile_graveyard_short' | 'pile_exile_short')}</span>} <b>{count}</b>
        </span>
        {node}
      </div>
    ) : node

  if (pileCards) {
    return (
      <>
        <div className={`resource-pile-cards${pileLabels ? ' has-labels' : ''}`} data-testid="pile-cards">
          {peekSlot}
          {labeled('pile_library', libraryCount, <Button
            variant="link"
            type="button"
            data-testid="pile-card-library"
            data-count={libraryCount}
            className={`pile-card pile-card--library${libraryCount === 0 ? ' is-empty' : ''}${player.topCard ? ' has-top-revealed' : ''}${libraryHighlight ? ' target-zone' : ''}${libraryPlayable ? ' has-playable' : ''}`}
            title={libraryTitle}
            aria-label={libraryTitle}
            onClick={() => setOpenPile('library')}
            onMouseEnter={(e) =>
              player.topCard && onCardHover?.(player.topCard, e.currentTarget.getBoundingClientRect())
            }
            onMouseLeave={() => onCardHover?.(null)}
          >
            {libraryCount > 0 ? (
              <>
                {player.topCard ? (
                  <CardSlot card={player.topCard} className="pile-card-face" />
                ) : (
                  <SleeveBack sleeve={librarySleeve} />
                )}
                <span className="pile-card-count">{libraryCount}</span>
                {player.topCard && (
                  <span className="pile-card-revealed" title={t('board', 'zone_revealed')}>
                    <Icon name="target" size={12} />
                  </span>
                )}
              </>
            ) : (
              <span className="pile-card-label">{t('game', 'pile_library')}</span>
            )}
          </Button>)}

          {labeled('pile_graveyard', graveyardCount, <Button
            variant="link"
            type="button"
            data-testid="pile-card-graveyard"
            data-count={graveyardCount}
            className={`pile-card pile-card--graveyard${graveyardCount === 0 ? ' is-empty' : ''}${graveyardHighlight ? ' target-zone' : ''}${counts.graveyard > 0 ? ' has-playable' : ''}`}
            title={graveyardTitle}
            aria-label={graveyardTitle}
            onClick={() => setOpenPile('graveyard')}
            onMouseEnter={(e) =>
              topGraveyardCard && onCardHover?.(topGraveyardCard, e.currentTarget.getBoundingClientRect())
            }
            onMouseLeave={() => onCardHover?.(null)}
          >
            {topGraveyardCard ? (
              <>
                <CardSlot card={topGraveyardCard} className="pile-card-face" />
                <span className="pile-card-count">{graveyardCount}</span>
              </>
            ) : (
              <span className="pile-card-label">{t('game', 'pile_graveyard')}</span>
            )}
          </Button>)}

          {labeled('pile_exile', exileCount, <Button
            variant="link"
            type="button"
            data-testid="pile-card-exile"
            data-count={exileCount}
            className={`pile-card pile-card--exile${exileCount === 0 ? ' is-empty' : ''}${exileHighlight ? ' target-zone' : ''}${counts.exile > 0 ? ' has-playable' : ''}`}
            title={exileTitle}
            aria-label={exileTitle}
            onClick={() => setOpenPile('exile')}
            onMouseEnter={(e) =>
              topExileCard && onCardHover?.(topExileCard, e.currentTarget.getBoundingClientRect())
            }
            onMouseLeave={() => onCardHover?.(null)}
          >
            {topExileCard ? (
              <>
                <CardSlot card={topExileCard} className="pile-card-face" />
                <span className="pile-card-count">{exileCount}</span>
              </>
            ) : (
              <span className="pile-card-label">{t('game', 'pile_exile')}</span>
            )}
          </Button>)}

          {pileLabels && side === 'my' && crossZone.length > 0 && labeled('pile_playable', crossZone.length, <Button
            variant="link"
            type="button"
            data-testid="pile-card-playable"
            data-count={crossZone.length}
            className="pile-card pile-card--playable has-playable"
            title={`${t('game', 'cross_zone_title')}: ${crossZone.length}`}
            aria-label={`${t('game', 'cross_zone_title')}: ${crossZone.length}`}
            onClick={() => setOpenPile('crosszone')}
            onMouseEnter={(e) =>
              topCrossZoneCard && onCardHover?.(topCrossZoneCard, e.currentTarget.getBoundingClientRect())
            }
            onMouseLeave={() => onCardHover?.(null)}
          >
            {topCrossZoneCard ? <CardSlot card={topCrossZoneCard} className="pile-card-face" /> : <Icon name="bolt" size={18} />}
          </Button>)}
        </div>
        {renderPileOverlays()}
      </>
    )
  }

  return (
    <div className={`resource-bar ${side} ${compact ? 'compact' : ''} ${micro ? 'micro' : ''} ${stats ? 'stats' : ''}`}>
      {!stats && (
        <div className="resource-mana-wrap">
          <ManaPoolView pool={pool} canPay={canPayMana} onPay={payMana} showAll={manaPromptOpen && side === 'my'} />
        </div>
      )}
      {/* MNA-19: wider than a phone the dock draws the own pool, and the undo with it. */}
      {!stats && narrow && side === 'my' && player.controlled && <ManaUndoButton />}

      <div className={`resource-piles ${micro ? 'micro' : ''}`}>
        {micro ? (
          <>
            {peekSlot}

            {!noPiles && (<>
              <button
                type="button"
                data-library-count={player.libraryCount}
                className={`resource-chip library-chip clickable-pile ${player.topCard ? 'has-top-revealed' : ''}${libraryHighlight ? ' target-zone' : ''} ${libraryRunOut}`}
                title={libraryTitle}
                onClick={() => setOpenPile('library')}
                onMouseEnter={(e) =>
                  player.topCard && onCardHover?.(player.topCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                {player.topCard ? (
                  <CardSlot card={player.topCard} className="chip-top-card" />
                ) : (
                  <span className="chip-icon"><Icon name="bookOpen" size={12} /></span>
                )}
                <span className="chip-count">{player.libraryCount}</span>
                {stats && <CountFlash flash={libraryFlash} />}
                {player.topCard && (
                  <span className="chip-indicator" title={t('board', 'zone_revealed')}>
                    <Icon name="target" size={10} />
                  </span>
                )}
              </button>

              <button
                type="button"
                data-graveyard-count={graveyardCount}
                className={`resource-chip graveyard-chip clickable-pile ${counts.graveyard > 0 ? 'has-playable' : ''}${graveyardHighlight ? ' target-zone' : ''}`}
                title={graveyardTitle}
                onClick={() => setOpenPile('graveyard')}
                onMouseEnter={(e) =>
                  topGraveyardCard && onCardHover?.(topGraveyardCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                <span className="chip-icon">
                  <Icon name="skull" size={12} />
                </span>
                <span className="chip-count">{graveyardCount}</span>
                {stats && <CountFlash flash={graveyardFlash} />}
                {counts.graveyard > 0 && <span className="chip-playable-dot" />}
              </button>

              <button
                type="button"
                data-exile-count={exileCount}
                className={`resource-chip exile-chip clickable-pile ${counts.exile > 0 ? 'has-playable' : ''}${exileHighlight ? ' target-zone' : ''}`}
                title={exileTitle}
                onClick={() => setOpenPile('exile')}
                onMouseEnter={(e) =>
                  topExileCard && onCardHover?.(topExileCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                <span className="chip-icon">
                  <Icon name="portal" size={12} />
                </span>
                <span className="chip-count">{exileCount}</span>
                {stats && <CountFlash flash={exileFlash} />}
                {counts.exile > 0 && <span className="chip-playable-dot" />}
              </button>
            </>)}

            {side === 'my' && (!stats || crossZone.length > 0) && (
              <button
                type="button"
                className={`resource-chip ray-chip clickable-pile ${crossZone.length > 0 ? 'has-playable' : ''}`}
                title={`${t('game', 'cross_zone_title')}: ${crossZone.length}`}
                onClick={() => setOpenPile('crosszone')}
                onMouseEnter={(e) =>
                  topCrossZoneCard && onCardHover?.(topCrossZoneCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                <span className="chip-icon">
                  <Icon name="bolt" size={12} />
                </span>
                <span className="chip-count">{crossZone.length}</span>
                {crossZone.length > 0 && <span className="chip-playable-dot" />}
              </button>
            )}
          </>
        ) : (
          <>
            {peekSlot}

            {!noPiles && (<>
              <button
                type="button"
                data-library-count={player.libraryCount}
                className={`resource-stack library-stack clickable-pile ${player.topCard ? 'has-top-revealed' : ''}${libraryHighlight ? ' target-zone' : ''} ${libraryRunOut}`}
                title={libraryTitle}
                onClick={() => setOpenPile('library')}
                onMouseEnter={(e) =>
                  player.topCard && onCardHover?.(player.topCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                {player.topCard ? (
                  <CardSlot card={player.topCard} className="library-top-card" />
                ) : (
                  <SleeveBack sleeve={librarySleeve} />
                )}
                <span className="stack-count">{player.libraryCount}</span>
                {player.topCard && (
                  <span className="top-card-badge" title={t('board', 'zone_revealed')}>
                    <Icon name="target" size={12} />
                  </span>
                )}
              </button>

              <button
                type="button"
                data-graveyard-count={graveyardCount}
                className={`resource-stack graveyard-stack clickable-pile ${counts.graveyard > 0 ? 'has-playable' : ''} ${topGraveyardCard ? 'has-card-img' : 'is-empty'}${graveyardHighlight ? ' target-zone' : ''}`}
                title={graveyardTitle}
                onClick={() => setOpenPile('graveyard')}
                onMouseEnter={(e) =>
                  topGraveyardCard && onCardHover?.(topGraveyardCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                {topGraveyardCard ? (
                  <CardSlot card={topGraveyardCard} className="graveyard-top-card" />
                ) : (
                  <div className="stack-card-back graveyard-back">
                    <span className="stack-mark">
                      <Icon name="skull" size={20} />
                    </span>
                  </div>
                )}
                <span className="stack-count">{graveyardCount}</span>
                {counts.graveyard > 0 && <span className="playable-badge">{counts.graveyard}</span>}
              </button>

              <button
                type="button"
                data-exile-count={exileCount}
                className={`resource-stack exile-stack clickable-pile ${counts.exile > 0 ? 'has-playable' : ''} ${topExileCard ? 'has-card-img' : 'is-empty'}${exileHighlight ? ' target-zone' : ''}`}
                title={exileTitle}
                onClick={() => setOpenPile('exile')}
                onMouseEnter={(e) =>
                  topExileCard && onCardHover?.(topExileCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                {topExileCard ? (
                  <CardSlot card={topExileCard} className="exile-top-card" />
                ) : (
                  <div className="stack-card-back exile-back">
                    <span className="stack-mark">
                      <Icon name="portal" size={20} />
                    </span>
                  </div>
                )}
                <span className="stack-count">{exileCount}</span>
                {counts.exile > 0 && <span className="playable-badge">{counts.exile}</span>}
              </button>
            </>)}

            {side === 'my' && (
              <button
                type="button"
                className={`resource-stack ray-stack clickable-pile ${crossZone.length > 0 ? 'has-playable' : ''} ${topCrossZoneCard ? 'has-card-img' : 'is-empty'}`}
                title={`${t('game', 'cross_zone_title')}: ${crossZone.length}`}
                onClick={() => setOpenPile('crosszone')}
                onMouseEnter={(e) =>
                  topCrossZoneCard && onCardHover?.(topCrossZoneCard, e.currentTarget.getBoundingClientRect())
                }
                onMouseLeave={() => onCardHover?.(null)}
              >
                {topCrossZoneCard ? (
                  <>
                    <CardSlot card={topCrossZoneCard} className="ray-top-card" />
                    <div className="ray-mini-badge" title={t('game', 'cross_zone_title')}>
                      <Icon name="bolt" size={10} />
                    </div>
                  </>
                ) : (
                  <div className="stack-card-back ray-back">
                    <Icon name="bolt" size={18} />
                  </div>
                )}
                <span className="stack-count">{crossZone.length}</span>
                {crossZone.length > 0 && <span className="playable-badge">{crossZone.length}</span>}
              </button>
            )}
          </>
        )}
      </div>

      {renderPileOverlays()}
    </div>
  )
}

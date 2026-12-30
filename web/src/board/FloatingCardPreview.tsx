import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { CardView, PermanentView } from '../net/types'
import { cardName, getSourceCardName, hiddenFaceDownName, isAbilityCard } from '../cards/cardImages'
import { useCardImageUrl } from '../cards/useCardImageUrl'
import { isSidewaysCard } from '../cards/sidewaysCard'
import { activeCardFace, cardBeforeCopy, hasOtherFace, isBackFaceShown, isFlipCard, isUpsideDown } from './cardFaces'
import { extractOwnedKeywords } from '../data/keywordExtractor'
import { keywordDisplayName, keywordSummary } from '../data/keywordI18n'
import FormattedText from '../game/FormattedText'
import { ManaCost } from '../decks/ArenaManaSymbols'
import CounterMark from './CounterMark'
import { isSaga, sagaChapter, sagaChapters } from './saga'
import SagaTrack from './SagaTrack'
import RoomLocks from './RoomLocks'
import { roomDoorsOf } from '../game/rooms'
import AbilityCard from './AbilityCard'
import { counterTip } from './counterName'
import { DefensePlate, LoyaltyPlate } from './StatPlate'
import { useTranslation } from '../i18n'
import { useStore, useSettings, isBlockingModal } from '../state/store'
import RenderedCard from '../cards/rendered/RenderedCard'
import Icon from '../ui/Icon'
import { fxEnabled } from './fx'
import { CARD_PREVIEW_SCALE_MIN, KEYWORDS_BASE_WIDTH, fitPreviewScale, normalizeCardPreviewScale, previewBase, previewWidthAt } from './cardPreviewScale'
import './FloatingCardPreview.css'
import '../cards/sidewaysCard.css'

interface FloatingCardPreviewProps {
  card: CardView | PermanentView | null
  anchorRect: DOMRect | null
  boardRect?: DOMRect | null
  fixedSide?: 'left' | 'right' | 'auto'
  inModal?: boolean
  /** Leaving phase: set by the presenter while the hover is being dropped. */
  leaving?: boolean
  /** STK-6: a chip drawn over the preview, for what the card itself cannot say (who controls it). */
  badge?: ReactNode
}

export function foilKind(rarity: string | undefined | null): 'mythic' | 'rare' | null {
  const r = String(rarity ?? '').toUpperCase()
  if (r === 'MYTHIC') return 'mythic'
  if (r === 'RARE') return 'rare'
  return null
}

export function tiltFromPointer(x: number, y: number, rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): { rx: number; ry: number; gx: number; gy: number } {
  const nx = Math.max(0, Math.min(1, (x - rect.left) / Math.max(1, rect.width)))
  const ny = Math.max(0, Math.min(1, (y - rect.top) / Math.max(1, rect.height)))
  return {
    rx: Math.round((0.5 - ny) * 16 * 10) / 10,
    ry: Math.round((nx - 0.5) * 20 * 10) / 10,
    gx: Math.round(nx * 100),
    gy: Math.round(ny * 100),
  }
}

const EDGE = 12
const ANCHOR_GAP = 16

export default function FloatingCardPreview({
  card,
  anchorRect,
  boardRect,
  fixedSide = 'auto',
  inModal = false,
  leaving = false,
  badge,
}: FloatingCardPreviewProps) {
  const modalOpen = useStore(isBlockingModal)
  const { cardRender, cardPreviewScale } = useSettings()
  const { t, lang } = useTranslation()
  const [showBackFace, setShowBackFace] = useState(false)
  const mainRef = useRef<HTMLDivElement>(null)

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )
  useEffect(() => {
    setShowBackFace(false)
  }, [card?.id, card?.name])

  useEffect(() => {
    if (!card || !anchorRect || prefersReducedMotion || !fxEnabled()) return
    const onMove = (e: PointerEvent) => {
      const el = mainRef.current
      if (!el) return
      const { rx, ry, gx, gy } = tiltFromPointer(e.clientX, e.clientY, anchorRect)
      el.style.setProperty('--tilt-x', `${rx}deg`)
      el.style.setProperty('--tilt-y', `${ry}deg`)
      el.style.setProperty('--glare-x', `${gx}%`)
      el.style.setProperty('--glare-y', `${gy}%`)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [card, anchorRect, prefersReducedMotion])

  const hasSecondFace = hasOtherFace(card)

  useEffect(() => {
    if (!hasSecondFace) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift' || e.key.toLowerCase() === 'f') {
        setShowBackFace((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [hasSecondFace])

  const hiddenName = card ? hiddenFaceDownName(card) : null

  const activeCard: CardView | PermanentView | null = useMemo(
    () => (card ? activeCardFace(card, showBackFace) : null),
    [card, showBackFace]
  )

  const imgUrl = useCardImageUrl(activeCard, !((!inModal && modalOpen) || !activeCard || activeCard.faceDown))

  const keywords = useMemo(() => extractOwnedKeywords(activeCard), [activeCard])

  if ((!inModal && modalOpen) || !card || !anchorRect || (card.faceDown && !hiddenName) || !activeCard) {
    return null
  }

  const sideways = cardRender !== 'rendered' && isSidewaysCard(activeCard)
  const roomDoors = sideways ? roomDoorsOf(activeCard) : null
  const base = previewBase(sideways)
  let style: React.CSSProperties = {}
  const hasKeywords = keywords.length > 0
  const chosenScale = normalizeCardPreviewScale(cardPreviewScale)
  let scale = chosenScale

  if (boardRect) {
    const relLeft = anchorRect.left - boardRect.left
    const relTop = anchorRect.top - boardRect.top
    const relRight = anchorRect.right - boardRect.left
    const relBottom = anchorRect.bottom - boardRect.top
    const availableWidth = boardRect.width - EDGE * 2
    const availableHeight = boardRect.height - EDGE * 2

    const isHandCard = relBottom > boardRect.height - 140

    if (isHandCard) {
      const aboveHeight = relTop - EDGE * 2
      const floorHeight = Math.min(availableHeight, base.height * CARD_PREVIEW_SCALE_MIN)
      scale = fitPreviewScale(chosenScale, availableWidth, Math.max(aboveHeight, floorHeight), hasKeywords, sideways)
      const previewWidth = base.width * scale
      const previewHeight = base.height * scale
      const totalWidth = previewWidthAt(scale, hasKeywords, sideways)
      const left = Math.max(
        EDGE,
        Math.min(boardRect.width - totalWidth - EDGE, relLeft + anchorRect.width / 2 - previewWidth / 2)
      )
      const bottom = Math.max(EDGE, Math.min(boardRect.height - relTop + EDGE, boardRect.height - previewHeight - EDGE))
      style = {
        position: 'absolute',
        left: `${left}px`,
        bottom: `${bottom}px`,
        height: `${previewHeight}px`,
      }
    } else {
      scale = fitPreviewScale(chosenScale, availableWidth, availableHeight, hasKeywords, sideways)
      const previewHeight = base.height * scale
      const totalWidth = previewWidthAt(scale, hasKeywords, sideways)
      const fitsRight = relRight + ANCHOR_GAP + totalWidth <= boardRect.width - EDGE
      const left = fitsRight
        ? relRight + ANCHOR_GAP
        : Math.max(EDGE, relLeft - totalWidth - ANCHOR_GAP)

      const top = Math.max(
        EDGE,
        Math.min(
          boardRect.height - previewHeight - EDGE,
          relTop + anchorRect.height / 2 - previewHeight / 2
        )
      )

      style = {
        position: 'absolute',
        left: `${left}px`,
        top: `${top}px`,
        height: `${previewHeight}px`,
      }
    }
  } else {
    scale = fitPreviewScale(chosenScale, window.innerWidth - EDGE * 2, window.innerHeight - EDGE * 2, hasKeywords, sideways)
    const previewHeight = base.height * scale
    const totalWidth = previewWidthAt(scale, hasKeywords, sideways)
    const fitsLeft = anchorRect.left - totalWidth - ANCHOR_GAP >= EDGE
    const left = fixedSide === 'left' || fitsLeft
      ? Math.max(EDGE, anchorRect.left - totalWidth - ANCHOR_GAP)
      : Math.min(window.innerWidth - totalWidth - EDGE, anchorRect.right + ANCHOR_GAP)

    const top = Math.max(
      EDGE,
      Math.min(
        window.innerHeight - previewHeight - EDGE,
        anchorRect.top + anchorRect.height / 2 - previewHeight / 2
      )
    )

    style = {
      position: 'fixed',
      left: `${left}px`,
      top: `${top}px`,
      height: `${previewHeight}px`,
      zIndex: 10000,
    }
  }

  style = { ...style, '--card-preview-zoom': String(scale) } as React.CSSProperties

  const isAbility = isAbilityCard(activeCard)
  const perm = activeCard as PermanentView
  const name = isAbility ? getSourceCardName(activeCard) : cardName(activeCard)
  const manaCost = (activeCard.manaCostLeftStr ?? []).join('')
  const rules = activeCard.rules ?? []

  // BRD-42: the loyalty, the defense and the chapter have their own plate, so
  // they are not counted again. BRD-46: the +1/+1 and the -1/-1 counters get
  // their own chip here as well, and the rest stay as a count.
  const previewCounters = (activeCard.counters ?? []).filter((c) => !/^(loyalty|defense)$/i.test(c.name) && !/lore/i.test(c.name))
  const plusMinus = previewCounters.filter((c) => /\+1\/\+1|^p1p1$|-1\/-1|^m1m1$/i.test(c.name))
  const otherCounters = previewCounters
    .filter((c) => !plusMinus.includes(c))
    .reduce((sum, c) => sum + c.count, 0)

  const faceLabel = cardBeforeCopy(card)
    ? t('dialogs', showBackFace ? 'card_inspect_original' : 'card_inspect_copy')
    : isFlipCard(card) ? name : t('wiki', isBackFaceShown(card, showBackFace) ? 'face_back' : 'face_front')

  const isNearRightEdge = style.left ? parseInt(String(style.left), 10) + (base.width + KEYWORDS_BASE_WIDTH) * scale > (boardRect?.width ?? window.innerWidth) - 20 : false

  return (
    <div
      className={`floating-card-preview ${isNearRightEdge ? 'flip-keywords' : ''}${sideways ? ' is-sideways' : ''}${leaving ? ' is-leaving' : ''}`}
      style={style}
      data-preview-scale={scale}
    >
      <div className="floating-card-main" ref={mainRef}>
        {badge && <div className="floating-card-badge">{badge}</div>}
        <div className="floating-card-inner" data-foil={imgUrl ? foilKind(activeCard.rarity) ?? undefined : undefined}>
          {hasSecondFace && (
            <div className="floating-card-flip-badge" title={t('wiki', 'flip_hint')}>
              <span className="flip-icon"><Icon name="refresh" size={12} /></span>
              <span className="flip-label">{faceLabel} (Shift / F)</span>
            </div>
          )}

          {cardRender === 'rendered' && !activeCard.faceDown ? (
            <RenderedCard card={activeCard} />
          ) : imgUrl ? (
            <>
              <img src={imgUrl} alt={name} className={`floating-card-img${sideways ? ' sideways-art' : ''}${isUpsideDown(card, showBackFace) ? ' flipped-art' : ''}`} draggable={false} />
              {roomDoors && <RoomLocks doors={roomDoors} />}
              <div className="floating-card-foil" aria-hidden="true" />
              <div className="floating-card-glare" aria-hidden="true" />
            </>
          ) : (
            <div className="floating-card-fallback">
              <div className="floating-card-header">
                <span className="floating-card-name">{name}</span>
                {manaCost && (
                  <span className="floating-card-mana">
                    <ManaCost manaCost={manaCost} size={16} />
                  </span>
                )}
              </div>
              {activeCard.cardTypes && activeCard.cardTypes.length > 0 && (
                <div className="floating-card-type">{activeCard.cardTypes.join(' — ')}</div>
              )}
              {rules.length > 0 && (
                <div className="floating-card-rules">
                  <FormattedText text={rules.join('\n')} cardName={name} cardId={activeCard.id} />
                </div>
              )}
            </div>
          )}

          {/* BRD-43, BRD-44: the same plates the board draws, so a card under
              the pointer reads the way it does on the battlefield: the loyalty
              or the defense over the power and toughness, never on top of it. */}
          {cardRender !== 'rendered' && (
            <div className="floating-card-stats">
              {activeCard.cardTypes?.some((t) => String(t).toLowerCase() === 'planeswalker') && perm.loyalty && (
                <div className="loyalty-badge" title={`${t('game', 'ability_loyalty')}: ${perm.loyalty}`}>
                  <LoyaltyPlate value={String(perm.loyalty)} />
                </div>
              )}
              {activeCard.cardTypes?.some((t) => String(t).toLowerCase() === 'battle') && perm.defense && (
                <div className="defense-badge" title={`${t('game', 'damage')}: ${perm.defense}`}>
                  <DefensePlate value={String(perm.defense)} />
                </div>
              )}
              {activeCard.cardTypes?.some((t) => String(t).toLowerCase() === 'creature') && perm.power && perm.toughness && (
                <div className="floating-card-pt">
                  {perm.power}/{perm.toughness}
                </div>
              )}
            </div>
          )}

          {cardRender !== 'rendered' && isSaga(activeCard) && (
            <div className="saga-badge" title={`${t('game', 'ability_chapter')}: ${sagaChapter(perm)}/${sagaChapters(activeCard)}`}>
              <SagaTrack chapters={sagaChapters(activeCard)} current={sagaChapter(perm)} />
            </div>
          )}

          {cardRender !== 'rendered' && plusMinus.length > 0 && (
            <div className="floating-card-plusminus">
              {plusMinus.map((c) => {
                const plus = /\+1\/\+1|^p1p1$/i.test(c.name)
                return (
                  <span key={c.name} className={`counter-badge ${plus ? 'p1p1' : 'm1m1'}`} title={counterTip(c.name, c.count)}>
                    <span className="counter-text-val">{c.count}</span>
                    <span className="counter-icon-symbol"><CounterMark kind={plus ? 'plus' : 'minus'} /></span>
                  </span>
                )
              })}
            </div>
          )}

          {cardRender !== 'rendered' && otherCounters > 0 && (
            <div className="floating-card-counters">
              +{otherCounters} {t('wiki', 'cat_counters').toLowerCase()}
            </div>
          )}

          {(perm.isToken || activeCard.mageObjectType === 'TOKEN') && !perm.copy && (
            <div className="floating-card-token-badge">{t('board', 'token')}</div>
          )}
        </div>
      </div>

      {keywords.length > 0 && (
        <aside className="floating-card-keywords" aria-label={t('wiki', 'tab_keywords')}>
          {keywords.map((kw) => {
            const primaryName = keywordDisplayName(kw.id, kw.name, (k) => t('keywords', k), kw.parameter)
            const secondaryName = lang !== 'en' && kw.name !== primaryName ? kw.name : null

            return (
              <AbilityCard
                key={kw.id}
                id={kw.id}
                category={kw.category}
                name={primaryName}
                secondary={secondaryName}
                summary={keywordSummary(kw.id, (k) => t('keywords', k), kw.parameter)}
              />
            )
          })}
        </aside>
      )}
    </div>
  )
}

import { useState } from 'react'
import type { DeckCard } from '../lobby/decks'
import type { CardStripMeta } from './ArenaCardStrip'
import type { DeckPile } from './stackPiles'
import { isMetaLoaded } from './metaLoaded'
import { useLocalizedCardName } from '../cards/cardLocalization'
import { useCustomCardArt } from '../cards/customCardArt'
import { useTranslation } from '../i18n'
import Button from '../ui/Button'
import ChipButton from '../ui/ChipButton'
import Icon from '../ui/Icon'
import MenuItem from '../ui/MenuItem'
import { confirmDialog } from '../ui/confirmDialog'
import './CardFocusPanel.css'

export interface CardFocusPanelProps {
  card: DeckCard | null
  meta?: CardStripMeta
  zone: 'main' | 'side'
  inMain: number
  inSide: number
  issue?: string
  isCommanderFormat: boolean
  isCommander: boolean
  isPartner: boolean
  canBeCommander: boolean
  isCover: boolean
  piles?: DeckPile[]
  currentPileIds?: readonly string[]
  onDec: (card: DeckCard) => void
  onInc: (card: DeckCard) => void
  onRemoveAll: (card: DeckCard) => void
  onSwapZone: (card: DeckCard) => void
  onChangePrinting: (card: DeckCard) => void
  onCustomArt: (card: DeckCard) => void
  onSetCover: (card: DeckCard) => void
  onSetCommander: (card: DeckCard) => void
  onSetPartner: (card: DeckCard) => void
  onMoveToPile: (pileId: string) => void
  onNewPile: () => void
}

type CardFocusBodyProps = Omit<CardFocusPanelProps, 'card'> & { card: DeckCard }

function CardFocusBody({
  card,
  meta,
  zone,
  inMain,
  inSide,
  issue,
  isCommanderFormat,
  isCommander,
  isPartner,
  canBeCommander,
  isCover,
  piles,
  currentPileIds,
  onDec,
  onInc,
  onRemoveAll,
  onSwapZone,
  onChangePrinting,
  onCustomArt,
  onSetCover,
  onSetCommander,
  onSetPartner,
  onMoveToPile,
  onNewPile,
}: CardFocusBodyProps) {
  const { t } = useTranslation()
  const { displayName, originalName } = useLocalizedCardName(card)
  const name = displayName || originalName
  const cardKey = `${card.setCode}:${card.cardNumber}:${card.cardName}`
  const customArt = useCustomCardArt(card.cardName)
  const front = customArt ?? meta?.imageUrl ?? null
  const back = meta?.backImageUrl ?? null
  const [backKey, setBackKey] = useState<string | null>(null)
  const showBack = back !== null && backKey === cardKey
  const shown = showBack ? back : front

  const loaded = isMetaLoaded(meta)

  const removeAll = async () => {
    if (card.amount > 1) {
      const ok = await confirmDialog(t('decks', 'strip_remove_all_confirm', { count: card.amount, name }))
      if (!ok) return
    }
    onRemoveAll(card)
  }

  const commanderTitle = isCommander
    ? t('decks', 'commander_unset')
    : canBeCommander
      ? t('decks', 'commander_set')
      : t('decks', 'commander_not_eligible')

  return (
    <section className="card-focus-panel" aria-label={t('decks', 'card')}>
      <div className="card-focus-stage">
        {shown ? (
          <img className="card-focus-image" src={shown} alt={name} />
        ) : (
          <div className="card-focus-placeholder">{loaded ? name : t('decks', 'pile_loading')}</div>
        )}
      </div>
      {back && (
        <Button size="sm" variant="ghost" icon="rotateCw" className="card-focus-flip"
          onClick={() => setBackKey(showBack ? null : cardKey)}>
          {showBack ? t('wiki', 'face_front') : t('wiki', 'face_back')}
        </Button>
      )}

      <div className="card-focus-stepper">
        <Button className="card-focus-dec" icon="minus" aria-label={t('decks', 'strip_remove_one')} title={t('decks', 'strip_remove_one')} onClick={() => onDec(card)} />
        <span className="card-focus-amount">{card.amount}</span>
        <Button className="card-focus-inc" icon="plus" aria-label={t('decks', 'strip_add_one')} title={t('decks', 'strip_add_one')} onClick={() => onInc(card)} />
      </div>
      <div className="card-focus-info">
        <h3 className="card-focus-name" title={originalName !== name ? `${name} (${originalName})` : name}>{name}</h3>
        <span>{`${card.setCode} ${card.cardNumber}`}</span>
        <span>{t('decks', 'focus_counts', { main: inMain, side: inSide })}</span>
      </div>
      {issue && (
        <p className="card-focus-issue">
          <Icon name="alert" size={13} />
          <span>{issue}</span>
        </p>
      )}

      <div className="card-focus-actions">
        {isCommanderFormat && zone === 'main' && (
          <>
            <MenuItem icon="crown" aria-pressed={isCommander} disabled={!canBeCommander && !isCommander} title={commanderTitle} onClick={() => onSetCommander(card)}>
              {t('decks', isCommander ? 'pile_commander' : 'commander_set')}
            </MenuItem>
            <MenuItem
              icon="users"
              aria-pressed={isPartner}
              disabled={!canBeCommander && !isPartner}
              title={isPartner ? t('decks', 'focus_partner') : t('decks', 'commander_set_partner')}
              onClick={() => onSetPartner(card)}
            >
              {t('decks', 'focus_partner')}
            </MenuItem>
          </>
        )}
        <MenuItem icon="swap" className="card-focus-swap" onClick={() => onSwapZone(card)}>
          {t('decks', zone === 'main' ? 'strip_move_to_side' : 'strip_move_to_main')}<kbd>S</kbd>
        </MenuItem>
        <MenuItem icon="palette" onClick={() => onChangePrinting(card)}>{t('decks', 'change_printing')}<kbd>P</kbd></MenuItem>
        {zone === 'main' && (
          <MenuItem icon="star" aria-pressed={isCover} onClick={() => onSetCover(card)}>
            {t('decks', isCover ? 'strip_cover_current' : 'strip_cover_use')}
          </MenuItem>
        )}
        <MenuItem icon="images" onClick={() => onCustomArt(card)}>{t('decks', 'custom_art')}</MenuItem>
        <MenuItem icon="trash" danger onClick={() => void removeAll()}>{t('decks', 'focus_remove_all')}</MenuItem>
      </div>

      {piles && (
        <div className="card-focus-piles" role="group" aria-label={t('decks', 'focus_move_to_pile')}>
          <span className="card-focus-caption">{t('decks', 'focus_move_to_pile')}</span>
          {piles.map((pile) => {
            const current = currentPileIds?.includes(pile.id) ?? false
            return (
              <ChipButton key={pile.id} size="sm" pill active={current} aria-pressed={current} className="card-focus-pile" onClick={() => onMoveToPile(pile.id)}>
                {pile.label}
              </ChipButton>
            )
          })}
          <ChipButton size="sm" pill onClick={onNewPile}>{t('decks', 'focus_new_pile')}</ChipButton>
        </div>
      )}
    </section>
  )
}

export function CardFocusPanel(props: CardFocusPanelProps) {
  if (!props.card) return null
  return <CardFocusBody {...props} card={props.card} />
}

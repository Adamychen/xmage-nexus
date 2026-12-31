import { useMemo, type DragEvent, type KeyboardEvent, type MouseEvent } from 'react'
import type { DeckCard } from '../lobby/decks'
import Icon from '../ui/Icon'
import IconButton from '../ui/IconButton'
import type { MenuPoint } from '../ui/ContextMenu'
import { useCustomCardArt } from '../cards/customCardArt'
import { useLocalizedCardName } from '../cards/cardLocalization'
import { useTranslation } from '../i18n'
import { ManaCost } from './ArenaManaSymbols'
import { cardDragPayload, DRAG_TYPE, PileName, pileOf, useDropTarget, type NewPileColumn, type StackColumn, type StackItem } from './ArenaCardStacks'
import type { DroppedCardData } from './ArenaCardStrip'
import type { DeckEditorView } from '../state/persistence'
import './DeckCardsView.css'

export interface DeckCardsViewProps {
  view: Exclude<DeckEditorView, 'piles'>
  columns: StackColumn[]
  zone: 'main' | 'side'
  copies: 'separate' | 'together'
  oneColumn?: boolean
  selectedKey: string | null
  issueOf?: (item: StackItem) => string | undefined
  onSelect: (key: string) => void
  onInc: (key: string, pileId?: string) => void
  onDec: (key: string, pileId?: string) => void
  onSwap: (key: string, pileId?: string) => void
  onMenu: (key: string, at: MenuPoint, pileId?: string) => void
  onHover: (card: DeckCard) => void
  onLeave: () => void
  onDropCard: (columnId: string, payload: DroppedCardData) => void
  newPileColumn?: NewPileColumn
  onRenamePile?: (id: string, label: string) => void
  onRemovePile?: (id: string) => void
}

type ItemProps = Omit<DeckCardsViewProps, 'view' | 'columns' | 'newPileColumn' | 'oneColumn' | 'copies'> & {
  item: StackItem
  pileId?: string
}

function useItem({ item, pileId, zone, selectedKey, issueOf, onSelect, onInc, onDec, onSwap, onMenu, onHover, onLeave }: ItemProps) {
  const { t } = useTranslation()
  const { displayName, originalName } = useLocalizedCardName(item.card)
  const customArt = useCustomCardArt(item.card.cardName)
  const { key, card } = item
  const name = displayName || originalName
  const issue = issueOf?.(item)

  const surface = {
    'data-card-key': key,
    'data-zone': zone,
    draggable: true,
    onMouseEnter: () => onHover(card),
    onMouseLeave: onLeave,
    onContextMenu: (e: MouseEvent<HTMLElement>) => {
      e.preventDefault()
      onMenu(key, { x: e.clientX, y: e.clientY }, pileId)
    },
    onDragStart: (e: DragEvent<HTMLElement>) => {
      onLeave()
      e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(cardDragPayload(card, key, zone, pileId)))
      e.dataTransfer.effectAllowed = 'move'
    },
  }

  const hit = {
    type: 'button' as const,
    'aria-label': issue ? `${card.amount} ${name}. ${issue}` : `${card.amount} ${name}`,
    'aria-pressed': key === selectedKey,
    onFocus: () => onHover(card),
    onBlur: onLeave,
    onClick: (e: MouseEvent<HTMLElement>) => (e.shiftKey ? onSwap(key, pileId) : onSelect(key)),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === '-' || e.key === 'Delete') onDec(key, pileId)
      else if (e.key === '+' || e.key === '=') onInc(key, pileId)
      else if (e.key === 's' || e.key === 'S') onSwap(key, pileId)
      else return
      e.preventDefault()
    },
  }

  const steppers = (
    <span className="deck-line-steps">
      <IconButton label={`${t('decks', 'strip_remove_one')}: ${name}`} icon="minus" size="sm" onClick={() => onDec(key, pileId)} />
      <IconButton label={`${t('decks', 'strip_add_one')}: ${name}`} icon="plus" size="sm" onClick={() => onInc(key, pileId)} />
      <IconButton
        label={`${t('decks', 'card_actions')}: ${name}`}
        icon="ellipsis"
        size="sm"
        aria-haspopup="menu"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          onMenu(key, { x: rect.left, y: rect.bottom + 4 }, pileId)
        }}
      />
    </span>
  )

  return { name, issue, surface, hit, steppers, selected: key === selectedKey, artUrl: item.loading ? null : customArt ?? item.meta?.imageUrl ?? null }
}

function IssueMark({ issue }: { issue?: string }) {
  if (!issue) return null
  return <span className="deck-line-issue" title={issue}><Icon name="alert" size={13} /></span>
}

function TextLine(props: ItemProps) {
  const { name, issue, surface, hit, steppers, selected } = useItem(props)
  return (
    <div className={`deck-line${selected ? ' is-selected' : ''}`} {...surface}>
      <button className="deck-line-hit" {...hit} />
      <span className="deck-line-qty">{props.item.card.amount}</span>
      <span className="deck-line-name">{name}</span>
      <IssueMark issue={issue} />
      {steppers}
      <span className="deck-line-cost"><ManaCost manaCost={props.item.meta?.manaCost} size={15} /></span>
    </div>
  )
}

function TableLine(props: ItemProps) {
  const { name, issue, surface, hit, steppers, selected } = useItem(props)
  return (
    <div className={`deck-line deck-line--table${selected ? ' is-selected' : ''}`} {...surface}>
      <button className="deck-line-hit" {...hit} />
      <span className="deck-line-qty">{props.item.card.amount}</span>
      <span className="deck-line-name">{name}</span>
      <span className="deck-line-type">{props.item.meta?.typeLine}</span>
      <IssueMark issue={issue} />
      <span className="deck-line-cost"><ManaCost manaCost={props.item.meta?.manaCost} size={15} /></span>
      {steppers}
    </div>
  )
}

function CardTile(props: ItemProps & { showCount: boolean }) {
  const { name, issue, surface, hit, selected, artUrl } = useItem(props)
  return (
    <div className={`deck-tile${selected ? ' is-selected' : ''}`} {...surface}>
      {artUrl ? <img src={artUrl} alt="" loading="lazy" draggable={false} /> : <span className="deck-tile-name">{name}</span>}
      <button className="deck-line-hit" title={issue ?? name} {...hit} />
      {props.showCount && props.item.card.amount > 1 && <span className="deck-tile-qty">{`×${props.item.card.amount}`}</span>}
      <IssueMark issue={issue} />
    </div>
  )
}

function tilesOf(items: StackItem[], copies: 'separate' | 'together'): { item: StackItem; id: string }[] {
  if (copies === 'together') return items.map((item) => ({ item, id: item.key }))
  return items.flatMap((item) => Array.from({ length: item.card.amount }, (_, copy) => ({ item, id: `${item.key}#${copy}` })))
}

function ColumnSection({ column, props }: { column: StackColumn; props: DeckCardsViewProps }) {
  const { t } = useTranslation()
  const { view, copies, columns: _columns, newPileColumn: _newPile, oneColumn: _one, ...item } = props
  const { over, handlers } = useDropTarget(column.id, props.onDropCard)
  const pileId = pileOf(column)
  const total = column.items.reduce((sum, it) => sum + it.card.amount, 0)
  const isPile = column.kind === 'pile'

  return (
    <section className={`deck-section${over ? ' is-drop-target' : ''}`} data-column={column.id} {...handlers}>
      <h3 className="deck-section-head">
        {isPile && props.onRenamePile
          ? <PileName id={column.id} label={column.label} onRename={props.onRenamePile} />
          : <span>{column.label}</span>}
        <span className="deck-section-count">{total}</span>
      </h3>
      {isPile && total === 0 && (
        <p className="deck-section-empty">
          {t('decks', 'pile_empty')}
          {props.onRemovePile && <IconButton label={t('decks', 'pile_remove')} icon="x" size="sm" onClick={() => props.onRemovePile?.(column.id)} />}
        </p>
      )}
      {view === 'text' && column.items.map((it) => <TextLine key={it.key} item={it} pileId={pileId} {...item} />)}
      {view === 'table' && column.items.map((it) => <TableLine key={it.key} item={it} pileId={pileId} {...item} />)}
      {view === 'grid' && (
        <div className="deck-tiles">
          {tilesOf(column.items, copies).map(({ item: it, id }) => <CardTile key={id} item={it} pileId={pileId} showCount={copies === 'together'} {...item} />)}
        </div>
      )}
    </section>
  )
}

function NewPileSection({ column, onDropCard }: { column: NewPileColumn; onDropCard: DeckCardsViewProps['onDropCard'] }) {
  const { over, handlers } = useDropTarget('__new__', onDropCard)
  return (
    <section className={`deck-section deck-section--new${over ? ' is-drop-target' : ''}`} data-column="__new__" {...handlers}>
      <h3 className="deck-section-head"><span>{column.label}</span></h3>
      <p className="deck-section-empty">{column.hint}</p>
    </section>
  )
}

export function DeckCardsView(props: DeckCardsViewProps) {
  const { view, columns, copies, oneColumn = false, newPileColumn, onDropCard } = props
  const flat = useMemo(
    () => (view === 'images' ? columns.flatMap((c) => tilesOf(c.items, copies).map((tile) => ({ ...tile, pileId: pileOf(c) }))) : []),
    [view, columns, copies],
  )

  if (view === 'images') {
    const { view: _view, columns: _columns, copies: _copies, newPileColumn: _newPile, oneColumn: _one, ...item } = props
    return (
      <div className="deck-cards deck-cards--images" data-view="images">
        <div className="deck-tiles deck-tiles--small">
          {flat.map(({ item: it, id, pileId }) => (
            <CardTile key={`${pileId ?? ''}${id}`} item={it} pileId={pileId} showCount={copies === 'together'} {...item} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className={`deck-cards deck-cards--${view}${view === 'text' && oneColumn ? ' is-one-column' : ''}`} data-view={view}>
      {columns.map((column) => <ColumnSection key={column.id} column={column} props={props} />)}
      {newPileColumn && <NewPileSection column={newPileColumn} onDropCard={onDropCard} />}
    </div>
  )
}

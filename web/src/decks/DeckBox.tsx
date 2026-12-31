import { useCallback, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { DeckV2 } from './types'
import { deckInitials } from './types'
import { useDeckLegality } from './deckLegality'
import { useCardArtUrl } from './useCardArtUrl'
import { ManaPip } from './ArenaManaSymbols'
import Button from '../ui/Button'
import ContextMenu, { type MenuPoint } from '../ui/ContextMenu'
import Icon from '../ui/Icon'
import IconButton from '../ui/IconButton'
import { useTranslation } from '../i18n'
import './DeckBox.css'

export type DeckCoverData = Pick<DeckV2, 'name' | 'colors' | 'cards' | 'coverCard'>

function identityStyle(colors: DeckV2['colors']): CSSProperties {
  const [first, second] = colors
  const style: Record<string, string> = {}
  if (first) style['--identity-a'] = `var(--mana-${first.toLowerCase()})`
  if (second) style['--identity-b'] = `var(--mana-${second.toLowerCase()})`
  return style as CSSProperties
}

export function DeckTile({
  deck,
  meta,
  menu,
  onOpen,
  favorite,
  onToggleFavorite,
}: {
  deck: DeckCoverData
  meta: ReactNode
  menu: ReactNode
  onOpen: () => void
  favorite?: boolean
  onToggleFavorite?: () => void
}) {
  const { t } = useTranslation()
  const coverUrl = useCardArtUrl(deck.coverCard ?? deck.cards[0])
  const [menuAt, setMenuAt] = useState<MenuPoint | null>(null)
  const closeMenu = useCallback(() => setMenuAt(null), [])
  const colors = deck.colors.length > 0 ? deck.colors : (['C'] as const)

  const openAtPointer = (e: MouseEvent) => {
    e.preventDefault()
    setMenuAt({ x: e.clientX, y: e.clientY })
  }

  const openAtButton = (e: MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    setMenuAt({ x: rect.left, y: rect.bottom + 4 })
  }

  return (
    <div className="deck-box" onContextMenu={openAtPointer}>
      <Button variant="ghost" className="deck-box-open" aria-label={deck.name} onClick={onOpen}>
        <span className="deck-box-art">
          {coverUrl
            ? <img src={coverUrl} alt="" loading="lazy" />
            : <span className="deck-box-art-fallback" style={identityStyle(deck.colors)}>{deckInitials(deck.name)}</span>}
        </span>
        <span className="deck-box-name" title={deck.name}>{deck.name}</span>
        <span className="deck-box-meta">
          <span className="deck-box-colors">{colors.map((c) => <ManaPip key={c} symbol={c} size={16} />)}</span>
          {meta}
        </span>
      </Button>
      {onToggleFavorite && (
        <IconButton
          label={t('decks', 'favorite')}
          data-testid="deckbox-quick-fav"
          className={`deck-box-fav board-surface ${favorite ? 'fav-active' : ''}`}
          aria-pressed={!!favorite}
          onClick={onToggleFavorite}
        >
          <Icon name="star" size={16} />
        </IconButton>
      )}
      <IconButton
        label={t('decks', 'deck_actions')}
        data-testid="deckbox-menu"
        className="deck-box-more"
        aria-haspopup="menu"
        aria-expanded={menuAt !== null}
        onClick={openAtButton}
      >
        <Icon name="ellipsis" size={18} />
      </IconButton>
      {menuAt && <ContextMenu at={menuAt} label={deck.name} onClose={closeMenu}>{menu}</ContextMenu>}
    </div>
  )
}

export function DeckBox({ deck, menu, onOpen, onToggleFavorite }: { deck: DeckV2; menu: ReactNode; onOpen: () => void; onToggleFavorite?: () => void }) {
  const { t } = useTranslation()
  const { isValid, reasons, total, minRequired } = useDeckLegality(deck)
  const meta = isValid
    ? <span className="deck-box-format">{deck.format}</span>
    : (
      <span className="deck-box-issue" data-testid="deckbox-issue" title={reasons.map((r) => `• ${r}`).join('\n')}>
        <Icon name="alert" size={13} /> {total < minRequired ? `${total}/${minRequired}` : deck.format}
        <span className="visually-hidden">{reasons.join('. ')}</span>
      </span>
    )

  return (
    <DeckTile
      deck={deck}
      menu={menu}
      onOpen={onOpen}
      favorite={deck.favorite}
      onToggleFavorite={onToggleFavorite}
      meta={(
        <>
          {meta}
          {isValid && <span className="deck-box-count">{t('decks', 'deck_count', { n: total })}</span>}
          {deck.source === 'precon' && <span className="deck-box-precon">Precon</span>}
        </>
      )}
    />
  )
}

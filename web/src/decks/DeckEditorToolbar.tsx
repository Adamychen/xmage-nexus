import type { ReactNode } from 'react'
import { DECK_EDITOR_VIEWS, type DeckEditorView, type DeckStacksGroup, type DeckStacksSort } from '../state/persistence'
import Button from '../ui/Button'
import Icon, { type IconName } from '../ui/Icon'
import Select from '../ui/Select'
import Tabs from '../ui/Tabs'
import { useTranslation } from '../i18n'
import { DeckDisplayMenu, type DeckDisplayMenuProps } from './DeckDisplayMenu'
import './DeckEditorToolbar.css'

export interface DeckEditorToolbarProps extends DeckDisplayMenuProps {
  quickAdd: ReactNode
  drawerOpen: boolean
  onToggleDrawer: () => void
  onViewChange: (view: DeckEditorView) => void
  onGroupChange: (group: DeckStacksGroup) => void
  sort: DeckStacksSort
  onSortChange: (sort: DeckStacksSort) => void
}

export const VIEW_META: Record<DeckEditorView, { icon: IconName; key: 'view_text' | 'view_table' | 'editor_view_piles' | 'view_grid' | 'view_images' }> = {
  text: { icon: 'columns', key: 'view_text' },
  table: { icon: 'table', key: 'view_table' },
  piles: { icon: 'piles', key: 'editor_view_piles' },
  grid: { icon: 'layoutGrid', key: 'view_grid' },
  images: { icon: 'images', key: 'view_images' },
}

export const DECK_GROUPS: { value: DeckStacksGroup; key: 'group_type' | 'group_cmc' | 'group_color' | 'group_identity' | 'group_edh' | 'group_rarity' | 'group_free' }[] = [
  { value: 'type', key: 'group_type' },
  { value: 'cmc', key: 'group_cmc' },
  { value: 'color', key: 'group_color' },
  { value: 'rarity', key: 'group_rarity' },
  { value: 'identity', key: 'group_identity' },
  { value: 'edh', key: 'group_edh' },
  { value: 'free', key: 'group_free' },
]

export function DeckEditorToolbar({ quickAdd, drawerOpen, onToggleDrawer, onViewChange, onGroupChange, sort, onSortChange, ...display }: DeckEditorToolbarProps) {
  const { t } = useTranslation()
  const { view, group } = display
  const caption = (name: string, value: string) => <><span className="deck-toolbar-caption">{name}</span> {value}</>
  const groupKey = DECK_GROUPS.find((g) => g.value === group)?.key ?? 'group_type'

  return (
    <div className="deck-editor-toolbar">
      {quickAdd}
      <Button variant={drawerOpen ? 'soft' : 'subtle'} icon="sliders" className="deck-editor-drawer-toggle" aria-expanded={drawerOpen} onClick={onToggleDrawer}>
        {t('decks', 'card_search')}
      </Button>

      <Tabs<DeckEditorView>
        className="deck-editor-views"
        variant="segmented"
        label={t('decks', 'editor_view')}
        value={view}
        onChange={onViewChange}
        items={DECK_EDITOR_VIEWS.map((id) => ({
          id,
          testId: `deck-view-${id}`,
          title: t('decks', VIEW_META[id].key),
          label: <><Icon name={VIEW_META[id].icon} size={16} /><span className="deck-view-name">{t('decks', VIEW_META[id].key)}</span></>,
        }))}
      />

      <Select
        className="deck-toolbar-select"
        data-testid="deck-group"
        aria-label={t('decks', 'editor_group')}
        value={group}
        onChange={onGroupChange}
        disabled={view === 'images'}
        summary={caption(t('decks', 'editor_group'), t('decks', groupKey))}
        options={DECK_GROUPS.map((g) => ({ value: g.value, label: t('decks', g.key) }))}
      />
      <Select
        className="deck-toolbar-select"
        data-testid="deck-sort"
        aria-label={t('decks', 'editor_sort')}
        value={sort}
        onChange={onSortChange}
        summary={caption(t('decks', 'editor_sort'), t('decks', sort === 'cmc' ? 'sort_cmc' : 'sort_name'))}
        options={[
          { value: 'cmc', label: t('decks', 'sort_cmc') },
          { value: 'name', label: t('decks', 'sort_name') },
        ]}
      />
      <DeckDisplayMenu {...display} />
    </div>
  )
}

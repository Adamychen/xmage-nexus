import { use, useState, useMemo } from 'react'
import ColorFilter from './ColorFilter'
import { DeckTile } from './DeckBox'
import MenuItem from '../ui/MenuItem'
import type { MetaDeckItem } from './metaDeckCatalog'
import { DeckInspectorModal } from './DeckInspectorModal'
import type { DeckV2 } from './types'
import { ALL_FORMATS } from './formatRules'
import Icon from '../ui/Icon'
import { useTranslation } from '../i18n'
import './DeckBrowser.css'
import Select from '../ui/Select'

let catalogLoad: Promise<MetaDeckItem[]> | undefined

/** TST-11: the catalogue is not part of what the page opens with. */
function loadDeckCatalog(): Promise<MetaDeckItem[]> {
  return (catalogLoad ??= import('./metaDeckCatalog').then((m) => m.META_DECK_CATALOG))
}

export function DeckBrowser({
  onCloneDeck,
  onOpenBuilder,
  onExport,
}: {
  onCloneDeck: (deck: MetaDeckItem | DeckV2) => Promise<DeckV2 | void>
  onOpenBuilder: (deckId: string) => void
  onExport: (deck: MetaDeckItem) => void
}) {
  const { t } = useTranslation()
  const catalog = use(loadDeckCatalog())
  const [search, setSearch] = useState('')
  const [formatFilter, setFormatFilter] = useState<string>('All Formats')
  const [archetypeFilter, setArchetypeFilter] = useState<string>('All Archetypes')
  const [colorFilter, setColorFilter] = useState<Set<string>>(new Set())
  const [inspectingDeck, setInspectingDeck] = useState<MetaDeckItem | null>(null)

  const toggleColor = (c: string) => {
    const next = new Set(colorFilter)
    if (next.has(c)) next.delete(c)
    else next.add(c)
    setColorFilter(next)
  }

  const filteredCatalog = useMemo(() => {
    return catalog.filter((d) => {
      if (formatFilter !== 'All Formats' && d.format !== formatFilter) return false
      if (archetypeFilter !== 'All Archetypes' && d.archetype !== archetypeFilter) return false

      if (colorFilter.size > 0) {
        const matchesColors = [...colorFilter].every((c) => d.colors.includes(c as never))
        if (!matchesColors) return false
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase()
        const nameMatch = d.name.toLowerCase().includes(q)
        const cardMatch = d.cards.some((c) => c.cardName.toLowerCase().includes(q))
        if (!nameMatch && !cardMatch) return false
      }

      return true
    })
  }, [catalog, search, formatFilter, archetypeFilter, colorFilter])

  const handleCopy = async (deck: MetaDeckItem | DeckV2) => {
    await onCloneDeck(deck)
  }

  const handleEdit = async (deck: MetaDeckItem | DeckV2) => {
    const cloned = await onCloneDeck(deck)
    onOpenBuilder(cloned?.id ?? deck.id)
  }

  return (
    <div className="deck-browser-container">
      <div className="menu-toolbar-row browser-filters-bar">
        <label className="menu-search">
          <Icon name="search" size={15} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common', 'search')}
            aria-label={t('common', 'search')}
          />
        </label>

        <Select
          value={formatFilter}
          onChange={setFormatFilter}
          className="decks-select"
          aria-label={t('lobby', 'filter_format_label')}
          options={[
            { value: 'All Formats', label: t('decks', 'filter_all_formats') },
            ...ALL_FORMATS.map((f) => ({ value: f, label: f })),
          ]}
        />

        <Select
          value={archetypeFilter}
          onChange={setArchetypeFilter}
          className="decks-select"
          aria-label={t('decks', 'browser_filter_archetype')}
          options={[
            { value: 'All Archetypes', label: t('common', 'all') },
            { value: 'Aggro', label: t('decks', 'browser_filter_aggro') },
            { value: 'Midrange', label: t('decks', 'browser_filter_midrange') },
            { value: 'Control', label: t('decks', 'browser_filter_control') },
            { value: 'Combo', label: t('decks', 'browser_filter_combo') },
            { value: 'Ramp', label: t('decks', 'browser_filter_ramp') },
            { value: 'Tribal', label: t('decks', 'browser_filter_tribal') },
            { value: 'Precon', label: t('decks', 'browser_filter_precon') },
          ]}
        />

        <ColorFilter selected={colorFilter} onToggle={toggleColor} />
      </div>

      <div className="decks-grid">
        {filteredCatalog.map((deck) => (
          <DeckTile
            key={deck.id}
            deck={deck}
            onOpen={() => setInspectingDeck(deck)}
            meta={<><span className="deck-box-format">{deck.format}</span><span className="deck-box-count">{deck.archetype}</span></>}
            menu={(
              <>
                <MenuItem role="menuitem" icon="copy" onClick={() => void handleCopy(deck)}>{t('decks', 'deck_copy_mine')}</MenuItem>
                <MenuItem role="menuitem" icon="download" onClick={() => onExport(deck)}>{t('decks', 'deck_export')}</MenuItem>
              </>
            )}
          />
        ))}
      </div>

      {inspectingDeck && (
        <DeckInspectorModal
          deck={inspectingDeck}
          onClose={() => setInspectingDeck(null)}
          onCopy={handleCopy}
          onEdit={handleEdit}
        />
      )}
    </div>
  )
}

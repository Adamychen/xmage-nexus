import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n'
import Icon from '../ui/Icon'
import { useEscape } from '../ui/useEscape'
import { ManaCost } from './ArenaManaSymbols'
import { buildScryfallQuery } from './filterQuery'
import { FORMAT_CONFIGS } from './formatRules'
import { useScryfallSearch, type ScryfallSearchCard } from './scryfallSearch'
import type { DeckFormat } from './types'
import { useXmageUnimplemented } from './useXmageImplemented'
import './QuickAddCard.css'

const MIN_LETTERS = 2
const MAX_HITS = 6
const NO_FILTERS = {
  colorFilter: new Set<string>(),
  typeFilter: new Set<string>(),
  cmcFilter: null,
  rarityFilter: new Set<never>(),
  keywordFilter: new Set<string>(),
  powerFilter: null,
  toughnessFilter: null,
  setFilter: null,
}

export function QuickAddCard({
  format,
  countMap,
  onAdd,
  onMoreFilters,
}: {
  format: DeckFormat
  countMap: Map<string, number>
  onAdd: (card: ScryfallSearchCard) => void
  onMoreFilters: () => void
}) {
  const { t, cardLang, lang } = useTranslation()
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const name = text.trim()
  const searching = name.length >= MIN_LETTERS
  const formatKey = (FORMAT_CONFIGS[format] ?? FORMAT_CONFIGS.Freeform).scryfallKey ?? null
  const query = searching ? buildScryfallQuery({ ...NO_FILTERS, rawQuery: name, formatKey }) : ''
  const { cards, loading, error } = useScryfallSearch(query, cardLang || lang, 300, 'edhrec')
  const hits = cards.slice(0, MAX_HITS)
  const unimplemented = useXmageUnimplemented(hits.map((card) => card.name))
  const shown = open && searching

  useEscape(() => setOpen(false), shown)

  useEffect(() => {
    if (!shown) return
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [shown])

  return (
    <div className="quick-add" ref={rootRef}>
      <label className="menu-search">
        <Icon name="search" size={15} />
        <input
          ref={inputRef}
          type="search"
          value={text}
          placeholder={t('decks', 'quick_add')}
          aria-label={t('decks', 'quick_add')}
          data-testid="quick-add"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setText(e.target.value)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || hits.length === 0 || loading) return
            e.preventDefault()
            onAdd(hits[0])
          }}
        />
      </label>
      {shown && (
        <div className="ui-popover quick-add-panel" data-testid="quick-add-results">
          {hits.map((card) => {
            const inDeck = countMap.get(card.name.toLowerCase()) ?? 0
            const notOnServer = unimplemented.has(card.name.toLowerCase())
            return (
              <button
                key={card.id}
                type="button"
                className="ui-menu-item quick-add-hit"
                data-unimplemented={notOnServer || undefined}
                title={notOnServer ? t('decks', 'card_not_implemented') : undefined}
                onClick={() => {
                  onAdd(card)
                  inputRef.current?.focus()
                }}
              >
                <span className="quick-add-name">
                  <span>{card.printed_name ?? card.name}</span>
                  {notOnServer && (
                    <small className="quick-add-missing">
                      <Icon name="alert" size={12} /> <span>{t('decks', 'card_not_implemented_short')}</span>
                    </small>
                  )}
                  {!notOnServer && <small>{card.type_line}</small>}
                </span>
                <ManaCost manaCost={card.mana_cost ?? card.card_faces?.[0]?.mana_cost} size={14} />
                {inDeck > 0 && <span className="quick-add-count">{t('decks', 'in_deck', { n: inDeck })}</span>}
                <Icon name="plus" size={14} />
              </button>
            )
          })}
          {hits.length === 0 && (
            <p className="quick-add-empty" role="status">
              {loading ? `${t('common', 'loading')}…` : error ?? t('decks', 'quick_none')}
            </p>
          )}
          <button
            type="button"
            className="ui-menu-item quick-add-more"
            onClick={() => {
              setOpen(false)
              onMoreFilters()
            }}
          >
            <Icon name="sliders" size={14} /> {t('decks', 'quick_more')}
          </button>
        </div>
      )}
    </div>
  )
}

import { useEffect, useRef, useState } from 'react'
import Button from '../ui/Button'
import Select from '../ui/Select'
import Tabs from '../ui/Tabs'
import Toggle from '../ui/Toggle'
import { useAnchoredPanel } from '../ui/anchoredPanel'
import { useEscape } from '../ui/useEscape'
import { useTranslation } from '../i18n'
import type { DeckEditorView, DeckStacksCopies, DeckStacksGroup } from '../state/persistence'
import { CardSizeSlider } from './CardSizeSlider'
import { canSeparateCreatures } from './stackColumns'
import { DECK_STACKS_SCALE_MAX, DECK_STACKS_SCALE_MIN, DECK_STACKS_SCALE_STEP } from './stacksScale'

export interface DeckDisplayMenuProps {
  view: DeckEditorView
  group: DeckStacksGroup
  copies: DeckStacksCopies
  onCopiesChange: (copies: DeckStacksCopies) => void
  separateCreatures: boolean
  onSeparateCreaturesChange: (separate: boolean) => void
  scale: number
  onScaleChange: (scale: number) => void
  oneColumn: boolean
  onOneColumnChange: (oneColumn: boolean) => void
}

export function DeckDisplayMenu({
  view, group, copies, onCopiesChange, separateCreatures, onSeparateCreaturesChange, scale, onScaleChange, oneColumn, onOneColumnChange,
}: DeckDisplayMenuProps) {
  const { t, cardLang, setCardLanguage, cardLanguages } = useTranslation()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const withCards = view === 'piles' || view === 'grid' || view === 'images'

  useEscape(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, open)
  useAnchoredPanel(open, triggerRef, panelRef, { align: 'end', matchWidth: false })

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element
      if (triggerRef.current?.contains(target) || target.closest('.ui-popover')) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  return (
    <div className="deck-display">
      <Button ref={triggerRef} variant="subtle" icon="settings" aria-expanded={open} data-testid="deck-display" onClick={() => setOpen((o) => !o)}>
        {t('decks', 'display')}
      </Button>
      {open && (
        <div ref={panelRef} className="ui-popover ui-popover--fixed deck-display-panel" role="group" aria-label={t('decks', 'display')}>
          {withCards && (
            <div className="deck-display-row" data-control="copies">
              <span>{t('decks', 'editor_copies')}</span>
              <Tabs<DeckStacksCopies>
                variant="segmented"
                size="sm"
                label={t('decks', 'editor_copies')}
                value={copies}
                onChange={onCopiesChange}
                items={[
                  { id: 'together', label: t('decks', 'copies_together') },
                  { id: 'separate', label: t('decks', 'copies_separate') },
                ]}
              />
            </div>
          )}
          {view === 'text' && (
            <div className="deck-display-row" data-control="layout">
              <span>{t('decks', 'text_layout')}</span>
              <Tabs<'columns' | 'one'>
                variant="segmented"
                size="sm"
                label={t('decks', 'text_layout')}
                value={oneColumn ? 'one' : 'columns'}
                onChange={(next) => onOneColumnChange(next === 'one')}
                items={[
                  { id: 'columns', label: t('decks', 'layout_columns') },
                  { id: 'one', label: t('decks', 'layout_one') },
                ]}
              />
            </div>
          )}
          {view === 'piles' && canSeparateCreatures(group) && (
            <div className="deck-display-row" data-control="separate-creatures">
              <Toggle checked={separateCreatures} onChange={onSeparateCreaturesChange} label={t('decks', 'toggle_separate_creatures')} />
            </div>
          )}
          {withCards && (
            <div className="deck-display-row">
              <CardSizeSlider value={scale} min={DECK_STACKS_SCALE_MIN} max={DECK_STACKS_SCALE_MAX} step={DECK_STACKS_SCALE_STEP} onChange={onScaleChange} />
            </div>
          )}
          <div className="deck-display-row">
            <span>{t('common', 'card_language')}</span>
            <Select
              value={cardLang}
              onChange={setCardLanguage}
              aria-label={t('common', 'card_language')}
              options={cardLanguages.map((cl) => ({ value: cl.code, label: `${cl.flag} ${cl.name}`, text: cl.name }))}
            />
          </div>
        </div>
      )}
    </div>
  )
}

import { useMemo, useState } from 'react'
import { parseAnyDeck } from './parseDck'
import type { DeckCard } from '../lobby/decks'
import type { DeckStackPiles } from './stackPiles'
import DialogShell from '../ui/DialogShell'
import Button from '../ui/Button'
import { useTranslation } from '../i18n'
import { countCards, DeckSourceBox, ImportOption, ImportPreview, ImportStatus, useDeckSource } from './DeckImportParts'

export interface ImportResult {
  cards: DeckCard[]
  sideboard: DeckCard[]
  commanders?: DeckCard[]
  stackPiles?: DeckStackPiles
  mode: 'add' | 'replace'
}

export function DeckImportModal({
  deckName,
  onImport,
  onClose,
}: {
  deckName: string
  onImport: (result: ImportResult) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const source = useDeckSource()
  const { text, setError } = source
  const [mode, setMode] = useState<'add' | 'replace'>('add')

  const parsed = useMemo(() => (text.trim() ? parseAnyDeck(text, deckName) : null), [text, deckName])
  const mainCount = countCards(parsed?.cards)
  const sideCount = countCards(parsed?.sideboard)
  const totalCount = mainCount + sideCount

  const handleSubmit = () => {
    if (!parsed || totalCount === 0) {
      setError(t('errors', 'deck_parse_failed'))
      return
    }
    onImport({
      cards: parsed.cards,
      sideboard: parsed.sideboard,
      commanders: parsed.commanders,
      stackPiles: parsed.stackPiles,
      mode,
    })
    onClose()
  }

  const modeLabel = mode === 'replace' ? t('decks', 'import_mode_replace') : t('decks', 'import_mode_add')

  return (
    <DialogShell
      labelledBy="deck-import-title"
      titleId="deck-import-title"
      size="lg"
      legacyPanelClass={`deck-import-modal${source.isDragOver ? ' drag-over' : ''}`}
      title={t('decks', 'import_deck')}
      onClose={onClose}
      onBackdropClick={onClose}
      sectionProps={source.dropProps}
      actions={(
        <>
          <Button variant="subtle" className="import-action-start import-action-cancel" onClick={onClose}>{t('common', 'cancel')}</Button>
          <Button variant="primary" icon={mode === 'replace' ? 'refresh' : 'plus'} data-testid="import-submit-btn" disabled={totalCount === 0} onClick={handleSubmit}>
            {modeLabel}{totalCount > 0 ? ` (${totalCount} ${t('decks', 'total_cards')})` : ''}
          </Button>
        </>
      )}
    >
      <div className="deck-import-body">
        <ImportPreview deck={parsed}>
          <strong className="import-preview-name">{deckName}</strong>
          {parsed && totalCount > 0 ? (
            <ImportStatus tone="success">{t('decks', 'import_recognized', { mainCount: String(mainCount), sideCount: String(sideCount) })}</ImportStatus>
          ) : text.trim() ? (
            <ImportStatus tone="warning">{t('errors', 'deck_parse_failed')}</ImportStatus>
          ) : (
            <ImportStatus>{t('decks', 'import_waiting')}</ImportStatus>
          )}
          <div className="import-options" role="radiogroup" aria-label={t('decks', 'import_deck')}>
            <ImportOption group="import-mode" selected={mode === 'add'} onSelect={() => setMode('add')} title={t('decks', 'import_mode_add')} />
            <ImportOption group="import-mode" selected={mode === 'replace'} onSelect={() => setMode('replace')} title={t('decks', 'import_mode_replace')} />
          </div>
        </ImportPreview>
        <DeckSourceBox
          source={source}
          label={t('decks', 'import_hint')}
          placeholder={t('lobby', 'join_import_cards_placeholder')}
          formats={t('decks', 'import_formats')}
        />
      </div>
    </DialogShell>
  )
}

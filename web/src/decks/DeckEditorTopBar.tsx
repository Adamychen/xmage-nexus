import { useId, useRef, useState } from 'react'
import type { DeckV2 } from './types'
import { ALL_FORMATS, FORMAT_CONFIGS } from './formatRules'
import type { ValidationIssue } from './formatRules'
import type { DeckExportKind } from './exportDeckFile'
import { DeckExportDialog } from './DeckExportDialog'
import { ManaPip } from './ArenaManaSymbols'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import Select from '../ui/Select'
import DropdownMenu from '../ui/DropdownMenu'
import MenuItem from '../ui/MenuItem'
import { useAnchoredPanel } from '../ui/anchoredPanel'
import { useEscape } from '../ui/useEscape'
import { useTranslation } from '../i18n'
import './DeckEditorTopBar.css'

export interface DeckEditorTopBarProps {
  name: string
  onNameChange: (name: string) => void
  format: DeckV2['format']
  onFormatChange: (format: DeckV2['format']) => void
  coverArtUrl?: string | null
  colors: readonly string[]
  mainCount: number
  sideCount: number
  issues: ValidationIssue[]
  saveState: 'idle' | 'saving' | 'saved' | 'error'
  onRetrySave: () => void
  onBack: () => void
  deck: DeckV2
  onImport: () => void
  onSample: () => void
  onDone: () => void
}

export const EXPORT_KINDS: { kind: DeckExportKind; label: string; icon: 'save' | 'clipboard' | 'file' }[] = [
  { kind: 'dck', label: '.dck', icon: 'save' },
  { kind: 'arena', label: 'Arena', icon: 'clipboard' },
  { kind: 'txt', label: 'Plain', icon: 'file' },
  { kind: 'dek', label: '.dek', icon: 'file' },
]

export function legalityOf(format: DeckV2['format'], mainCount: number, issues: ValidationIssue[]): { isValid: boolean; shortBy: number; message: string | undefined } {
  const config = FORMAT_CONFIGS[format] ?? FORMAT_CONFIGS.Freeform
  const shortBy = config.minMain - mainCount
  const firstError = issues.find((i) => i.severity === 'error')
  const isValid = !firstError && shortBy <= 0
  return { isValid, shortBy, message: (firstError ?? issues[0])?.message }
}

export function DeckEditorTopBar({
  name,
  onNameChange,
  format,
  onFormatChange,
  coverArtUrl,
  colors,
  mainCount,
  sideCount,
  issues,
  saveState,
  onRetrySave,
  onBack,
  deck,
  onImport,
  onSample,
  onDone,
}: DeckEditorTopBarProps) {
  const { t } = useTranslation()
  const issuesId = useId()
  const chipRef = useRef<HTMLButtonElement>(null)
  const issuesRef = useRef<HTMLDivElement>(null)
  const [issuesOpen, setIssuesOpen] = useState(false)
  const [exportKind, setExportKind] = useState<DeckExportKind | null>(null)

  const legality = legalityOf(format, mainCount, issues)
  const isValid = legality.isValid
  const chipText = isValid ? t('decks', 'legal_in', { format }) : legality.shortBy > 0 ? t('decks', 'cards_short', { n: legality.shortBy }) : legality.message
  const chipClass = `deck-editor-legality ${isValid ? 'is-valid' : 'is-invalid'}`
  const chipBody = <><Icon name={isValid ? 'check' : 'alert'} size={15} /> {chipText}</>
  const showIssues = issuesOpen && issues.length > 0

  useEscape(() => {
    setIssuesOpen(false)
    chipRef.current?.focus()
  }, showIssues)
  useAnchoredPanel(showIssues, chipRef, issuesRef, { align: 'start', matchWidth: false })

  return (
    <header className="deck-hero">
      {coverArtUrl && <img src={coverArtUrl} alt="" className="deck-hero-art" />}
      <div className="deck-hero-body">
        <Button variant="link" icon="chevronLeft" className="deck-hero-back builder-back" onClick={onBack}>
          {t('decks', 'my_decks')}
        </Button>
        <input
          className="deck-hero-name"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={t('decks', 'builder_deck_name_placeholder')}
          aria-label={t('decks', 'builder_deck_name_placeholder')}
          title={t('decks', 'builder_deck_name_placeholder')}
        />

        <div className="deck-hero-meta">
          <Select
            value={format}
            onChange={onFormatChange}
            className="deck-editor-format"
            aria-label={t('lobby', 'filter_format_label')}
            options={ALL_FORMATS.map((f) => ({ value: f, label: f }))}
          />
          {colors.length > 0 && (
            <span className="deck-hero-pips">{colors.map((c) => <ManaPip key={c} symbol={c} size={17} />)}</span>
          )}
          <span className="deck-editor-counts">
            {mainCount} {t('decks', 'zone_main')} · {sideCount} {t('decks', 'sideboard')}
          </span>
          {issues.length > 0 ? (
            <button
              type="button"
              ref={chipRef}
              className={chipClass}
              onClick={() => setIssuesOpen((open) => !open)}
              aria-expanded={showIssues}
              aria-controls={showIssues ? issuesId : undefined}
            >
              {chipBody}
            </button>
          ) : (
            <span className={chipClass}>{chipBody}</span>
          )}
          <span className="deck-editor-save" role="status" aria-live="polite">
            {saveState === 'error' && (
              <Button variant="soft-danger" size="sm" className="deck-editor-save-retry" onClick={onRetrySave}>
                {t('decks', 'save_failed_retry')}
              </Button>
            )}
            {saveState === 'saving' && t('decks', 'builder_saving')}
            {saveState === 'saved' && t('decks', 'builder_saved')}
          </span>
        </div>

        {showIssues && (
          <div
            ref={issuesRef}
            className="ui-popover ui-popover--fixed deck-editor-issues"
            id={issuesId}
            role="region"
            aria-label={t('decks', 'builder_legality_issues')}
          >
            <b>{t('decks', 'builder_legality_issues')}</b>
            <ul>
              {issues.map((issue, idx) => (
                <li key={`${issue.type}-${idx}`} className={`is-${issue.severity}`}>{issue.message}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="deck-hero-actions">
          <Button icon="hand" onClick={onSample}>{t('decks', 'builder_sample')}</Button>
          <Button icon="download" onClick={onImport} title={t('decks', 'import_hint')}>{t('decks', 'import_deck')}</Button>
          <DropdownMenu
            label={t('decks', 'deck_export')}
            icon="upload"
            direction="down"
            align="start"
            className="deck-editor-export"
            data-testid="deck-editor-export"
          >
            {EXPORT_KINDS.map((item) => (
              <MenuItem key={item.kind} role="menuitem" icon={item.icon} onClick={() => setExportKind(item.kind)}>
                {item.label}
              </MenuItem>
            ))}
          </DropdownMenu>
          <Button variant="primary" className="deck-editor-done" data-testid="builder-done" onClick={onDone}>
            {t('common', 'done')}
          </Button>
        </div>
      </div>
      {exportKind && <DeckExportDialog deck={deck} kind={exportKind} onClose={() => setExportKind(null)} />}
    </header>
  )
}

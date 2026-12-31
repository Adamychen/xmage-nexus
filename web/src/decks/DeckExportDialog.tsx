import { useEffect, useMemo, useRef, useState } from 'react'
import DialogShell from '../ui/DialogShell'
import Button from '../ui/Button'
import Checkbox from '../ui/Checkbox'
import Tabs from '../ui/Tabs'
import { useTranslation } from '../i18n'
import { setSetting } from '../state/actions'
import { useSettings } from '../state/selectors'
import { deckExportText, downloadDeckExport, EXPORT_PRINTINGS, exportKeepsPrintings, type DeckExportKind, type ExportableDeck } from './exportDeckFile'
import './DeckExportDialog.css'

const KIND_LABELS: Record<DeckExportKind, string> = { dck: '.dck', arena: 'Arena', txt: 'Plain', dek: '.dek' }
const EXPORT_KINDS: DeckExportKind[] = ['arena', 'dck', 'txt', 'dek']

export function DeckExportDialog({ deck, kind: initialKind = 'arena', onClose }: { deck: ExportableDeck; kind?: DeckExportKind; onClose: () => void }) {
  const { t } = useTranslation()
  const [kind, setKind] = useState<DeckExportKind>(initialKind)
  const { deckExportPrintings } = useSettings()
  const printings = EXPORT_PRINTINGS[kind]
  const text = useMemo(() => deckExportText(deck, kind, deckExportPrintings), [deck, kind, deckExportPrintings])
  const textRef = useRef<HTMLTextAreaElement>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const id = setTimeout(() => setCopied(false), 1400)
    return () => clearTimeout(id)
  }, [copied])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
    } catch {
      textRef.current?.focus()
      textRef.current?.select()
    }
  }

  return (
    <DialogShell
      labelledBy="deck-export-title"
      titleId="deck-export-title"
      testId="deck-export-dialog"
      title={`${t('decks', 'deck_export')} · ${deck.name}`}
      onClose={onClose}
      onBackdropClick={onClose}
      actions={(
        <>
          <Button variant="secondary" icon="download" onClick={() => downloadDeckExport(deck, kind, text)} data-testid="deck-export-download">
            {t('common', 'download')}
          </Button>
          <Button variant="primary" icon="clipboard" onClick={() => { void copy() }} data-testid="deck-export-copy">
            {copied ? `✓ ${t('common', 'copied')}` : t('common', 'copy')}
          </Button>
        </>
      )}
    >
      <Tabs
        variant="segmented"
        size="sm"
        className="deck-export-kinds"
        label={t('decks', 'export_deck')}
        value={kind}
        onChange={setKind}
        items={EXPORT_KINDS.map((id) => ({ id, label: KIND_LABELS[id] }))}
      />
      <textarea
        ref={textRef}
        className="deck-export-text"
        aria-label={`${t('decks', 'export_deck')} · ${KIND_LABELS[kind]}`}
        value={text}
        readOnly
        spellCheck={false}
        onFocus={(e) => e.currentTarget.select()}
        data-testid="deck-export-text"
      />
      <Checkbox
        className="deck-export-printings"
        checked={exportKeepsPrintings(kind, deckExportPrintings)}
        disabled={printings !== 'optional'}
        onChange={(keep) => setSetting('deckExportPrintings', keep)}
        label={t('decks', 'export_printings')}
        description={t('decks', printings === 'always' ? 'export_printings_always' : printings === 'never' ? 'export_printings_never' : 'export_printings_desc')}
        inputTestId="deck-export-printings"
      />
    </DialogShell>
  )
}

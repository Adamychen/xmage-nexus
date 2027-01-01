import { useEffect, useId, useRef, useState, type DragEvent, type HTMLAttributes, type ReactNode } from 'react'
import { deckCoverCard, type JoinDeck } from '../lobby/joinDeckFit'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import { useTranslation } from '../i18n'
import type { Deck, DeckCard } from '../lobby/decks'
import { ManaPip } from './ArenaManaSymbols'
import { useCardArtUrl } from './useCardArtUrl'
import './DeckBox.css'
import './DeckImportModal.css'

const COVER_DELAY_MS = 400
const DECK_FILES = '.dck,.txt,.dec,.cod,.o8d,.dek,.mtga,.mwdeck,.draft,.json'

export function countCards(cards: DeckCard[] | undefined): number {
  return cards?.reduce((sum, c) => sum + c.amount, 0) ?? 0
}

export function useDeckSource(initialText = '', onFileName?: (name: string) => void) {
  const { t } = useTranslation()
  const [text, setTextState] = useState(initialText)
  const [error, setError] = useState<string | null>(null)
  const [isDragOver, setIsDragOver] = useState(false)

  const setText = (next: string) => {
    setTextState(next)
    setError(null)
  }

  const readClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText()
      if (typeof clip === 'string' && clip.trim()) setText(clip)
      else setError(t('errors', 'deck_read_failed'))
    } catch {
      setError(t('errors', 'deck_read_failed'))
    }
  }

  const readFile = async (file: File) => {
    try {
      setText(await file.text())
      onFileName?.(file.name.replace(/\.[^./]+$/, ''))
    } catch {
      setError(`${t('errors', 'deck_read_failed')}: ${file.name}`)
    }
  }

  const dropProps: Omit<HTMLAttributes<HTMLElement>, 'className'> = {
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setIsDragOver(true)
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsDragOver(false)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setIsDragOver(false)
      const file = e.dataTransfer.files?.[0]
      if (file) void readFile(file)
    },
  }

  return { text, setText, error, setError, isDragOver, readClipboard, readFile, dropProps }
}

export function DeckSourceBox({
  source,
  label,
  placeholder,
  formats,
}: {
  source: ReturnType<typeof useDeckSource>
  label: string
  placeholder: string
  formats: string
}) {
  const { t } = useTranslation()
  const textareaId = useId()
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const { text, setText, error, isDragOver, readClipboard, readFile } = source
  const filled = text.trim() !== ''

  return (
    <div className="import-source">
      <div className="import-source-bar">
        <label
          className={`ui-btn ui-btn--md ui-btn--${filled ? 'secondary' : 'primary'} import-file-btn`}
          data-testid="import-file-btn"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              fileInputRef.current?.click()
            }
          }}
        >
          <Icon name="folder" size={15} /> {t('decks', 'import_choose_file')}
          <input
            ref={fileInputRef}
            type="file"
            tabIndex={-1}
            className="visually-hidden"
            accept={DECK_FILES}
            onChange={async (e) => {
              const input = e.currentTarget
              const file = e.target.files?.[0]
              if (file) await readFile(file)
              input.value = ''
            }}
          />
        </label>
        <Button icon="clipboard" data-testid="import-paste-btn" onClick={() => void readClipboard()}>
          {t('decks', 'import_paste')}
        </Button>
      </div>

      <div className="import-source-head">
        <label className="ui-field-label" htmlFor={textareaId}>{label}</label>
        {filled && (
          <Button variant="link" size="sm" onClick={() => setText('')}>{t('common', 'clear')}</Button>
        )}
      </div>
      <div className="deck-import-textarea-wrap">
        <textarea
          id={textareaId}
          className="deck-import-textarea"
          placeholder={placeholder}
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          autoFocus
        />
        {isDragOver && (
          <div className="import-drop-overlay">
            <Icon name="download" size={28} />
            <span>{t('decks', 'builder_drag_hint')}</span>
          </div>
        )}
      </div>
      {error ? <p className="deck-import-error" role="alert">{error}</p> : <p className="import-formats">{formats}</p>}
    </div>
  )
}

function useSettled<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return settled
}

export function ImportPreview({ deck, colors, children }: { deck: Deck | null; colors?: string[]; children: ReactNode }) {
  const settled = useSettled(deck, COVER_DELAY_MS)
  const art = useCardArtUrl(deck && settled ? deckCoverCard(settled as JoinDeck) : null)
  const empty = !deck || deck.cards.length === 0

  return (
    <aside className={`import-preview${empty ? ' is-empty' : ''}`}>
      <div className={`import-preview-art${empty ? '' : ' deck-box-art'}`} aria-hidden="true">
        {!empty && art ? <img key={art} src={art} alt="" /> : <Icon name="layers" size={34} />}
        {colors && colors.length > 0 && (
          <span className="import-preview-colors">{colors.map((c) => <ManaPip key={c} symbol={c} size={18} />)}</span>
        )}
      </div>
      <div className="import-preview-info">{children}</div>
    </aside>
  )
}

export function ImportStatus({ tone = 'idle', children }: { tone?: 'idle' | 'success' | 'warning'; children: ReactNode }) {
  return <p className={`import-badge ${tone}`} role="status">{children}</p>
}

export function ImportOption({
  group,
  selected,
  onSelect,
  title,
  description,
  testId,
}: {
  group: string
  selected: boolean
  onSelect: () => void
  title: string
  description?: string
  testId?: string
}) {
  return (
    <label className={`import-option${selected ? ' selected' : ''}`}>
      <input type="radio" name={group} checked={selected} onChange={onSelect} data-testid={testId} />
      <span>
        <strong>{title}</strong>
        {description && <small>{description}</small>}
      </span>
    </label>
  )
}

export function ImportCardList({ title, cards }: { title: string; cards: DeckCard[] }) {
  if (cards.length === 0) return null
  return (
    <section className="import-card-list">
      <h3>{title} <span>{countCards(cards)}</span></h3>
      <ul>
        {cards.map((c, i) => (
          <li key={`${c.cardName}-${c.setCode}-${c.cardNumber}-${i}`}>
            <span className="import-card-count">{c.amount}</span>
            <span className="import-card-name">{c.cardName}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

import Select from '../ui/Select'
import { useMemo, useRef, useState } from 'react'
import { parseAnyDeck } from './parseDck'
import { loadDeckFromOnlineSource } from './onlineDeckService'
import { applyRealNames, withRealCardNames } from './alternateNames'
import type { DeckFormat, DeckV2 } from './types'
import { ALL_FORMATS, validateDeckForFormat } from './formatRules'
import {
  countUnresolved,
  resolveDeckPrintings,
  suggestFormat,
  isCommanderDeckFormat,
  type PrintingStrategy,
  type ResolveResult,
} from './importResolve'
import type { CardStripMeta } from './ArenaCardStrip'
import Icon from '../ui/Icon'
import DialogShell from '../ui/DialogShell'
import { useTranslation } from '../i18n'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Input from '../ui/Input'
import { countCards, DeckSourceBox, ImportCardList, ImportOption, ImportPreview, ImportStatus, useDeckSource } from './DeckImportParts'
import './ImportDeckDialog.css'

const ONLINE_URL_PATTERN = /(moxfield\.com\/decks\/|archidekt\.com\/decks\/)/i

type Step = 'source' | 'setup' | 'review'
type SetupStrategy = PrintingStrategy

const STEP_LABEL = {
  source: 'import_step_source',
  setup: 'import_step_setup',
  review: 'import_step_review',
} as const

const PRINTING_LABEL = {
  default: ['import_printing_default', 'import_printing_default_desc'],
  oldest: ['import_printing_oldest', 'import_printing_oldest_desc'],
  set: ['import_printing_set', 'import_printing_set_desc'],
  keep: ['import_printing_keep', 'import_printing_keep_desc'],
} as const

const PREFS_KEY = 'xmage.import.prefs.v1'

function readPrefs(): { strategy: SetupStrategy; setCode: string } {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
    const strategy = ['default', 'oldest', 'set', 'keep'].includes(raw.strategy) ? raw.strategy : 'default'
    return { strategy, setCode: typeof raw.setCode === 'string' ? raw.setCode : '' }
  } catch {
    return { strategy: 'default', setCode: '' }
  }
}

function writePrefs(strategy: SetupStrategy, setCode: string) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ strategy, setCode }))
  } catch {
    // preferences are a convenience only
  }
}

export function ImportDeckDialog({
  onImport,
  onClose,
  initialText = '',
  initialName = '',
}: {
  onImport: (deck: DeckV2) => Promise<void> | void
  onClose: () => void
  initialText?: string
  initialName?: string
}) {
  const { t } = useTranslation()
  const [name, setName] = useState(initialName)
  const source = useDeckSource(initialText, (fileName) => setName((current) => (current.trim() ? current : fileName)))
  const { text, error, setError } = source
  const [step, setStep] = useState<Step>('source')
  const [draft, setDraft] = useState<DeckV2 | null>(null)
  const [format, setFormat] = useState<DeckFormat>('Standard')
  const [suggested, setSuggested] = useState<DeckFormat>('Standard')
  const prefs = useMemo(readPrefs, [])
  const [strategy, setStrategy] = useState<SetupStrategy>(prefs.strategy)
  const [setCode, setSetCode] = useState(prefs.setCode)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<ResolveResult | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)

  const isOnlineUrl = ONLINE_URL_PATTERN.test(text.trim())

  const localPreview = useMemo(() => {
    if (!text.trim() || isOnlineUrl) return null
    return parseAnyDeck(text, name.trim() || t('decks', 'import_placeholder'))
  }, [text, name, isOnlineUrl, t])

  const mainCount = countCards(localPreview?.cards)
  const sideCount = countCards(localPreview?.sideboard)

  const handleSubmit = async () => {
    if (!text.trim()) {
      setError(t('errors', 'deck_parse_failed'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const deck = await loadDeckFromOnlineSource(text, name.trim())
      if (!deck) {
        setError(t('errors', 'deck_parse_failed'))
        return
      }
      await onImport(await withRealCardNames(deck))
      onClose()
    } catch {
      setError(t('errors', 'connection_failed'))
    } finally {
      setBusy(false)
    }
  }

  const handleNext = async () => {
    if (!text.trim()) {
      setError(t('errors', 'deck_parse_failed'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      const deck = await loadDeckFromOnlineSource(text, name.trim())
      if (!deck) {
        setError(t('errors', 'deck_parse_failed'))
        return
      }
      const guess = suggestFormat({ cards: deck.cards, sideboard: deck.sideboard, commanders: deck.commanders })
      setDraft(deck)
      setName(deck.name)
      setSuggested(guess)
      setFormat(guess)
      setResult(null)
      setStep('setup')
    } catch {
      setError(t('errors', 'connection_failed'))
    } finally {
      setBusy(false)
    }
  }

  const handleResolve = async () => {
    if (!draft) return
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setError(null)
    writePrefs(strategy, setCode)
    try {
      const res = await resolveDeckPrintings(
        { cards: draft.cards, sideboard: draft.sideboard, commanders: draft.commanders },
        {
          strategy,
          setCode: setCode.trim() || undefined,
          signal: controller.signal,
          onProgress: (done, total) => setProgress({ done, total }),
        },
      )
      if (controller.signal.aborted) return
      setResult(res)
      setStep('review')
    } catch {
      setError(t('errors', 'connection_failed'))
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const finalDeck = useMemo<DeckV2 | null>(() => {
    if (!draft) return null
    const cards = result?.cards ?? draft.cards
    const sideboard = result?.sideboard ?? draft.sideboard
    const commanders = result?.commanders ?? draft.commanders
    const commander = isCommanderDeckFormat(format) ? commanders?.[0] : undefined
    const partner = isCommanderDeckFormat(format) ? commanders?.[1] : undefined
    return {
      ...applyRealNames(draft, result?.nameFixes ?? []),
      name: name.trim() || draft.name,
      format,
      cards,
      sideboard,
      commanders,
      coverCard: commander ?? cards[0],
      commanderCard: commander,
      partnerCard: partner,
    }
  }, [draft, result, format, name])

  const metaByName: Map<string, CardStripMeta> = result?.metaByName ?? new Map()
  const validation = useMemo(
    () => (finalDeck ? validateDeckForFormat(finalDeck, metaByName) : null),
    [finalDeck, metaByName],
  )

  const removeUnresolved = (cardName: string) => {
    if (!result) return
    const keep = (c: { cardName: string }) => c.cardName !== cardName
    setResult({
      ...result,
      cards: result.cards.filter(keep),
      sideboard: result.sideboard.filter(keep),
      commanders: result.commanders?.filter(keep),
      unresolved: result.unresolved.filter((n) => n !== cardName),
    })
  }

  const handleCreate = async () => {
    if (!finalDeck) return
    setBusy(true)
    try {
      await onImport(finalDeck)
      onClose()
    } catch {
      setError(t('errors', 'connection_failed'))
    } finally {
      setBusy(false)
    }
  }

  const goBack = () => {
    abortRef.current?.abort()
    setError(null)
    setStep(step === 'review' ? 'setup' : 'source')
  }

  const missingPrintings = draft
    ? countUnresolved({ cards: draft.cards, sideboard: draft.sideboard, commanders: draft.commanders })
    : 0
  const colors = useMemo(() => {
    if (!finalDeck || !result) return []
    const found = new Set(finalDeck.cards.flatMap((c) => result.metaByName.get(c.cardName.toLowerCase())?.colorIdentity ?? []))
    return ['W', 'U', 'B', 'R', 'G'].filter((c) => found.has(c))
  }, [finalDeck, result])
  const steps: Step[] = ['source', 'setup', 'review']
  const stepIndex = steps.indexOf(step)

  const status = step === 'source'
    ? isOnlineUrl
      ? <ImportStatus tone="success">{t('decks', 'import_url_detected')}</ImportStatus>
      : localPreview && mainCount + sideCount > 0
        ? <ImportStatus tone="success">{t('decks', 'import_recognized', { mainCount: String(mainCount), sideCount: String(sideCount) })}</ImportStatus>
        : text.trim()
          ? <ImportStatus tone="warning">{t('errors', 'deck_parse_failed')}</ImportStatus>
          : <ImportStatus>{t('decks', 'import_waiting')}</ImportStatus>
    : finalDeck && (
      <ImportStatus tone="success">
        {t('decks', 'import_review_size', { main: String(countCards(finalDeck.cards)), side: String(countCards(finalDeck.sideboard)) })}
      </ImportStatus>
    )

  const actions = step === 'source' ? (
    <>
      <Button variant="subtle" className="import-action-start import-action-cancel" onClick={onClose}>{t('common', 'cancel')}</Button>
      <Button data-testid="import-submit-btn" title={t('decks', 'import_quick_hint')} disabled={busy || !text.trim()} onClick={() => void handleSubmit()}>
        {t('decks', 'import_quick')}
      </Button>
      <Button variant="primary" data-testid="import-next-btn" disabled={busy || !text.trim()} onClick={() => void handleNext()}>
        {busy ? t('common', 'loading') : t('decks', 'import_next')}
      </Button>
    </>
  ) : step === 'setup' ? (
    <>
      <Button variant="subtle" className="import-action-start" onClick={goBack} disabled={busy}>{t('decks', 'import_back')}</Button>
      <Button variant="primary" data-testid="import-resolve-btn" disabled={busy || (strategy === 'set' && !setCode.trim())} onClick={() => void handleResolve()}>
        {busy ? t('common', 'loading') : t('decks', 'import_review_btn')}
      </Button>
    </>
  ) : (
    <>
      <Button variant="subtle" className="import-action-start" onClick={goBack} disabled={busy}>{t('decks', 'import_back')}</Button>
      <Button variant="primary" icon="check" data-testid="import-create-btn" disabled={busy || !finalDeck || finalDeck.cards.length === 0} onClick={() => void handleCreate()}>
        {t('decks', 'import_create')}
      </Button>
    </>
  )

  return (
    <DialogShell
      labelledBy="import-deck-title"
      titleId="import-deck-title"
      size="lg"
      legacyPanelClass={`deck-import-modal${source.isDragOver ? ' drag-over' : ''}`}
      title={t('decks', 'import_deck')}
      onClose={onClose}
      onBackdropClick={onClose}
      sectionProps={source.dropProps}
      actions={actions}
    >
      <ol className="import-stepper" aria-label={t('decks', 'import_deck')}>
        {steps.map((s, idx) => (
          <li
            key={s}
            className={`import-step${idx === stepIndex ? ' active' : ''}${idx < stepIndex ? ' done' : ''}`}
            aria-current={idx === stepIndex ? 'step' : undefined}
          >
            {t('decks', STEP_LABEL[s])}
          </li>
        ))}
      </ol>

      <div className="deck-import-body">
        <ImportPreview deck={step === 'source' ? localPreview : finalDeck} colors={colors}>
          <Field label={t('decks', 'import_deck_name_label')}>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('decks', 'import_placeholder')} />
          </Field>
          {status}
          {step === 'review' && finalDeck && result && (
            <ul className="import-facts">
              <li>{finalDeck.format}</li>
              {isCommanderDeckFormat(format) && finalDeck.commanderCard && (
                <li>{t('decks', 'import_review_commander', { name: finalDeck.commanderCard.cardName })}</li>
              )}
              {result.resolved > 0 && <li>{t('decks', 'import_review_resolved', { count: String(result.resolved) })}</li>}
            </ul>
          )}
        </ImportPreview>

        {step === 'source' && (
          <DeckSourceBox
            source={source}
            label={t('decks', 'import_textarea_label')}
            placeholder={t('decks', 'import_textarea_placeholder')}
            formats={t('decks', 'import_formats_with_url')}
          />
        )}

      {step === 'setup' && draft && (
        <div className="import-step-body" data-testid="import-step-setup">
          <Field label={t('decks', 'import_setup_format')} hint={t('decks', 'import_setup_format_detected', { format: suggested })}>
            <Select
              className="import-format-select"
              data-testid="import-format-select"
              value={format}
              onChange={setFormat}
              options={ALL_FORMATS.map((f) => ({ value: f, label: `${f}${f === suggested ? ' ✓' : ''}`, text: f }))}
            />
          </Field>

          <fieldset className="import-printing-group">
            <legend className="ui-field-label">{t('decks', 'import_setup_printing')}</legend>
            {missingPrintings === 0 && (
              <span className="import-hint-text">{t('decks', 'import_setup_all_printed')}</span>
            )}
            <div className="import-options">
              {(['default', 'oldest', 'set', 'keep'] as const).map((opt) => (
                <ImportOption
                  key={opt}
                  group="import-printing"
                  selected={strategy === opt}
                  onSelect={() => setStrategy(opt)}
                  title={t('decks', PRINTING_LABEL[opt][0])}
                  description={t('decks', PRINTING_LABEL[opt][1])}
                  testId={`import-printing-${opt}`}
                />
              ))}
            </div>
            {strategy === 'set' && (
              <Input
                className="import-set-input"
                data-testid="import-set-input"
                value={setCode}
                maxLength={6}
                onChange={(e) => setSetCode(e.target.value.replace(/[^a-zA-Z0-9]/g, ''))}
                placeholder={t('decks', 'import_set_placeholder')}
              />
            )}
          </fieldset>

          {busy && progress && (
            <div className="import-progress" role="status" aria-live="polite">
              <div className="import-progress-bar">
                <div style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <span>{t('decks', 'import_resolving', { done: String(progress.done), total: String(progress.total) })}</span>
            </div>
          )}
          {error && <p className="deck-import-error" role="alert">{error}</p>}
        </div>
      )}

      {step === 'review' && finalDeck && result && (
        <div className="import-step-body" data-testid="import-step-review">
          {validation && validation.issues.length === 0 && result.metaByName.size > 0 && (
            <p className="import-legal"><Icon name="check" size={16} /> {t('decks', 'import_review_legal_ok', { format: finalDeck.format })}</p>
          )}
          {validation && validation.issues.length > 0 && (
            <div className="import-review-block warning">
              <div className="import-review-title"><Icon name="alert" size={15} /> {t('decks', 'import_review_issues', { format: finalDeck.format })}</div>
              <ul className="import-review-list">
                {validation.issues.slice(0, 12).map((iss, k) => (
                  <li key={k}><span>{iss.message}</span></li>
                ))}
              </ul>
              <span className="import-hint-text">{t('decks', 'import_review_issues_hint')}</span>
            </div>
          )}

          {result.renamed.length > 0 && (
            <div className="import-review-block" data-testid="import-renamed">
              <div className="import-review-title">{t('decks', 'import_review_renamed', { count: String(result.renamed.length) })}</div>
              <ul className="import-review-list">
                {result.renamed.map(({ from, to }) => (
                  <li key={from}><span>{from} → {to}</span></li>
                ))}
              </ul>
              <span className="import-hint-text">{t('decks', 'import_review_renamed_hint')}</span>
            </div>
          )}

          {result.fellBack.length > 0 && (
            <div className="import-review-block">
              <div className="import-review-title">{t('decks', 'import_review_fallback', { count: String(result.fellBack.length) })}</div>
              <div className="import-review-names">{result.fellBack.join(', ')}</div>
            </div>
          )}

          {result.unresolved.length > 0 && (
            <div className="import-review-block warning" data-testid="import-unresolved">
              <div className="import-review-title">{t('decks', 'import_review_unresolved', { count: String(result.unresolved.length) })}</div>
              <ul className="import-review-list">
                {result.unresolved.map((n) => (
                  <li key={n}>
                    <span>{n}</span>
                    <Button variant="link" size="sm" onClick={() => removeUnresolved(n)}>
                      {t('decks', 'import_review_remove')}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.unanswered.length > 0 && (
            <div className="import-review-block warning" data-testid="import-unanswered">
              <div className="import-review-title">{t('decks', 'import_review_unanswered', { count: String(result.unanswered.length) })}</div>
              <div className="import-review-names">{result.unanswered.join(', ')}</div>
              <span className="import-hint-text">{t('decks', 'import_review_unanswered_hint')}</span>
              <div>
                <Button variant="subtle" size="sm" data-testid="import-retry-btn" disabled={busy}
                  onClick={() => void handleResolve()}>
                  {busy && progress ? t('decks', 'import_resolving', { done: String(progress.done), total: String(progress.total) }) : t('decks', 'import_review_retry')}
                </Button>
              </div>
            </div>
          )}

          <ImportCardList title={t('decks', 'zone_main')} cards={finalDeck.cards} />
          <ImportCardList title={t('decks', 'sideboard')} cards={finalDeck.sideboard} />
          {error && <p className="deck-import-error" role="alert">{error}</p>}
        </div>
      )}
      </div>
    </DialogShell>
  )
}

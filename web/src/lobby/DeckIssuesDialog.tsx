import { useSyncExternalStore } from 'react'
import type { Deck } from './decks'
import { applyRealNames, boundedNameFixes } from '../decks/alternateNames'
import { applySuggestions, autoResolveFixes, fetchDeckIssues, fixesForIssue, hasUnknownNames, type DeckFix } from '../decks/deckIssues'
import { isRepairPersistable, persistDeckRepair } from '../decks/deckRepair'
import type { DeckMismatchCard, DeckMissingCard, DeckValidationResult } from '../net/types'
import DialogShell from '../ui/DialogShell'
import { useTranslation } from '../i18n'
import './DeckIssuesDialog.css'
import Button from '../ui/Button'

/**
 * Diálogo modal pre-unión: muestra las cartas del mazo que el servidor XMage
 * rechazará ("Card not found") o cargará como otra carta, y ofrece repararlas
 * (impresión alternativa) o quitarlas y jugar con el mazo corregido.
 *
 * API por promesas: `requestDeckValidation(deck)` devuelve el mazo final
 * (posiblemente corregido) o null si el usuario cancela.
 *
 * Reparar guarda: cada arreglo se escribe también en el mazo del jugador
 * (`persistDeckRepair`, DCK-30), igual que el banner del editor, así que el
 * aviso no vuelve a salir en la siguiente entrada a mesa.
 */

interface ActiveRequest {
  deck: Deck
  report: DeckValidationResult
  /** El mazo está en el almacenamiento del jugador: la reparación se guardará. */
  savable: boolean
  resolve: (deck: Deck | null) => void
}

let active: ActiveRequest | null = null
let listener: (() => void) | null = null

function notify() {
  listener?.()
}

function subscribe(fn: () => void) {
  listener = fn
  return () => {
    listener = null
  }
}

/**
 * Valida el mazo y, si el servidor lo rechazaría, muestra el diálogo.
 * Resuelve con el mazo (corregido si procede) o null si el usuario cancela.
 */
export function requestDeckValidation(deck: Deck): Promise<Deck | null> {
  return (async () => {
    const report = await fetchDeckIssues(deck)
    if (!report) {
      return deck
    }
    const hasMissing = report.missing.length > 0
    const hasMismatches = report.mismatches.length > 0
    if (!hasMissing && !hasMismatches) {
      return deck
    }
    const renamed = hasUnknownNames(report) ? await renameToRealCards(deck) : null
    if (renamed) return requestDeckValidation(renamed)
    const savable = await isRepairPersistable(deck.id)
    return new Promise<Deck | null>((resolve) => {
      active = { deck, report, savable, resolve }
      notify()
    })
  })()
}

/**
 * A deck saved with alternate names (DCK-35) is renamed and saved without asking: it is the card the
 * player listed. Null when no name changes, which also ends the revalidation: a real name never does.
 */
async function renameToRealCards(deck: Deck): Promise<Deck | null> {
  const fixes = await boundedNameFixes(deck)
  if (fixes.length === 0) return null
  await persistDeckRepair(deck.id, fixes, applyRealNames).catch((e) => {
    console.warn('[deckIssues] could not save the renamed cards:', e instanceof Error ? e.message : e)
  })
  return applyRealNames(deck, fixes)
}

function closeRequest(result: Deck | null) {
  active?.resolve(result)
  active = null
  notify()
}

export default function DeckIssuesDialog() {
  const req = useSyncExternalStore(subscribe, () => active, () => active)
  const { t } = useTranslation()
  if (!req) {
    return null
  }
  const { deck, report, savable } = req
  const missing: DeckMissingCard[] = report.missing
  const mismatches: DeckMismatchCard[] = report.mismatches
  const removable = missing.reduce((acc, c) => acc + c.amount, 0)
  const autoFixes = autoResolveFixes(report)
  const autoFixable = [...missing, ...mismatches].filter((c) => (c.suggestions?.length ?? 0) > 0).length

  /**
   * Repairs the deck with `fixes`: saves it (when it is the player's own) and
   * revalidates the result, resolving the original request with the repaired
   * deck. It resolves only once the save has settled: the join goes out right
   * after, and a page that goes away then would lose an unfinished write.
   */
  const repairWith = (fixes: DeckFix[]) => {
    const next = applySuggestions(deck, fixes)
    // resolver la petición original con el resultado de la re-validación
    const originalResolve = active?.resolve
    active = null
    notify()
    const saved = persistDeckRepair(deck.id, fixes).catch((e) => {
      console.warn('[deckIssues] no se pudo guardar la reparación:', e instanceof Error ? e.message : e)
    })
    void requestDeckValidation(next).then(async (result) => {
      await saved
      originalResolve?.(result)
    })
  }

  return (
    <DialogShell
      labelledBy="deck-issues-title"
      titleId="deck-issues-title"
      testId="deck-issues-dialog"
      legacyBackdropClass="modal-backdrop"
      legacyPanelClass="deck-issues-modal"
      kickerIcon="alert"
      kickerLabel={deck.name}
      title={t('decks', 'issues_title')}
      message={t('decks', 'issues_intro')}
    >
        <div className="deck-issues-body">
          {missing.length > 0 && (
            <section className="deck-issues-section">
              <h3>{t('decks', 'issues_missing_section')}</h3>
              <ul data-testid="deck-issues-missing-list">
                {missing.map((c) => (
                  <li key={`${c.cardName}|${c.setCode}|${c.cardNumber}`} className="deck-issue-row" data-testid="deck-issue-row">
                    <span className="deck-issue-card">
                      {c.amount}× <strong>{c.cardName}</strong>{' '}
                      <span className="deck-issue-printing">({c.setCode} #{c.cardNumber})</span>
                    </span>
                    <span className="deck-issue-reason">
                      {c.reason === 'OUTDATED_PRINTING'
                        ? t('decks', 'issues_reason_outdated')
                        : t('decks', 'issues_reason_unimplemented')}
                    </span>
                    {c.suggestions && c.suggestions.length > 0 && (
                      <span className="deck-issue-same-card">
                        {t('decks', 'issues_banner_same_card', { set: c.suggestions[0].setCode, num: c.suggestions[0].cardNumber })}
                      </span>
                    )}
                    {c.suggestions && c.suggestions.length > 0 && (
                      <span className="deck-issue-fixes">
                        {c.suggestions.slice(0, 3).map((s) => (
                          <Button variant="subtle" size="sm"
                            key={`${s.setCode}:${s.cardNumber}`}
                            data-testid="deck-issue-suggestion"
                            onClick={() => repairWith(fixesForIssue(c, s))}>
                            {t('decks', 'issues_use_suggestion', { set: s.setCode, num: s.cardNumber })}
                          </Button>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {mismatches.length > 0 && (
            <section className="deck-issues-section">
              <h3>{t('decks', 'issues_mismatch_section')}</h3>
              <ul data-testid="deck-issues-mismatch-list">
                {mismatches.map((c) => (
                  <li key={`${c.cardName}|${c.setCode}|${c.cardNumber}`} className="deck-issue-row">
                    <span className="deck-issue-card">
                      {c.amount}× <strong>{c.cardName}</strong>{' '}
                      <span className="deck-issue-printing">({c.setCode} #{c.cardNumber})</span>
                    </span>
                    <span className="deck-issue-reason">{t('decks', 'issues_mismatch_resolved', { resolved: c.resolvedName })}</span>
                    {c.suggestions && c.suggestions.length > 0 && (
                      <span className="deck-issue-fixes">
                        {c.suggestions.slice(0, 3).map((s) => (
                          <Button variant="subtle" size="sm"
                            key={`${s.setCode}:${s.cardNumber}`}
                            data-testid="deck-issue-suggestion"
                            onClick={() => repairWith(fixesForIssue(c, s))}>
                            {t('decks', 'issues_use_suggestion', { set: s.setCode, num: s.cardNumber })}
                          </Button>
                        ))}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {savable && autoFixes.length > 0 && (
            <p className="deck-issues-saved-note" data-testid="deck-issues-saved-note">
              {t('decks', 'issues_repair_saved')}
            </p>
          )}
        </div>

        <div className="deck-issues-footer">
          <Button variant="subtle" type="button" data-testid="deck-issues-cancel" onClick={() => closeRequest(null)}>
            {t('decks', 'issues_cancel')}
          </Button>
          {autoFixes.length > 0 && (
            <Button variant="success"
              type="button"
              data-testid="deck-issues-auto-resolve"
              title={t('decks', 'issues_auto_resolve_hint')}
              onClick={() => repairWith(autoFixes)}
            >
              {t('decks', 'issues_auto_resolve', { count: autoFixable })}
            </Button>
          )}
          {missing.length === 0 && mismatches.length > 0 && (
            <Button variant="primary"
              type="button"
              className="deck-issues-play-btn"
              data-testid="deck-issues-accept-and-play"
              onClick={() => closeRequest(deck)}
            >
              {t('decks', 'issues_accept_and_play')}
            </Button>
          )}
          {missing.length > 0 && report.fixedDeck && (
            <Button variant="primary"
              type="button"
              className="deck-issues-play-btn"
              data-testid="deck-issues-remove-and-play"
              onClick={() => closeRequest({ name: deck.name, cards: report.fixedDeck!.cards, sideboard: report.fixedDeck!.sideboard })}
            >
              {t('decks', 'issues_remove_and_play', { count: removable })}
            </Button>
          )}
        </div>
    </DialogShell>
  )
}

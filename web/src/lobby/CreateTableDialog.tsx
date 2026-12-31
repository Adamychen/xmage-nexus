import { useEffect, useState } from 'react'
import { useCreateTableForm } from './CreateTable/useCreateTableForm'
import GeneralTab from './CreateTable/GeneralTab'
import TourneyFormatStep from './CreateTable/TourneyFormatStep'
import TourneyRulesStep from './CreateTable/TourneyRulesStep'
import TimingTab from './CreateTable/TimingTab'
import SecurityTab from './CreateTable/SecurityTab'
import SeatsTab from './CreateTable/SeatsTab'
import TourneySeatsStep from './CreateTable/TourneySeatsStep'
import Collapsible from './CreateTable/Collapsible'
import TourneySummary from './CreateTable/TourneySummary'
import DevTab from './CreateTable/DevTab'
import Icon from '../ui/Icon'
import DialogShell from '../ui/DialogShell'
import { useTranslation } from '../i18n'
import './CreateTableDialog.css'
import Button from '../ui/Button'
import { TIME_LIMIT_OPTIONS, getTimeLimitLabel } from './CreateTable/constants'
import { tableFormatProfile } from './joinDeckFit'

import type { CreateKind } from './CreateTable/constants'

export * from './CreateTable/constants'
export type { CreateTableForm } from './CreateTable/useCreateTableForm'

type CreateTableDialogProps = { onClose: () => void; onEditDeck?: (deckId: string) => void; kind?: CreateKind }

export default function CreateTableDialog(props: CreateTableDialogProps) {
  // "Reset to defaults" remounts the body so every hook initializer runs again
  const [generation, setGeneration] = useState(0)
  return <CreateTableDialogBody key={generation} {...props} onReset={() => setGeneration((g) => g + 1)} />
}

function CreateTableDialogBody({ onClose, onEditDeck, kind = 'match', onReset }: CreateTableDialogProps & { onReset: () => void }) {
  const { t, tError } = useTranslation()
  const form = useCreateTableForm(onClose, kind, onReset)
  const tourney = kind === 'tourney'
  const submitBlockedBy = form.busy ? null : form.validateStep(form.wizardSteps[0].id)
  const inlineError = submitBlockedBy ?? form.error
  const editDeck = onEditDeck ? (id: string) => { onEditDeck(id); onClose() } : undefined

  useEffect(() => {
    if (form.invalidSection) document.getElementById(`create-section-${form.invalidSection}`)?.scrollIntoView({ block: 'nearest' })
  }, [form.invalidSection])

  const timeLimit = TIME_LIMIT_OPTIONS.find((o) => o.value === form.timeLimit)
  const timingSummary = [
    timeLimit ? getTimeLimitLabel(timeLimit, t) : null,
    `${t('lobby', 'create_field_free_mulligans')}: ${form.freeMulligans}`,
  ].filter(Boolean).join(' · ')
  const accessSummary = [
    form.password.trim() ? t('lobby', 'tag_private') : null,
    form.minimumRating > 0 ? `${t('lobby', 'create_field_min_rating')} ≥ ${form.minimumRating}` : null,
    form.spectatorsAllowed ? t('lobby', 'create_field_spectators') : null,
  ].filter(Boolean).join(' · ')

  const submitLabel = tourney ? t('lobby', 'trn_submit') : t('lobby', 'create_table_btn')

  return (
    <DialogShell
      labelledBy="create-table-title"
      titleId="create-table-title"
      size="lg"
      legacyPanelClass={tourney ? 'dialog create-table-dialog create-table-dialog--tourney' : 'dialog create-table-dialog'}
      title={tourney ? t('lobby', 'create_tournament_title') : t('lobby.create_table_btn')}
      onClose={onClose}
    >
      <div className="create-table-body">
        {tourney ? (
          <>
            <div className="create-form">
              <section id="create-section-format"><TourneyFormatStep form={form} /></section>
              <section id="create-section-seats">
                <h3 className="create-section-title">{t('lobby', 'trn_step_seats')}</h3>
                {/* Editing a deck navigates out of the dialog: `DeckBuilder` is not a Modal, so a
                    dialog left mounted would keep `Modal`'s Tab trap. The form is lost, the deck is not. */}
                <TourneySeatsStep form={form} onEditDeck={editDeck} />
              </section>
              <Collapsible title={t('lobby', 'trn_step_rules')} summary={timingSummary}>
                <TourneyRulesStep form={form} />
              </Collapsible>
            </div>
            <TourneySummary form={form} />
          </>
        ) : (
          <>
            <div className="create-form">
              <section id="create-section-general"><GeneralTab form={form} /></section>
              <div>
                <Collapsible title={t('lobby', 'create_tab_timing')} summary={timingSummary}>
                  <TimingTab form={form} />
                </Collapsible>
                <Collapsible title={t('lobby', 'create_tab_restrictions')} summary={accessSummary}>
                  <SecurityTab form={form} />
                </Collapsible>
                {import.meta.env.DEV && (
                  <Collapsible title="Dev"><DevTab form={form} /></Collapsible>
                )}
              </div>
            </div>
            <section className="create-room board-surface" id="create-section-seats" data-testid="create-preview">
              <div>
                <p className="create-room-line">
                  {tableFormatProfile(form.deckType, form.gameType).label || form.deckType} · {form.gameType} · Bo{form.wins * 2 - 1}
                </p>
                <h3 className="create-room-name">{form.name.trim() || t('lobby', 'trn_e_untitled')}</h3>
              </div>
              <SeatsTab form={form} onEditDeck={editDeck} />
            </section>
          </>
        )}
      </div>

      {inlineError && <div className="error-box"><Icon name="alert" size={14} /> {tError(inlineError)}</div>}

      <div className="dialog-actions wizard-actions">
        <Button variant="ghost" size="sm" type="button" onClick={form.resetToDefaults} disabled={form.busy}>
          {t('lobby', 'create_reset_defaults')}
        </Button>
        <div className="wizard-actions-right">
          <Button onClick={onClose} disabled={form.busy}>{t('common', 'cancel')}</Button>
          <Button
            variant="primary"
            type="button"
            className="create-submit-btn"
            disabled={form.busy || !!submitBlockedBy}
            onClick={() => void form.submit()}
            title={submitBlockedBy || undefined}
          >
            {form.busy ? `${submitLabel}…` : submitLabel}
          </Button>
        </div>
      </div>
    </DialogShell>
  )
}

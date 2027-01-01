import { useState, type ReactNode } from 'react'
import { useSettings, setSetting, useStore } from '../state/store'
import { setStoreError } from '../state/actions'
import { playedGameId } from '../state/gameUtils'
import { sendTriggerAutoOrder } from '../net/commands'
import IconButton from '../ui/IconButton'
import CloseButton from '../ui/CloseButton'
import { useTranslation } from '../i18n'
import { SLEEVES } from '../appearance/sleeves'
import { APPEARANCE_CHOICES } from '../appearance/appearanceChoice'
import CustomSleeveTile from '../appearance/CustomSleeveTile'
import CustomCardArtManager from '../appearance/CustomCardArtManager'
import BoardDemo from './BoardDemo'
import BoardLivePreview from './BoardLivePreview'
import OptionPreview, { type OptionPreviewKind } from './OptionPreview'
import PlaymatPicker from '../appearance/PlaymatPicker'
import { ZOOM_PRESETS, isZoomPreset, stepZoom, zoomPercent } from '../appearance/zoom'
import SoundFxControls from './SoundFxControls'
import PresetPicker from './PresetPicker'
import { HAND_LAYOUTS, HAND_LAYOUT_PREVIEW, handLayoutFlags, handLayoutOf, type HandLayout } from './handLayout'
import { HAND_RAIL_MAX_W, HAND_RAIL_MIN_W, KEYWORD_AURA_MODES, PT_BADGE_MODES, SICKNESS_STYLES } from '../board/cardOverlays'
import Button from '../ui/Button'
import Select from '../ui/Select'
import { CARD_STYLES, TAP_STYLES } from '../board/compactCard'
import { CARD_PREVIEW_SCALE_DEFAULT, CARD_PREVIEW_SCALE_MAX, CARD_PREVIEW_SCALE_MIN, CARD_PREVIEW_SCALE_STEP, cardPreviewPercent, normalizeCardPreviewScale } from '../board/cardPreviewScale'
import { saveBoardRewind, saveBrowserNotifications, saveGameLogAutoSave, saveTurnRecap, type ManaPaymentStored } from '../state/persistence'
import { clearRewind } from '../game/rewind'
import { notificationsSupported, requestNotificationPermission } from '../game/attentionAlerts'
import { clearAutoAnswers, removeAutoAnswer } from '../game/autoAnswers'
import { clearChoiceMemory, removeChoiceMemory } from '../game/choiceMemory'
import { PhaseStopGrid } from '../game/PhaseStopSelector'
import { togglePhaseStop } from '../game/phaseStops'
import Icon, { type IconName } from '../ui/Icon'
import { BOARD_TABS, type BoardTab } from './settingsIndex'
import { Segmented, SettingsGroup, SettingsRow, SwitchRow, pickerColumns } from './settingsUi'
import '../game/PhaseStopSelector.css'
import './SettingsModal.css'
import '../appearance/SleevePickerModal.css'

export function LanguageSection() {
  const { t, lang, setLanguage, languages, cardLang, setCardLanguage, cardLanguages } = useTranslation()
  return (
    <SettingsGroup>
      <SettingsRow id="ui-language" label={t('common', 'language')} hint={t('lobby', 'settings_ui_lang_hint')}>
        {({ controlId, hintId }) => (
          <Select
            id={controlId}
            className="settings-select"
            value={lang}
            aria-describedby={hintId}
            onChange={(code) => setLanguage(code as Parameters<typeof setLanguage>[0])}
            options={languages.map((l) => ({ value: l.code, label: l.name }))}
            data-testid="settings-ui-lang"
          />
        )}
      </SettingsRow>
      <SettingsRow id="card-language" label={t('common', 'card_language')} hint={t('lobby', 'settings_card_lang_hint')}>
        {({ controlId, hintId }) => (
          <Select
            id={controlId}
            className="settings-select"
            value={cardLang}
            aria-describedby={hintId}
            onChange={setCardLanguage}
            options={cardLanguages.map((cl) => ({ value: cl.code, label: cl.name }))}
            data-testid="settings-card-lang"
          />
        )}
      </SettingsRow>
    </SettingsGroup>
  )
}

export function InterfaceSection() {
  const { t, lang } = useTranslation()
  const settings = useSettings()
  const cjkLang = lang === 'ja' || lang === 'zhs'
  const preset = ZOOM_PRESETS.find((value) => isZoomPreset(settings.uiScale, value))
  return (
    <>
      <SettingsGroup title={t('lobby', 'scheme_title')}>
        <SettingsRow id="theme" label={t('lobby', 'settings_theme')} hint={t('lobby', 'scheme_hint')}>
          {({ labelId }) => (
            <Segmented
              labelledBy={labelId}
              value={settings.appearance}
              onChange={(choice) => setSetting('appearance', choice)}
              options={APPEARANCE_CHOICES.map((choice) => ({
                id: choice,
                label: t('lobby', `scheme_${choice}`),
                testId: `settings-appearance-${choice}`,
              }))}
            />
          )}
        </SettingsRow>
      </SettingsGroup>
      <SettingsGroup title={t('lobby', 'settings_group_size')}>
        <SettingsRow id="ui-scale" label={t('lobby', 'ui_scale_title')} hint={t('lobby', 'ui_scale_hint')}>
          {({ labelId }) => (
            <div className="settings-zoom">
              <button
                type="button"
                className="settings-step-value"
                onClick={() => setSetting('uiScale', 1)}
                title={t('lobby', 'zoom_reset')}
                data-testid="settings-zoom-current"
              >
                {zoomPercent(settings.uiScale)}%
              </button>
              <IconButton label={t('lobby', 'zoom_out')} size="sm"
                onClick={() => setSetting('uiScale', stepZoom(settings.uiScale, -1))}
                data-testid="settings-zoom-minus">
                −
              </IconButton>
              <Segmented
                labelledBy={labelId}
                value={preset == null ? null : String(preset)}
                onChange={(value) => setSetting('uiScale', Number(value))}
                options={ZOOM_PRESETS.map((value) => ({
                  id: String(value),
                  label: `${Math.round(value * 100)}%`,
                  testId: `settings-zoom-${String(value).replace('.', '-')}`,
                }))}
              />
              <IconButton label={t('lobby', 'zoom_in')} size="sm"
                onClick={() => setSetting('uiScale', stepZoom(settings.uiScale, 1))}
                data-testid="settings-zoom-plus">
                +
              </IconButton>
            </div>
          )}
        </SettingsRow>
        <CardPreviewSizeControl />
        <SwitchRow
          id="cjk-boost"
          checked={settings.cjkBoost}
          onChange={(v) => setSetting('cjkBoost', v)}
          label={t('lobby', 'cjk_boost_label')}
          disabled={!cjkLang}
          hint={cjkLang ? undefined : t('lobby', 'cjk_boost_only')}
        />
      </SettingsGroup>
      <SettingsGroup title={t('lobby', 'settings_group_dialogs')}>
        <SwitchRow
          id="transparent-dialogs"
          checked={settings.transparentDialogs}
          onChange={(v) => setSetting('transparentDialogs', v)}
          label={t('lobby', 'dialog_backdrop_label')}
          hint={t('lobby', 'dialog_backdrop_hint')}
        />
      </SettingsGroup>
    </>
  )
}

function CardPreviewSizeControl() {
  const { t } = useTranslation()
  const { cardPreviewScale } = useSettings()
  const percent = cardPreviewPercent(cardPreviewScale)
  return (
    <SettingsRow
      id="card-preview-size"
      label={t('lobby', 'card_preview_size_title')}
      hint={t('lobby', 'card_preview_size_hint')}
      testId="settings-card-preview-size"
    >
      {({ controlId, hintId }) => (
        <>
          <input
            id={controlId}
            type="range"
            min={CARD_PREVIEW_SCALE_MIN}
            max={CARD_PREVIEW_SCALE_MAX}
            step={CARD_PREVIEW_SCALE_STEP}
            className="audio-slider"
            value={normalizeCardPreviewScale(cardPreviewScale)}
            aria-describedby={hintId}
            aria-valuetext={`${percent}%`}
            data-testid="settings-card-preview-scale"
            onChange={(e) => setSetting('cardPreviewScale', normalizeCardPreviewScale(Number(e.target.value)))}
          />
          <span className="settings-row-value" data-testid="settings-card-preview-value">{percent}%</span>
          <IconButton
            label={t('lobby', 'card_preview_size_reset')}
            size="sm"
            disabled={percent === 100}
            onClick={() => setSetting('cardPreviewScale', CARD_PREVIEW_SCALE_DEFAULT)}
            icon="reset"
            data-testid="settings-card-preview-reset"
          />
        </>
      )}
    </SettingsRow>
  )
}

interface PickerOption<T extends string> {
  id: T
  label: string
  desc?: string
  demo: ReactNode
  testId: string
}

function Picker<T extends string>({ settingId, title, hint, value, options, onPick, disabled = false }: {
  settingId: string
  title: string
  hint: string
  value: T
  options: ReadonlyArray<PickerOption<T>>
  onPick: (id: T) => void
  disabled?: boolean
}) {
  return (
    <SettingsGroup title={title} hint={hint} settingId={settingId} className="settings-picker">
      <div className="settings-cards" style={pickerColumns(options.length)}>
        {options.map((o) => (
          <Button
            key={o.id}
            variant="ghost"
            disabled={disabled}
            className={`settings-card ${value === o.id ? 'selected' : ''}`}
            onClick={() => onPick(o.id)}
            aria-pressed={value === o.id}
            data-testid={o.testId}
          >
            {o.demo}
            <span className="settings-card-label">{o.label}</span>
            {o.desc && <span className="settings-card-desc">{o.desc}</span>}
            {value === o.id && <span className="settings-card-check" aria-hidden="true">✓</span>}
          </Button>
        ))}
      </div>
    </SettingsGroup>
  )
}

function OptionSwitch({ id, kind, label, hint, value, onChange }: {
  id: string
  kind: OptionPreviewKind
  label: string
  hint: string
  value: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <SwitchRow
      id={id}
      label={label}
      hint={hint}
      checked={value}
      onChange={onChange}
      testId={`option-switch-${kind}`}
      extra={<span className="settings-row-thumb"><OptionPreview kind={kind} on={value} /></span>}
    />
  )
}

function LayoutTab() {
  const { t } = useTranslation()
  const settings = useSettings()
  // SET-16: one choice, written as the pair the board reads, so the two flags cannot disagree.
  const pickHandLayout = (layout: HandLayout) => {
    const flags = handLayoutFlags(layout)
    setSetting('handRail', flags.handRail)
    setSetting('handRow', flags.handRow)
  }
  return (
    <>
      <SettingsGroup title={t('lobby', 'settings_group_field_hand')}>
        <OptionSwitch id="board-fill" kind="boardFill" label={t('lobby', 'board_fill_show')} hint={t('lobby', 'board_fill_show_hint')}
          value={settings.boardFill} onChange={(v) => setSetting('boardFill', v)} />
        <OptionSwitch id="board-spotlight" kind="boardSpotlight" label={t('lobby', 'board_spotlight_show')} hint={t('lobby', 'board_spotlight_show_hint')}
          value={settings.boardSpotlight} onChange={(v) => setSetting('boardSpotlight', v)} />
        {/* BRD-71: only worth asking about while the side panel is the mode in use. */}
        {settings.boardSpotlight && (
          <SwitchRow
            id="spotlight-follow-turn"
            label={t('lobby', 'spotlight_follow_turn')}
            hint={t('lobby', 'spotlight_follow_turn_hint')}
            checked={settings.spotlightFollowTurn}
            onChange={(v) => setSetting('spotlightFollowTurn', v)}
          />
        )}
      </SettingsGroup>
      {/* SET-5: a picker is a section of its own, like every other one. Nested in the group above,
          its title and its hint fell inside that card, glued to the row before them. */}
      <Picker
          settingId="hand-layout"
          title={t('lobby', 'hand_layout_title')}
          hint={t('lobby', 'hand_layout_hint')}
          value={handLayoutOf(settings)}
          onPick={pickHandLayout}
          options={HAND_LAYOUTS.map((id) => ({
            id,
            label: t('lobby', `hand_layout_${id}`),
            desc: t('lobby', `hand_layout_${id}_desc`),
            demo: <OptionPreview kind={HAND_LAYOUT_PREVIEW[id]} on />,
            testId: `settings-hand-layout-${id}`,
          }))}
        />
      {(settings.handRail || settings.handRow) && (
        <SettingsGroup>
          <SettingsRow id="hand-rail-width" label={t('lobby', 'hand_rail_width')}>
            {({ controlId }) => (
              <>
                <input
                  id={controlId}
                  type="range"
                  min={HAND_RAIL_MIN_W}
                  max={HAND_RAIL_MAX_W}
                  step={10}
                  className="audio-slider"
                  value={settings.handRailWidth}
                  data-testid="hand-rail-width"
                  onChange={(e) => setSetting('handRailWidth', Number(e.target.value))}
                />
                <span className="settings-row-value">{settings.handRailWidth}px</span>
              </>
            )}
          </SettingsRow>
        </SettingsGroup>
      )}
    </>
  )
}

function CardsTab() {
  const { t } = useTranslation()
  const settings = useSettings()
  const rendered = settings.cardRender === 'rendered'
  return (
    <>
      <Picker
        settingId="card-style"
        title={t('lobby', 'card_style_title')}
        hint={rendered ? t('lobby', 'card_style_rendered_note') : t('lobby', 'card_style_hint')}
        value={settings.cardStyle}
        disabled={rendered}
        onPick={(style) => setSetting('cardStyle', style)}
        options={CARD_STYLES.map((style) => ({
          id: style,
          label: t('lobby', `card_style_${style}`),
          desc: t('lobby', `card_style_${style}_desc`),
          demo: <BoardDemo spec={{ kind: 'cardStyle', value: style }} />,
          testId: `settings-card-style-${style}`,
        }))}
      />
      <Picker
        settingId="tap-style"
        title={t('lobby', 'tap_style_title')}
        hint={t('lobby', 'tap_style_hint')}
        value={settings.tapStyle}
        onPick={(style) => setSetting('tapStyle', style)}
        options={TAP_STYLES.map((style) => ({
          id: style,
          label: t('lobby', `tap_style_${style}`),
          desc: t('lobby', `tap_style_${style}_desc`),
          demo: <BoardDemo spec={{ kind: 'tapStyle', value: style }} />,
          testId: `settings-tap-style-${style}`,
        }))}
      />
      <SettingsGroup title={t('lobby', 'settings_group_card_text')}>
        <OptionSwitch id="card-render" kind="rendered" label={t('lobby', 'card_render_show')} hint={t('lobby', 'card_render_show_hint')}
          value={rendered} onChange={(v) => setSetting('cardRender', v ? 'rendered' : 'image')} />
        {!rendered && (
          <OptionSwitch id="stack-caption" kind="stackCaption" label={t('lobby', 'stack_caption_show')} hint={t('lobby', 'stack_caption_show_hint')}
            value={settings.stackCaption} onChange={(v) => setSetting('stackCaption', v)} />
        )}
      </SettingsGroup>
      <SettingsGroup title={t('lobby', 'custom_card_art_title')} hint={t('lobby', 'custom_card_art_hint')} settingId="custom-card-art" className="settings-picker">
        <CustomCardArtManager />
      </SettingsGroup>
    </>
  )
}

function OverlaysTab() {
  const { t } = useTranslation()
  const settings = useSettings()
  return (
    <>
      <Picker
        settingId="pt-badge"
        title={t('lobby', 'pt_badge_title')}
        hint={t('lobby', 'pt_badge_hint')}
        value={settings.ptBadgeMode}
        onPick={(mode) => setSetting('ptBadgeMode', mode)}
        options={PT_BADGE_MODES.map((mode) => ({
          id: mode,
          label: t('lobby', `pt_badge_${mode}`),
          desc: t('lobby', `pt_badge_${mode}_desc`),
          demo: <BoardDemo spec={{ kind: 'ptBadge', value: mode }} />,
          testId: `settings-pt-badge-${mode}`,
        }))}
      />
      <Picker
        settingId="sickness-style"
        title={t('lobby', 'sickness_style_title')}
        hint={t('lobby', 'sickness_style_hint')}
        value={settings.sicknessStyle}
        onPick={(style) => setSetting('sicknessStyle', style)}
        options={SICKNESS_STYLES.map((style) => ({
          id: style,
          label: t('lobby', `sickness_style_${style}`),
          desc: t('lobby', `sickness_style_${style}_desc`),
          demo: <BoardDemo spec={{ kind: 'sickness', value: style }} />,
          testId: `settings-sickness-style-${style}`,
        }))}
      />
      <Picker
        settingId="keyword-aura"
        title={t('lobby', 'keyword_aura_title')}
        hint={t('lobby', 'keyword_aura_hint')}
        value={settings.keywordAura}
        onPick={(mode) => setSetting('keywordAura', mode)}
        options={KEYWORD_AURA_MODES.map((mode) => ({
          id: mode,
          label: t('lobby', `keyword_aura_${mode}`),
          desc: t('lobby', `keyword_aura_${mode}_desc`),
          demo: <BoardDemo spec={{ kind: 'keywordAura', value: mode }} />,
          testId: `settings-keyword-aura-${mode}`,
        }))}
      />
      <SettingsGroup title={t('lobby', 'card_overlays_title')} hint={t('lobby', 'card_overlays_hint')}>
        <OptionSwitch id="hand-cost" kind="handCost" label={t('lobby', 'hand_cost_show')} hint={t('lobby', 'hand_cost_show_hint')}
          value={settings.showHandCost} onChange={(v) => setSetting('showHandCost', v)} />
        <OptionSwitch id="mana-source" kind="manaSource" label={t('lobby', 'mana_source_show')} hint={t('lobby', 'mana_source_show_hint')}
          value={settings.showManaSource} onChange={(v) => setSetting('showManaSource', v)} />
      </SettingsGroup>
    </>
  )
}

function TableTab() {
  const { t } = useTranslation()
  const settings = useSettings()
  return (
    <>
      <SettingsGroup title={t('lobby', 'playmat_title')} hint={t('lobby', 'playmat_hint')} settingId="playmat" className="settings-picker">
        <PlaymatPicker testIdPrefix="settings-playmat" />
      </SettingsGroup>
      <SettingsGroup title={t('lobby', 'sleeve_pick_title')} hint={t('lobby', 'sleeve_pick_subtitle')} settingId="sleeve" className="settings-picker">
        <div className="appearance-sleeve-grid">
          {SLEEVES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`sleeve-item ${settings.sleeveId === s.id ? 'selected' : ''}`}
              aria-pressed={settings.sleeveId === s.id}
              onClick={() => setSetting('sleeveId', s.id)}
              data-testid={`settings-sleeve-${s.id}`}
              title={s.name}
            >
              <div className="sleeve-preview" style={s.kind === 'css' ? { background: s.css } : undefined}>
                {s.kind === 'css' ? (
                  <span className="sleeve-preview-emblem" style={{ color: s.accent }}>{s.emblem}</span>
                ) : (
                  <img src={s.imageUrl} alt={s.name} draggable={false} />
                )}
                {settings.sleeveId === s.id && <span className="sleeve-check">✓</span>}
              </div>
              <span className="sleeve-name">{s.name}</span>
            </button>
          ))}
          <CustomSleeveTile selectedId={settings.sleeveId} testIdPrefix="settings-sleeve" />
        </div>
      </SettingsGroup>
    </>
  )
}

const TAB_LABEL: Record<BoardTab, 'settings_board_tab_layout' | 'settings_board_tab_cards' | 'settings_board_tab_overlays' | 'settings_board_tab_table'> = {
  layout: 'settings_board_tab_layout',
  cards: 'settings_board_tab_cards',
  overlays: 'settings_board_tab_overlays',
  table: 'settings_board_tab_table',
}

/** SET-7: four tabs next to a live preview. Controlled by the settings dialog (search jumps to a tab), uncontrolled in the setup wizard. */
export function BoardSection({ tab, onTabChange }: { tab?: BoardTab; onTabChange?: (tab: BoardTab) => void } = {}) {
  const { t } = useTranslation()
  const [ownTab, setOwnTab] = useState<BoardTab>('layout')
  const current = tab ?? ownTab
  const pick = onTabChange ?? setOwnTab
  return (
    <div className="settings-board" data-testid="settings-board" data-tab={current}>
      <div className="settings-board-tabs">
        <Segmented
          label={t('lobby', 'settings_board')}
          value={current}
          onChange={pick}
          options={BOARD_TABS.map((id) => ({ id, label: t('lobby', TAB_LABEL[id]), testId: `settings-board-tab-${id}` }))}
        />
      </div>
      <div className="settings-board-body">
        <div className="settings-board-options" data-testid={`settings-board-tab-panel-${current}`}>
          {current === 'layout' && <LayoutTab />}
          {current === 'cards' && <CardsTab />}
          {current === 'overlays' && <OverlaysTab />}
          {current === 'table' && <TableTab />}
        </div>
        <aside className="settings-board-preview">
          <BoardLivePreview />
        </aside>
      </div>
    </div>
  )
}

export function SoundSection() {
  return (
    <div className="settings-sound" data-testid="settings-sound-card">
      <SoundFxControls />
    </div>
  )
}

interface SavedRule {
  id: string
  question: string
  answer: string
  tone: 'yes' | 'no' | 'value'
  deleteLabel: string
}

/** What the game answers for the player, one row per question, each with its own delete (SET-8). */
function SavedRulesGroup({ id, title, icon, none, how, clearLabel, rules, onDelete, onClear }: {
  id: string
  title: string
  icon: IconName
  none: string
  how: string
  clearLabel: string
  rules: SavedRule[]
  onDelete: (ruleId: string) => void
  onClear: () => void
}) {
  return (
    <SettingsGroup title={title} settingId={id}>
      {rules.length === 0 && (
        <div className="settings-item settings-empty" data-testid={`settings-${id}-empty`}>
          <span className="settings-empty-icon"><Icon name={icon} size={18} /></span>
          <span className="settings-row-text">
            <span className="settings-row-label">{none}</span>
            <span className="settings-row-hint">{how}</span>
          </span>
        </div>
      )}
      {rules.map((rule) => (
        <div key={rule.id} className="settings-item settings-auto-row" data-testid={`settings-${id}-row`}>
          <span className="settings-auto-text" title={rule.question}>{rule.question}</span>
          <span className={`settings-auto-badge is-${rule.tone}`} title={rule.answer}>{rule.answer}</span>
          <CloseButton variant="danger" size="sm" label={rule.deleteLabel} onClick={() => onDelete(rule.id)} />
        </div>
      ))}
      {rules.length > 0 && (
        <div className="settings-item settings-auto-clear">
          <Button variant="link" size="sm" onClick={onClear} data-testid={`settings-${id}-clear`}>{clearLabel}</Button>
        </div>
      )}
    </SettingsGroup>
  )
}

/**
 * SET-18: the order rules live in the server's player, so there is something to forget only while
 * playing. The dialog that sets them may never open again once they answer every trigger.
 */
function TriggerRulesGroup() {
  const { t } = useTranslation()
  const gameId = useStore(playedGameId)
  const [forgottenIn, setForgottenIn] = useState<string | null>(null)
  if (!gameId) return null
  const forgotten = forgottenIn === gameId
  const forget = async () => {
    const result = await sendTriggerAutoOrder('TRIGGER_AUTO_ORDER_RESET_ALL', gameId).catch(() => null)
    if (result?.ok) setForgottenIn(gameId)
    else setStoreError(result?.error ?? t('errors', 'send_failed'))
  }
  return (
    <SettingsGroup>
      <SettingsRow id="trigger-rules" label={t('game', 'trigger_rules')} hint={t('game', 'trigger_rules_hint', { first: t('game', 'trigger_first'), last: t('game', 'trigger_last') })}>
        {({ controlId, hintId }) => (
          <Button
            id={controlId}
            size="sm"
            icon={forgotten ? 'check' : undefined}
            disabled={forgotten}
            aria-describedby={hintId}
            onClick={() => void forget()}
            data-testid="settings-trigger-rules-forget"
          >
            {forgotten ? t('common', 'done') : t('game', 'trigger_reset')}
          </Button>
        )}
      </SettingsRow>
    </SettingsGroup>
  )
}

export function GameplaySection() {
  const { t } = useTranslation()
  const settings = useSettings()
  const [permission, setPermission] = useState<NotificationPermission | null>(() =>
    notificationsSupported() ? Notification.permission : null,
  )
  const manaRows: Array<{ id: string; key: keyof ManaPaymentStored; label: string; tip: string }> = [
    { id: 'mana-auto', key: 'auto', label: t('game', 'mana_payment_auto'), tip: t('game', 'mana_payment_auto_tip') },
    { id: 'mana-restricted', key: 'restricted', label: t('game', 'mana_payment_restricted'), tip: t('game', 'mana_payment_restricted_tip') },
    { id: 'mana-first', key: 'useFirstAbility', label: t('game', 'mana_payment_first'), tip: t('game', 'mana_payment_first_tip') },
    { id: 'mana-confirm', key: 'confirmEmptyPool', label: t('game', 'mana_payment_confirm'), tip: t('game', 'mana_payment_confirm_tip') },
    { id: 'mana-smart', key: 'smart', label: t('game', 'mana_payment_smart'), tip: t('game', 'mana_payment_smart_tip') },
  ]
  return (
    <>
      <SettingsGroup title={t('game', 'presets_title')} hint={t('game', 'presets_hint')} settingId="gameplay-preset" className="settings-picker">
        <PresetPicker />
      </SettingsGroup>
      <SettingsGroup title={t('game', 'automation')}>
        <SwitchRow
          id="hold-priority"
          checked={settings.holdPriority}
          onChange={(v) => setSetting('holdPriority', v)}
          label={t('game', 'hold_priority')}
          hint={t('game', 'hold_priority_title')}
        />
        <SwitchRow
          id="smart-stops"
          checked={settings.smartStops}
          onChange={(v) => setSetting('smartStops', v)}
          label={t('game', 'smart_stops')}
          hint={t('game', 'smart_stops_hint')}
        />
        <SwitchRow
          id="auto-starting-player"
          checked={settings.autoStartingPlayer}
          onChange={(v) => setSetting('autoStartingPlayer', v)}
          label={t('game', 'auto_starting_player')}
          hint={t('lobby', 'settings_auto_starting_player_hint')}
        />
      </SettingsGroup>
      <SettingsGroup title={t('lobby', 'settings_group_history')}>
        <SwitchRow
          id="log-autosave"
          checked={settings.gameLogAutoSave}
          onChange={(v) => {
            setSetting('gameLogAutoSave', v)
            saveGameLogAutoSave(v)
          }}
          label={t('system', 'log_autosave')}
          hint={t('system', 'log_autosave_hint')}
        />
        <SwitchRow
          id="board-rewind"
          checked={settings.boardRewind}
          onChange={(v) => {
            setSetting('boardRewind', v)
            saveBoardRewind(v)
            if (!v) clearRewind()
          }}
          label={t('game', 'rewind_setting')}
          hint={t('game', 'rewind_setting_hint')}
        />
        <SwitchRow
          id="turn-recap"
          checked={settings.turnRecap}
          onChange={(v) => {
            setSetting('turnRecap', v)
            saveTurnRecap(v)
          }}
          label={t('game', 'recap_setting')}
          hint={t('game', 'recap_setting_hint')}
          testId="settings-turn-recap"
        />
        {notificationsSupported() && (
          <SwitchRow
            id="browser-notifications"
            checked={settings.browserNotifications}
            onChange={(v) => {
              setSetting('browserNotifications', v)
              saveBrowserNotifications(v)
              if (v) void requestNotificationPermission().then((p) => setPermission(p))
            }}
            label={t('game', 'notify_setting')}
            hint={(
              <>
                {t('game', 'notify_setting_hint')}
                {settings.browserNotifications && permission === 'denied' && (
                  <span className="settings-row-warn" data-testid="notify-blocked">
                    <Icon name="warning" size={13} /> {t('game', 'notify_blocked')}
                  </span>
                )}
              </>
            )}
          />
        )}
      </SettingsGroup>
      <SettingsGroup title={t('game', 'mana_payment_title')}>
        {manaRows.map((row) => (
          <SwitchRow
            key={row.key}
            id={row.id}
            checked={settings.manaPayment[row.key]}
            onChange={() => setSetting('manaPayment', { ...settings.manaPayment, [row.key]: !settings.manaPayment[row.key] })}
            label={row.label}
            hint={row.tip}
          />
        ))}
      </SettingsGroup>
      <SettingsGroup title={t('game', 'phase_stops_default_title')} hint={t('game', 'phase_stops_default_hint')} settingId="phase-stops">
        <div className="settings-item phase-stop-selector settings-phase-stops" data-testid="settings-phase-stops">
          <PhaseStopGrid
            value={settings.phaseStops}
            onToggle={(turn, key) => setSetting('phaseStops', togglePhaseStop(settings.phaseStops, turn, key))}
            idPrefix="settings"
            showStepNames
          />
        </div>
      </SettingsGroup>
      <SavedRulesGroup
        id="auto-answers"
        title={t('game', 'auto_answers_title', { count: settings.autoAnswers.length })}
        icon="chat"
        none={t('lobby', 'settings_auto_answers_none')}
        how={t('lobby', 'settings_auto_answers_how', { remember: t('game', 'auto_answer_remember') })}
        clearLabel={t('game', 'auto_answers_clear')}
        rules={settings.autoAnswers.map((rule) => ({
          id: rule.id,
          question: rule.pattern,
          answer: rule.answer ? t('common', 'yes') : t('common', 'no'),
          tone: rule.answer ? 'yes' : 'no',
          deleteLabel: t('game', 'auto_answers_delete', { pattern: rule.pattern }),
        }))}
        onDelete={(id) => setSetting('autoAnswers', removeAutoAnswer(settings.autoAnswers, id))}
        onClear={() => setSetting('autoAnswers', clearAutoAnswers())}
      />
      <SavedRulesGroup
        id="choice-memory"
        title={t('game', 'choice_memory_title', { count: settings.choiceMemory.length })}
        icon="check"
        none={t('lobby', 'settings_choice_memory_none')}
        how={t('lobby', 'settings_choice_memory_how', { remember: t('game', 'choice_remember') })}
        clearLabel={t('game', 'choice_memory_clear')}
        rules={settings.choiceMemory.map((rule) => ({
          id: rule.id,
          question: rule.pattern,
          answer: rule.value,
          tone: 'value',
          deleteLabel: t('game', 'choice_memory_delete', { pattern: rule.pattern }),
        }))}
        onDelete={(id) => setSetting('choiceMemory', removeChoiceMemory(settings.choiceMemory, id))}
        onClear={() => setSetting('choiceMemory', clearChoiceMemory())}
      />
      <TriggerRulesGroup />
    </>
  )
}

export function GameplayQuickSection() {
  const { t } = useTranslation()
  const settings = useSettings()
  return (
    <>
      <SettingsGroup title={t('game', 'presets_title')} hint={t('game', 'presets_hint')} settingId="gameplay-preset" className="settings-picker">
        <PresetPicker />
      </SettingsGroup>
      <SettingsGroup title={t('game', 'automation')}>
        <SwitchRow
          id="smart-stops"
          checked={settings.smartStops}
          onChange={(v) => setSetting('smartStops', v)}
          label={t('game', 'smart_stops')}
          hint={t('game', 'smart_stops_hint')}
        />
        <SwitchRow
          id="auto-starting-player"
          checked={settings.autoStartingPlayer}
          onChange={(v) => setSetting('autoStartingPlayer', v)}
          label={t('game', 'auto_starting_player')}
          hint={t('lobby', 'settings_auto_starting_player_hint')}
        />
        <SwitchRow
          id="mana-auto"
          checked={settings.manaPayment.auto}
          onChange={() => setSetting('manaPayment', { ...settings.manaPayment, auto: !settings.manaPayment.auto })}
          label={t('game', 'mana_payment_auto')}
          hint={t('game', 'mana_payment_auto_tip')}
        />
      </SettingsGroup>
    </>
  )
}

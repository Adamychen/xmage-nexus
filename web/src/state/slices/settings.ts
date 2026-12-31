import { loadAutoAnswers, loadChoiceMemory, loadFxSettings, loadAudioSettings, loadMusicSettings, loadAppearanceSettings, loadManaPayment, loadHandRequestsAllowed, loadPhaseStops, loadGameLogAutoSave, loadBrowserNotifications, loadBoardRewind, loadTurnRecap, loadSmartStops, loadGameplayPreset, loadDeckStacksScale, loadDeckEditorView, loadDeckStacksGroup, loadDeckStacksSort, loadDeckStacksCopies, loadDeckTextOneColumn, loadDeckEditorDrawer, loadDeckStacksSeparateCreatures, loadDeckExportPrintings } from '../persistence'
import type { ZoomLevel, ManaPaymentStored, DeckEditorView, DeckStacksGroup, DeckStacksSort, DeckStacksCopies } from '../persistence'
import type { PhaseStops } from '../../net/commands'
import type { PrioritySoundMode } from '../../audio/prioritySound'
import type { AutoAnswerRule } from '../../game/autoAnswers'
import type { ChoiceMemoryRule } from '../../game/choiceMemory'
import { normalizePlaymat, type PlaymatId } from '../../appearance/playmats'
import { normalizeCardStyle, normalizeTapStyle, type CardStyle, type TapStyle } from '../../board/compactCard'
import { normalizeBoardSpotlight, normalizeSpotlightFollowTurn, normalizeBoardSpotlightPanel, normalizeBoardFill, normalizeStackCaption, normalizeCardRender, normalizeHandRail, normalizeHandRailWidth, normalizeHandRow, normalizePtBadgeMode, normalizeShowHandCost, normalizeShowManaSource, normalizeSicknessStyle, normalizeKeywordAuraMode, type CardRender, type KeywordAuraMode, type PtBadgeMode, type SicknessStyle } from '../../board/cardOverlays'
import { normalizeAppearanceChoice, type AppearanceChoice } from '../../appearance/appearanceChoice'
import { normalizeCardPreviewScale } from '../../board/cardPreviewScale'
import { gameplayPreset, isGameplayPresetId, type GameplayPresetId } from '../../settings/gameplayPresets'

export interface SettingsState {
  autoStartingPlayer: boolean
  appearance: AppearanceChoice
  smartStops: boolean
  deckStacksScale: number
  deckEditorView: DeckEditorView
  deckStacksGroup: DeckStacksGroup
  deckStacksSort: DeckStacksSort
  deckStacksCopies: DeckStacksCopies
  deckTextOneColumn: boolean
  deckEditorDrawer: boolean
  deckStacksSeparateCreatures: boolean
  deckExportPrintings: boolean
  gameplayPreset: GameplayPresetId | null
  autoSubmitSideboard?: boolean
  holdPriority: boolean
  autoAnswers: AutoAnswerRule[]
  choiceMemory: ChoiceMemoryRule[]
  manaPayment: ManaPaymentStored
  allowHandRequests: boolean
  phaseStops: PhaseStops
  gameLogAutoSave: boolean
  browserNotifications: boolean
  boardRewind: boolean
  turnRecap: boolean
  effects: boolean
  animationSpeed: number
  soundEnabled: boolean
  masterVolume: number
  sfxVolume: number
  uiVolume: number
  prioritySound: PrioritySoundMode
  musicEnabled: boolean
  musicVolume: number
  sleeveId: string
  playmatId: PlaymatId
  cardStyle: CardStyle
  tapStyle: TapStyle
  showHandCost: boolean
  showManaSource: boolean
  ptBadgeMode: PtBadgeMode
  cardRender: CardRender
  handRail: boolean
  handRailWidth: number
  handRow: boolean
  boardFill: boolean
  boardSpotlight: boolean
  boardSpotlightPanel: number
  spotlightFollowTurn: boolean
  stackCaption: boolean
  cardPreviewScale: number
  sicknessStyle: SicknessStyle
  keywordAura: KeywordAuraMode
  uiScale: ZoomLevel
  cjkBoost: boolean
  transparentDialogs: boolean
}

export interface SettingsSlice {
  settings: SettingsState
}

export function loadAppearanceSlice() {
  const appearance = loadAppearanceSettings()
  return {
    ...appearance,
    appearance: normalizeAppearanceChoice(appearance.appearance),
    transparentDialogs: appearance.transparentDialogs ?? false,
    playmatId: normalizePlaymat(appearance.playmatId),
    cardStyle: normalizeCardStyle(appearance.cardStyle),
    tapStyle: normalizeTapStyle(appearance.tapStyle),
    showHandCost: normalizeShowHandCost(appearance.showHandCost),
    showManaSource: normalizeShowManaSource(appearance.showManaSource),
    ptBadgeMode: normalizePtBadgeMode(appearance.ptBadgeMode),
    cardRender: normalizeCardRender(appearance.cardRender),
    handRail: normalizeHandRail(appearance.handRail),
    handRailWidth: normalizeHandRailWidth(appearance.handRailWidth),
    handRow: normalizeHandRow(appearance.handRow),
    boardFill: normalizeBoardFill(appearance.boardFill),
    boardSpotlight: normalizeBoardSpotlight(appearance.boardSpotlight),
    boardSpotlightPanel: normalizeBoardSpotlightPanel(appearance.boardSpotlightPanel),
    spotlightFollowTurn: normalizeSpotlightFollowTurn(appearance.spotlightFollowTurn),
    stackCaption: normalizeStackCaption(appearance.stackCaption),
    cardPreviewScale: normalizeCardPreviewScale(appearance.cardPreviewScale),
    sicknessStyle: normalizeSicknessStyle(appearance.sicknessStyle),
    keywordAura: normalizeKeywordAuraMode(appearance.keywordAura),
  }
}

const storedPresetId = loadGameplayPreset()
const storedPreset = isGameplayPresetId(storedPresetId) ? gameplayPreset(storedPresetId) : null

export const initialSettings: SettingsSlice = {
  settings: {
    autoStartingPlayer: false,
    smartStops: loadSmartStops(),
    deckStacksScale: loadDeckStacksScale(),
    deckEditorView: loadDeckEditorView(),
    deckStacksGroup: loadDeckStacksGroup(),
    deckStacksSort: loadDeckStacksSort(),
    deckStacksCopies: loadDeckStacksCopies(),
    deckTextOneColumn: loadDeckTextOneColumn(),
    deckEditorDrawer: loadDeckEditorDrawer(),
    deckStacksSeparateCreatures: loadDeckStacksSeparateCreatures(),
    deckExportPrintings: loadDeckExportPrintings(),
    gameplayPreset: storedPreset?.id ?? null,
    holdPriority: false,
    autoAnswers: loadAutoAnswers().map((entry, index) => ({ id: `auto-${index}`, ...entry })),
    choiceMemory: loadChoiceMemory().map((entry, index) => ({ id: `choice-${index}`, ...entry })),
    manaPayment: loadManaPayment(),
    allowHandRequests: loadHandRequestsAllowed(),
    phaseStops: loadPhaseStops(),
    gameLogAutoSave: loadGameLogAutoSave(),
    browserNotifications: loadBrowserNotifications(),
    boardRewind: loadBoardRewind(),
    turnRecap: loadTurnRecap(),
    ...loadFxSettings(),
    ...loadAudioSettings(),
    ...loadMusicSettings(),
    ...loadAppearanceSlice(),
    ...(storedPreset ? storedPreset.bundle : null),
  },
}

import { mergeOutReason, outReasonKey, parseOutReason } from '../board/outReason'
import { getState, setState } from './state'
import * as cmds from '../net/commands'
import { cleanMageText } from '../game/gameEventParser'
import type { ChatMessageEvent, DeckJson, GameView } from '../net/types'
import { advanceProgress, dungeonProgressKey, findDungeonGraph, parseDungeonEntry } from '../game/dungeons'
import { parseSpeedLevel, speedLevelKey } from '../game/speed'
import { pushServerPreferences } from './serverPreferences'
import { priorityWindowStop } from './automaticReply'
import { endOwnPlay } from './ownPlay'
import { manaPaymentActions } from '../game/manaPayment'
import { serverAutoAnswerActions } from '../game/autoAnswers'
import { gameplayPreset, PRESET_OWNED_KEYS, type GameplayPresetId } from '../settings/gameplayPresets'
import { emptyScreen, removeMatch } from './matches'
import { playedGameIds } from './gameUtils'
import type { ManaPaymentStored } from './persistence'
import { clearActiveGame, saveSmartStops, saveDeckStacksScale, loadDeckStacksScale, DECK_STACKS_SCALE_KEY, saveDeckEditorView, loadDeckEditorView, DECK_EDITOR_VIEW_KEY, saveDeckStacksGroup, loadDeckStacksGroup, DECK_STACKS_GROUP_KEY, saveDeckStacksSort, loadDeckStacksSort, DECK_STACKS_SORT_KEY, saveDeckStacksCopies, loadDeckStacksCopies, DECK_STACKS_COPIES_KEY, saveDeckTextOneColumn, loadDeckTextOneColumn, DECK_TEXT_ONE_COLUMN_KEY, saveDeckEditorDrawer, loadDeckEditorDrawer, DECK_EDITOR_DRAWER_KEY, saveDeckStacksSeparateCreatures, loadDeckStacksSeparateCreatures, DECK_STACKS_SEPARATE_CREATURES_KEY, saveDeckExportPrintings, loadDeckExportPrintings, DECK_EXPORT_PRINTINGS_KEY, saveActiveDeck, saveSeatedDecks, withSeatedDeck, saveFxSettings, saveAudioSettings, saveMusicSettings, saveAppearanceSettings, saveAutoAnswers, saveChoiceMemory, saveManaPayment, savePhaseStops, saveGameplayPreset, applyAppearanceToDocument, APPEARANCE_KEY, FX_SETTINGS_KEY, AUDIO_SETTINGS_KEY, MUSIC_SETTINGS_KEY, AUTO_ANSWERS_KEY, CHOICE_MEMORY_KEY, MANA_PAYMENT_KEY, PHASE_STOPS_KEY, SMART_STOPS_KEY, loadFxSettings, loadAudioSettings, loadMusicSettings, loadAutoAnswers, loadChoiceMemory, loadManaPayment, loadPhaseStops, loadSmartStops } from './persistence'
import { loadAppearanceSlice } from './slices/settings'
import { getLanguage } from '../i18n'
import { translateError } from '../i18n'
import { soundManager } from '../audio/soundManager'
import { resetPromptSound } from '../audio/promptSound'
import { playPriorityStopCue, type PriorityStopReason } from '../audio/prioritySound'
import type { AppState } from './state'
import {
  ROLLBACK_ACCEPT_ACTION, ROLLBACK_DENY_ACTION, ROLLBACK_PENDING_TTL_MS, rollbackAcceptChatText,
  startOwnRollbackVote, markMyVote, isRollbackVoting, dismissRollbackVote,
} from './rollbackVote'

export function clearError() {
  setState({ error: null })
}

export function setStoreError(error: string) {
  setState({ error })
}

/** Cambia la mano visible de la barra propia (Switch Hands / Mindslaver). */
export function setSwitchedHandKey(key: string | null) {
  setState({ switchedHandKey: key })
}

export function setSeatFocus(choice: { playerId: string; combatTurn: number | null } | null) {
  setState({ seatFocus: choice ? { gameId: getState().gameId, ...choice } : null })
}

/** BRD-37: the pointer moved onto a seat's pill or board (null when it left). */
export function setSeatPeek(playerId: string | null) {
  if (getState().seatPeek !== playerId) setState({ seatPeek: playerId })
}

/** MNA-15: what the pointer's card would tap; empty when it is on no castable card. */
export function setManaPreview(ids: string[]) {
  const shown = getState().manaPreview
  if (shown.length !== ids.length || ids.some((id, i) => shown[i] !== id)) setState({ manaPreview: ids })
}

/** CMB-8: lights a permanent on the board while a dialog points at it. */
export function setPointedCard(id: string | null) {
  if (getState().pointedCardId !== id) setState({ pointedCardId: id })
}

export function setSpotlight(choice: { gameId: string; playerId: string; pickedIn: string | null } | null) {
  setState({ spotlight: choice })
}

export function clearFeedback() {
  resetPromptSound()
  setState({ feedback: null })
}

/** Record a resolved venture-into-the-dungeon branch choice (client-side tracking). */
export function recordDungeonRoom(gameId: string, player: string, dungeon: string, room: string) {
  const graph = findDungeonGraph(dungeon)
  const key = dungeonProgressKey(gameId, player, graph ? graph.id : dungeon)
  const prev = getState().dungeonProgress[key] ?? []
  setState({ dungeonProgress: { ...getState().dungeonProgress, [key]: advanceProgress(prev, room) } })
}

/** Sniff server dungeon-entry broadcasts (all players, including opponents). */
export function sniffDungeonEntry(message: string, gameId: string | null) {
  if (!gameId) return
  const entry = parseDungeonEntry(message)
  if (!entry) return
  recordDungeonRoom(gameId, entry.player, entry.dungeon, entry.room)
}

/** Sniff server speed-level broadcasts (`PlayerImpl.initSpeed/increaseSpeed/decreaseSpeed`). */
export function sniffSpeedLevel(message: string, gameId: string | null) {
  if (!gameId) return
  const hit = parseSpeedLevel(message)
  if (!hit) return
  const key = speedLevelKey(gameId, hit.player)
  if (getState().speedLevels[key] === hit.level) return
  setState({ speedLevels: { ...getState().speedLevels, [key]: hit.level } })
}

/** Sniff why a player left the game (BRD-30): conceded, quit or died. A message about a player the
 *  current view already shows out (a dead player who then closes the table) changes nothing. */
export function sniffOutReason(message: string, gameId: string | null | undefined) {
  if (!gameId) return
  const hit = parseOutReason(message)
  if (!hit) return
  const s = getState()
  const named = hit.player.toLowerCase()
  const key = outReasonKey(gameId, hit.player)
  const current = s.outReasons[key]
  const alreadyOut = s.gameId === gameId && s.game?.players?.some((p) => p.hasLeft && p.name.trim().toLowerCase() === named)
  if (alreadyOut && current) return
  const next = mergeOutReason(current, hit.reason)
  if (next !== current) setState({ outReasons: { ...s.outReasons, [key]: next } })
}

/** Mensajes del servidor que sacan al jugador de la partida sin acabarla
 *  (Commander): al perder por daño la vista no marca `hasLeft`, solo llega el
 *  texto ("X has lost the game" / "X lost the game due to …" / "You…"). */
const ELIMINATION_RE = /^(.*?)\s+(?:has lost the game|lost the game|has left the game|has conceded|wants to concede)\b/i
const ELIMINATION_YOU_RE = /^you\s+(?:have\s+)?lost the game\b/i

export function sniffElimination(message: string, gameId: string | null | undefined): void {
  if (!gameId) return
  const s = getState()
  if (s.gameId !== gameId || s.elimination?.gameId === gameId) return
  const me = s.game?.players?.find((p) => p.controlled)
  if (!me) return
  const text = cleanMageText(message)
  if (ELIMINATION_YOU_RE.test(text)) {
    setState({ elimination: { gameId, dismissed: false } })
    return
  }
  const m = text.match(ELIMINATION_RE)
  if (!m) return
  const named = m[1].trim().toLowerCase()
  const mine = me.name.trim().toLowerCase()
  if (named && (named === mine || named === 'you' || named === 'tú')) {
    setState({ elimination: { gameId, dismissed: false } })
  }
}

/** "Seguir mirando": no volver a ofrecer salir en esta partida. */
export function dismissElimination(): void {
  const s = getState()
  if (s.elimination) {
    if (!s.elimination.dismissed) setState({ elimination: { ...s.elimination, dismissed: true } })
  } else if (s.gameId) {
    setState({ elimination: { gameId: s.gameId, dismissed: true } })
  }
}

export function setMyDeck(deck: DeckJson | null) {
  saveActiveDeck(deck)
  setState({ myDeck: deck, sideboard: deck?.sideboard ?? [] })
}

export function seatDeck(tableId: string, deck: DeckJson) {
  const seatedDecks = withSeatedDeck(getState().seatedDecks, tableId, deck)
  saveSeatedDecks(seatedDecks)
  setState({ seatedDecks })
  setMyDeck(deck)
}

export function clearGameEnd() {
  const pending = getState().pendingSideboardScreen
  if (pending) {
    setState({ gameEnd: null, sideboardScreen: pending, pendingSideboardScreen: null })
  } else {
    setState({ gameEnd: null })
  }
}

export function setWatchingTable(table: import('../net/types').TableView | null) {
  if (table) {
    setState({ phase: 'spectating_pending', watchingTable: table, error: null })
    void enterTableChat(table.tableId)
  } else {
    setState({ phase: 'lobby', watchingTable: null, error: null })
    exitTableChat()
  }
}

/** Une al chat propio de la mesa (U4-11, paridad con el chatPanel del TableWaitingDialog). */
export async function enterTableChat(tableId: string) {
  const s = getState()
  if (s.tableChatTableId === tableId && s.tableChatId) return
  exitTableChat()
  try {
    const cid = await cmds.getTableChatId(tableId)
    if (!cid) return
    if (getState().tableChatTableId) return
    setState({ tableChatId: cid, tableChatTableId: tableId })
    void cmds.joinChat(cid)
  } catch {
    // sin chat de mesa (torneo u otra causa): la sala degrada al chat global
  }
}

/** Abandona el chat de la mesa y limpia el estado. */
export function exitTableChat() {
  const s = getState()
  if (s.tableChatId) void Promise.resolve(cmds.leaveChat(s.tableChatId)).catch(() => {})
  if (s.tableChatId || s.tableChatTableId) setState({ tableChatId: null, tableChatTableId: null })
}

/** Une al chat propio del torneo (T4, paridad con el chatPanel del TournamentPanel). */
export async function enterTournamentChat(tournamentId: string) {
  const s = getState()
  if (s.tournamentChatTournamentId === tournamentId && s.tournamentChatId) return
  exitTournamentChat()
  try {
    const cid = await cmds.getTournamentChatId(tournamentId)
    if (!cid) return
    if (getState().tournamentChatTournamentId) return
    setState({ tournamentChatId: cid, tournamentChatTournamentId: tournamentId })
    void cmds.joinChat(cid)
  } catch {
    // sin chat de torneo: el panel degrada a solo bracket
  }
}

/** Abandona el chat del torneo y limpia el estado. */
export function exitTournamentChat() {
  const s = getState()
  if (s.tournamentChatId) void Promise.resolve(cmds.leaveChat(s.tournamentChatId)).catch(() => {})
  if (s.tournamentChatId || s.tournamentChatTournamentId) setState({ tournamentChatId: null, tournamentChatTournamentId: null })
}

/** Abre la sala de espera de la partida (paridad con el TableWaitingDialog de desktop). */
export function openStagingTable(tableId: string) {
  const t = getState().lobby?.tables.find((tb) => tb.tableId === tableId)
  setState({ phase: 'staging', stagingTableId: tableId, stagingIsTournament: t?.isTournament ?? false, error: null })
  void enterTableChat(tableId)
}

/** Vuelve al lobby sin abandonar el asiento (se puede regresar con "Ir a la mesa"). */
export function hideStaging() {
  setState({ phase: 'lobby', error: null })
}

async function exitStagingVia(action: (tableId: string) => Promise<unknown>) {
  const s = getState()
  const tableId = s.stagingTableId
  exitTableChat()
  setState({ phase: 'lobby', stagingTableId: null, stagingIsTournament: false, error: null })
  if (tableId) {
    try {
      await action(tableId)
    } catch {
      // el servidor puede rechazar el leave si la partida ya arrancó; el lobby queda igualmente
    }
  }
}

export async function leaveStagingTable() {
  const tableId = getState().stagingTableId
  if (!tableId) return exitStagingVia(async () => undefined)
  let res: Awaited<ReturnType<typeof cmds.leaveTable>> | undefined
  try {
    res = await cmds.leaveTable(tableId)
  } catch {
    res = undefined
  }
  if (res && !res.ok && getState().stagingTableId === tableId) {
    const code = (res as { errorCode?: string }).errorCode
    setState({ error: translateError(res.error || code || 'FAILED', 'leaveTable', code) })
    return
  }
  return exitStagingVia(async () => undefined)
}

export function removeStagingTable() {
  return exitStagingVia(async (tableId) => {
    const res = await cmds.removeTable(tableId)
    if (!res.ok) setState({ error: translateError(res.error || res.errorCode || 'FAILED', 'removeTable', res.errorCode) })
    return res
  })
}

/** Arranca la partida de la mesa en staging (solo dueño, la UI lo gatea). */
export async function startStagedMatch(): Promise<boolean> {
  const s = getState()
  if (!s.stagingTableId) return false
  const staged = s.lobby?.tables.find((tb) => tb.tableId === s.stagingTableId)
  const isTourney = staged?.isTournament ?? s.stagingIsTournament
  const action = isTourney ? 'startTournament' : 'startMatch'
  setState({ error: null })
  try {
    const res = (isTourney
      ? await cmds.startTournament(s.stagingTableId)
      : await cmds.startMatch(s.stagingTableId)) as { ok?: boolean; error?: string; errorCode?: string }
    if (res?.ok) return true
    setState({ error: translateError(res?.error || res?.errorCode || 'FAILED', action, res?.errorCode) })
    return false
  } catch (e) {
    const err = e as Error & { errorCode?: string }
    setState({ error: translateError(err.message, action, err.errorCode) })
    return false
  }
}

/**
 * Concede únicamente la partida individual en curso. No abandona el match:
 * si es Bo3 o Bo5 y el match continúa, el servidor enviará END_GAME_INFO y
 * luego SIDEBOARD para preparar la siguiente partida.
 */
export async function concedeGame(gameId: string) {
  await cmds.sendPlayerAction('CONCEDE', gameId)
}

/**
 * Concede y abandona el match por completo, saliendo de la mesa y volviendo al lobby.
 */
export async function concedeMatch(gameId?: string | null) {
  const s = getState()
  const gid = gameId ?? s.gameId
  if (gid) {
    const me = s.game?.players?.find((p) => p.controlled)
    if (me) {
      void cmds.sendPlayerAction('CONCEDE', gid)
      void cmds.quitMatch(gid)
    }
  }
  returnToLobby()
}

export function openRollbackDialog() {
  setState({ rollbackDialogOpen: true })
}

export function closeRollbackDialog() {
  setState({ rollbackDialogOpen: false })
}

export async function requestRollback(gameId: string, turnsToRollback = 0) {
  startOwnRollbackVote(gameId, turnsToRollback)
  const res = await cmds.sendPlayerAction('ROLLBACK_TURNS', gameId, turnsToRollback)
  if (!res.ok) {
    dismissRollbackVote()
    setState({ error: res.error ?? 'Error requesting rollback' })
  } else {
    // El ok del proxy solo confirma el envío: el servidor puede negar después.
    // Armar ya (sin carreras) para aceptar la vista restaurada cuando ejecute.
    armRollbackPending(gameId)
  }
  return res
}

export async function voteRollback(gameId: string, accept: boolean, requesterUserId?: string) {
  const action = accept ? ROLLBACK_ACCEPT_ACTION : ROLLBACK_DENY_ACTION
  const res = await cmds.sendPlayerAction(action, gameId, requesterUserId)
  if (!res.ok) {
    setState({ error: res.error ?? 'Error sending rollback vote' })
    return res
  }
  markMyVote(gameId, accept ? 'accepted' : 'denied')
  if (accept) {
    armRollbackPending(gameId)
    const chatId = getState().gameChatId
    if (chatId) void cmds.sendChatMessage(chatId, rollbackAcceptChatText(getState().game?.turn ?? 0))
  }
  return res
}

export async function requestUndo(gameId: string) {
  const res = await cmds.sendPlayerAction('UNDO', gameId)
  if (!res.ok) {
    setState({ error: res.error ?? 'Error requesting undo' })
  }
  return res
}

/** Marca que hay un rollback en curso para gameId: la próxima vista con posición
 * vieja (turno/paso hacia atrás) se acepta como restaurada en vez de descartarse.
 * Se arma con la acción propia (pedir/aceptar) o el anuncio del servidor, y se
 * desarma al consumir, al denegarse o al cerrar la partida. */
export function armRollbackPending(gameId: string | null | undefined): void {
  if (gameId) setState({ rollbackPendingFor: gameId, rollbackPendingAt: Date.now() })
}

export function disarmRollbackPending(): void {
  if (getState().rollbackPendingFor != null) setState({ rollbackPendingFor: null, rollbackPendingAt: null })
}

/** Armed for gameId and still fresh: a vote still on screen keeps it alive;
 * otherwise it expires ROLLBACK_PENDING_TTL_MS after the last arm (request,
 * accept or server announce), so a vote that never resolves cannot later let
 * a stale, out-of-order view overwrite the board. */
export function isRollbackPending(s: Pick<AppState, 'rollbackPendingFor' | 'rollbackPendingAt' | 'rollbackVote'>, gameId: string | null | undefined, now = Date.now()): boolean {
  if (!gameId || s.rollbackPendingFor !== gameId) return false
  if (isRollbackVoting(s.rollbackVote, gameId) && !s.rollbackVote?.hidden) return true
  return s.rollbackPendingAt != null && now - s.rollbackPendingAt < ROLLBACK_PENDING_TTL_MS
}

export function returnToLobby() {
  const s = getState()
  const gameId = s.gameId
  clearActiveGame()
  if (gameId) {
    const me = s.game?.players?.find((p) => p.controlled)
    if (!me) {
      void cmds.stopWatching(gameId)
    } else {
      void cmds.quitMatch(gameId)
    }
    removeMatch(gameId)
  }
  if (s.gameChatId) {
    void cmds.leaveChat(s.gameChatId)
  }
  if (s.watchingTable) {
    void cmds.leaveTable(s.watchingTable.tableId)
  }
  const leavingStaging = s.phase === 'staging'
  if (leavingStaging && s.stagingTableId) {
    void cmds.leaveTable(s.stagingTableId)
  }
  exitTableChat()
  exitTournamentChat()
  setState({
    ...emptyScreen(s),
    phase: 'lobby',
    ...(leavingStaging ? { stagingTableId: null, stagingIsTournament: false } : null),
    tableChatId: null,
    tableChatTableId: null,
    tournamentChatId: null,
    tournamentChatTournamentId: null,
  })
}

export function dismissTurnRecap(key?: string) {
  const current = getState().turnRecap
  if (!current || (key && current.key !== key)) return
  setState({ turnRecap: null })
}

type SettingsKey = keyof AppState['settings']
const FX_KEYS: SettingsKey[] = ['effects', 'animationSpeed']
const AUDIO_KEYS: SettingsKey[] = ['soundEnabled', 'masterVolume', 'sfxVolume', 'uiVolume', 'prioritySound']
const MUSIC_KEYS: SettingsKey[] = ['musicEnabled', 'musicVolume']
const APPEARANCE_KEYS: SettingsKey[] = ['appearance', 'sleeveId', 'uiScale', 'cjkBoost', 'transparentDialogs', 'playmatId', 'cardStyle', 'tapStyle', 'showHandCost', 'showManaSource', 'ptBadgeMode', 'sicknessStyle', 'keywordAura', 'cardRender', 'handRail', 'handRailWidth', 'handRow', 'boardFill', 'boardSpotlight', 'boardSpotlightPanel', 'stackCaption', 'cardPreviewScale']

function persistClientSettings(next: AppState['settings'], prev: AppState['settings']) {
  const changed = (keys: SettingsKey[]) => keys.some((key) => next[key] !== prev[key])
  const { effects, animationSpeed, soundEnabled, masterVolume, sfxVolume, uiVolume, prioritySound, musicEnabled, musicVolume, appearance, sleeveId, playmatId, cardStyle, tapStyle, showHandCost, showManaSource, ptBadgeMode, sicknessStyle, keywordAura, cardRender, handRail, handRailWidth, handRow, boardFill, boardSpotlight, boardSpotlightPanel, stackCaption, cardPreviewScale, uiScale, cjkBoost, transparentDialogs, autoAnswers, choiceMemory, manaPayment, phaseStops, smartStops } = next
  if (changed(FX_KEYS)) saveFxSettings({ effects, animationSpeed })
  if (changed(AUDIO_KEYS)) saveAudioSettings({ soundEnabled, masterVolume, sfxVolume, uiVolume, prioritySound })
  if (changed(MUSIC_KEYS)) saveMusicSettings({ musicEnabled, musicVolume })
  if (changed(APPEARANCE_KEYS)) saveAppearanceSettings({ appearance, sleeveId, uiScale, cjkBoost, transparentDialogs, playmatId, cardStyle, tapStyle, showHandCost, showManaSource, ptBadgeMode, sicknessStyle, keywordAura, cardRender, handRail, handRailWidth, handRow, boardFill, boardSpotlight, boardSpotlightPanel, stackCaption, cardPreviewScale })
  if (changed(['autoAnswers'])) saveAutoAnswers(autoAnswers.map(({ pattern, answer, key }) => (key ? { pattern, answer, key } : { pattern, answer })))
  if (changed(['choiceMemory'])) saveChoiceMemory(choiceMemory.map(({ pattern, value }) => ({ pattern, value })))
  if (changed(['manaPayment'])) saveManaPayment({ ...manaPayment })
  if (changed(['phaseStops'])) savePhaseStops({ ...phaseStops })
  if (changed(['smartStops'])) saveSmartStops(smartStops)
  if (changed(['deckStacksScale'])) saveDeckStacksScale(next.deckStacksScale)
  if (changed(['deckEditorView'])) saveDeckEditorView(next.deckEditorView)
  if (changed(['deckStacksGroup'])) saveDeckStacksGroup(next.deckStacksGroup)
  if (changed(['deckStacksSort'])) saveDeckStacksSort(next.deckStacksSort)
  if (changed(['deckStacksCopies'])) saveDeckStacksCopies(next.deckStacksCopies)
  if (changed(['deckTextOneColumn'])) saveDeckTextOneColumn(next.deckTextOneColumn)
  if (changed(['deckEditorDrawer'])) saveDeckEditorDrawer(next.deckEditorDrawer)
  if (changed(['deckStacksSeparateCreatures'])) saveDeckStacksSeparateCreatures(next.deckStacksSeparateCreatures)
  if (changed(['deckExportPrintings'])) saveDeckExportPrintings(next.deckExportPrintings)
  applyRuntimeSettings(next)
}

function applyRuntimeSettings(settings: AppState['settings']) {
  const { sleeveId, uiScale, cjkBoost, transparentDialogs, soundEnabled, masterVolume, sfxVolume, uiVolume, musicEnabled, musicVolume } = settings
  try { applyAppearanceToDocument({ sleeveId, uiScale, cjkBoost, transparentDialogs }, getLanguage()) } catch {}
  soundManager.setSettings({ soundEnabled, masterVolume, sfxVolume, uiVolume })
  soundManager.setMusicVolume(musicEnabled ? musicVolume : 0)
}

const SETTINGS_STORAGE_LOADERS: Record<string, () => Partial<AppState['settings']>> = {
  [FX_SETTINGS_KEY]: loadFxSettings,
  [AUDIO_SETTINGS_KEY]: loadAudioSettings,
  [MUSIC_SETTINGS_KEY]: loadMusicSettings,
  [APPEARANCE_KEY]: loadAppearanceSlice,
  [AUTO_ANSWERS_KEY]: () => ({ autoAnswers: loadAutoAnswers().map((entry, index) => ({ id: `auto-${index}`, ...entry })) }),
  [CHOICE_MEMORY_KEY]: () => ({ choiceMemory: loadChoiceMemory().map((entry, index) => ({ id: `choice-${index}`, ...entry })) }),
  [MANA_PAYMENT_KEY]: () => ({ manaPayment: loadManaPayment() }),
  [PHASE_STOPS_KEY]: () => ({ phaseStops: loadPhaseStops() }),
  [SMART_STOPS_KEY]: () => ({ smartStops: loadSmartStops() }),
  [DECK_STACKS_SCALE_KEY]: () => ({ deckStacksScale: loadDeckStacksScale() }),
  [DECK_EDITOR_VIEW_KEY]: () => ({ deckEditorView: loadDeckEditorView() }),
  [DECK_STACKS_GROUP_KEY]: () => ({ deckStacksGroup: loadDeckStacksGroup() }),
  [DECK_STACKS_SORT_KEY]: () => ({ deckStacksSort: loadDeckStacksSort() }),
  [DECK_STACKS_COPIES_KEY]: () => ({ deckStacksCopies: loadDeckStacksCopies() }),
  [DECK_TEXT_ONE_COLUMN_KEY]: () => ({ deckTextOneColumn: loadDeckTextOneColumn() }),
  [DECK_EDITOR_DRAWER_KEY]: () => ({ deckEditorDrawer: loadDeckEditorDrawer() }),
  [DECK_STACKS_SEPARATE_CREATURES_KEY]: () => ({ deckStacksSeparateCreatures: loadDeckStacksSeparateCreatures() }),
  [DECK_EXPORT_PRINTINGS_KEY]: () => ({ deckExportPrintings: loadDeckExportPrintings() }),
}

export function syncSettingsFromStorage(key: string | null) {
  const slice: Partial<AppState['settings']> = {}
  const loaders = key === null ? Object.values(SETTINGS_STORAGE_LOADERS) : Object.hasOwn(SETTINGS_STORAGE_LOADERS, key) ? [SETTINGS_STORAGE_LOADERS[key]] : []
  for (const load of loaders) Object.assign(slice, load())
  if (Object.keys(slice).length === 0) return
  setState({ settings: { ...getState().settings, ...slice } })
  applyRuntimeSettings(getState().settings)
}

export function watchAppearanceStorage(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || Object.hasOwn(SETTINGS_STORAGE_LOADERS, event.key)) syncSettingsFromStorage(event.key)
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}

export function setSetting<K extends keyof AppState['settings']>(key: K, value: AppState['settings'][K]) {
  const prev = getState().settings
  const next = { ...prev, [key]: value }
  if (key === 'handRow' && value === true) next.handRail = false
  if (key === 'handRail' && value === true) next.handRow = false
  if (PRESET_OWNED_KEYS.has(key) && next.gameplayPreset) {
    next.gameplayPreset = null
    saveGameplayPreset(null)
  }
  setState({ settings: next })
  persistClientSettings(next, prev)
  if (key === 'autoAnswers') syncAutoAnswersToServer()
  if (key === 'manaPayment') pushManaPayment(next.manaPayment, prev.manaPayment)
  // One set of stops (SET-11): a change from Settings or from the board reaches the
  // running game's HumanPlayer right away, not on the next game. A sleeve (APR-6) and a mat
  // (BRD-72) ride in the same object, so changing either mid-game reaches the other seats the
  // same way.
  if (key === 'smartStops' || key === 'phaseStops' || key === 'manaPayment' || key === 'sleeveId' || key === 'playmatId') {
    if (playedGameIds(getState()).length > 0) pushServerPreferences(next)
  }
}

/** MNA-4: every change of the payment preferences reaches the running games from here. With `prev`, only the modes that changed. */
function pushManaPayment(next: ManaPaymentStored, prev?: ManaPaymentStored) {
  const known = prev ? manaPaymentActions(prev) : []
  const changed = manaPaymentActions(next).filter((action) => !known.includes(action))
  for (const gameId of playedGameIds(getState())) {
    for (const action of changed) void cmds.sendManaPaymentMode(action, gameId)
  }
}

/**
 * Deja las respuestas automáticas del servidor (HumanPlayer de XMage) igual que
 * las reglas locales. Solo jugando: un espectador no tiene HumanPlayer.
 */
export function syncAutoAnswersToServer() {
  const s = getState()
  const actions = serverAutoAnswerActions(s.settings.autoAnswers ?? [])
  for (const gameId of playedGameIds(s)) {
    for (const { action, data } of actions) void cmds.sendPlayerAction(action, gameId, data)
  }
}

/** Aplica un preset de automatización completo (maná, auto-pass, paradas) y lo empuja al servidor si hay partida. */
export function applyGameplayPreset(id: GameplayPresetId) {
  const s = getState()
  const preset = gameplayPreset(id)
  const next: AppState['settings'] = { ...s.settings, ...preset.bundle, gameplayPreset: id }
  setState({ settings: next })
  saveGameplayPreset(id)
  persistClientSettings(next, s.settings)
  if (playedGameIds(s).length === 0) return
  pushManaPayment(next.manaPayment)
  pushServerPreferences(next)
}

let lastSmartAnswer: GameView | null = null
let lastCuedStop: GameView | null = null

/**
 * Why this priority window is not passed for the player, or null when it is.
 * Every reason is a moment the player has to act in, which is what the
 * `on-stop` priority cue announces.
 */
function priorityStopReason(s: AppState, game: GameView): PriorityStopReason | null {
  if (s.feedback) return 'prompt'
  if (isRollbackVoting(s.rollbackVote, s.gameId)) return 'rollback-vote'
  const stop = priorityWindowStop(s.gameId ?? '', game, s.settings)
  if (stop !== 'controlled-priority' && s.combat && s.combat.selectable.length > 0) return 'combat'
  return stop
}

export function maybeAutoPass(game: GameView) {
  const s = getState()
  if (!s.settings.smartStops || !s.gameId) return
  const me = game.players?.find((p) => p.controlled)
  if (!me?.hasPriority) return
  // The window the server opened and that is still the one on screen: the
  // GAME_UPDATEs around it carry no decision to take.
  const request = s.priorityRequest
  if (!request || s.game !== request) return

  const stop = priorityStopReason(s, game)
  if (stop) {
    if (request !== lastCuedStop) {
      lastCuedStop = request
      playPriorityStopCue(s.settings.prioritySound, s.settings.smartStops, stop)
    }
    return
  }
  if (request === lastSmartAnswer) return
  lastSmartAnswer = request
  endOwnPlay(s.gameId)
  void cmds.sendPlayerBoolean(false, s.gameId)
}

export function appendLocalChatMessage(message: string, chatId?: string | null): void {
  const s = getState()
  const localMsg: ChatMessageEvent = {
    chatId: chatId ?? s.roomChatId ?? '',
    username: '',
    message,
    messageType: 'SYSTEM',
  }
  setState({ chatMessages: [...s.chatMessages, localMsg].slice(-300) })
}

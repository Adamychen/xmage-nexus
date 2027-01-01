import * as cmds from '../net/commands'
import type { GameEndInfo, GameView, TableView } from '../net/types'
import { raiseAttention } from '../game/attentionAlerts'
import { hideHandHints } from '../game/hiddenHandHints'
import { soundManager } from '../audio/soundManager'
import { t as tStatic, translateError } from '../i18n'
import { automaticReply, sendAutomaticReply } from './automaticReply'
import { endOwnPlay } from './ownPlay'
import { getState, setState } from './state'
import type { AppState, MatchEntry, SideboardScreenState } from './state'
import { gameEventOrder, gameViewFrom, matchIsOver, noteGameEvent } from './gameUtils'
import { pushGameSettings, recordMatch } from './events/game'
import { handleUserRequestDialog } from './events/prompts'
import { clearActiveGame, saveActiveGame } from './persistence'
import { forgetPlayedGame, rememberGameStart } from './playedGames'
import { clearFlights } from '../board/flightManager'
import { endLibraryPlan } from './libraryPlanRunner'
import { exitTableChat } from './actions'
import { ROLLBACK_ACCEPT_ACTION, ROLLBACK_PENDING_TTL_MS, isRollbackVoting } from './rollbackVote'
import { buildSideboardScreen, submitSideboard, wasSideboardSubmitted, withSideboardDraft } from './events/sideboard'

const PROMPT_METHOD = /^GAME_(SELECT|ASK|TARGET|CHOOSE_|PLAY_|GET_)/

const NEW_ENTRY: Omit<MatchEntry, 'gameId'> = {
  tableId: null,
  parentTableId: null,
  tableName: null,
  view: null,
  waiting: null,
  waitingMethod: null,
  waitingTurn: null,
  sideboard: null,
  request: null,
  held: null,
  ended: null,
  over: false,
  log: [],
  inLobby: false,
  listedOnly: false,
}

const NOT_WAITING = { waiting: null, waitingMethod: null, waitingTurn: null } as const

export function upsertMatch(gameId: string, patch: Partial<MatchEntry>): void {
  const { matches } = getState()
  setState({ matches: { ...matches, [gameId]: { ...NEW_ENTRY, ...matches[gameId], ...patch, gameId } } })
}

export function removeMatch(gameId: string): void {
  forgetPlayedGame(gameId)
  const { matches, leftGames } = getState()
  const { [gameId]: gone, ...rest } = matches
  if (gone) setState({ matches: rest, leftGames: { ...leftGames, [gameId]: true } })
}

function voteOpen(entry: MatchEntry): boolean {
  const buttons = (entry.request ?? {}) as Record<string, unknown>
  if ([buttons.button1Action, buttons.button2Action, buttons.button3Action].includes(ROLLBACK_ACCEPT_ACTION)) return true
  const vote = entry.held?.rollbackVote ?? null
  return isRollbackVoting(vote, entry.gameId) && Date.now() - vote!.startedAt < ROLLBACK_PENDING_TTL_MS
}

/** What is left to answer once a prompt is settled: a request of another player outlives it. */
function settled(entry: MatchEntry): Pick<MatchEntry, 'waiting' | 'waitingMethod' | 'waitingTurn'> {
  const requested = !!entry.request || !!entry.held?.userRequest
    || (voteOpen(entry) && entry.held?.rollbackVote?.myVote === 'pending')
  return requested ? { waiting: 'prompt', waitingMethod: 'USER_REQUEST_DIALOG', waitingTurn: null } : NOT_WAITING
}

export function isOnScreen(s: AppState, gameId: string): boolean {
  return (s.phase === 'game' && s.gameId === gameId) || s.resumingGameId === gameId
}

function entryOfTable(s: AppState, tableId: string | null): MatchEntry | undefined {
  return tableId ? Object.values(s.matches).find((m) => m.tableId === tableId) : undefined
}

export function opensInBackground(s: AppState, gameId: string, tableId: string | null): boolean {
  if (isOnScreen(s, gameId)) return false
  if (tableId && s.phase === 'staging' && s.stagingTableId === tableId) return false
  const shown = s.phase === 'game' && s.gameId ? s.matches[s.gameId] : undefined
  const current = shown?.ended ? undefined : shown
  if (tableId && current?.tableId === tableId) return false
  const known = Object.values(s.matches).some((m) => (m.gameId === gameId || (!!tableId && m.tableId === tableId))
    && !m.ended && !m.listedOnly && !isOnScreen(s, m.gameId))
  if (known || s.resumingGameId) return true
  return !!current?.tableId && !!tableId
}

function alertPlayer(gameId: string, title: string, body: string): void {
  soundManager.play('prompt_open', 'ui')
  if (typeof document === 'undefined' || !document.hidden) return
  raiseAttention({ label: title, title, body, tag: `mage-${gameId}`, notify: getState().settings.browserNotifications })
}

export function markWaiting(gameId: string, waiting: 'prompt' | 'sideboard', method: string, turn: number | null): void {
  const wasWaiting = getState().matches[gameId]?.waiting
  upsertMatch(gameId, { waiting, waitingMethod: method, waitingTurn: turn })
  if (wasWaiting) return
  alertPlayer(gameId, tStatic('game', 'notify_response'), tStatic('game', 'notify_response_body'))
}

function startGame(data: unknown): boolean {
  const d = data as { gameId?: string; currentTableId?: string; parentTableId?: string; tableName?: string } | null
  const gameId = d?.gameId
  if (!gameId) return false
  const s = getState()
  const tableId = d.currentTableId ?? null
  const background = opensInBackground(s, gameId, tableId)
  const sameTable = tableId ? Object.values(s.matches).filter((m) => m.tableId === tableId) : []
  for (const m of sameTable) if (m.gameId !== gameId) removeMatch(m.gameId)
  if (!background && s.phase === 'game' && s.gameId && s.gameId !== gameId) removeMatch(s.gameId)
  const table = s.lobby?.tables.find((t) => t.tableId === tableId)
  upsertMatch(gameId, {
    tableId: tableId ?? s.matches[gameId]?.tableId ?? null,
    parentTableId: d.parentTableId ?? null,
    tableName: table?.tableName ?? d.tableName ?? s.matches[gameId]?.tableName ?? sameTable[0]?.tableName ?? null,
    listedOnly: false,
  })
  if (background) {
    if (tableId && s.stagingTableId === tableId) {
      exitTableChat()
      setState({ stagingTableId: null, stagingIsTournament: false })
    }
    void cmds.joinGame(gameId)
  }
  return background
}

function sideboardOffScreen(entry: MatchEntry, data: unknown): void {
  const auto = getState().settings.autoSubmitSideboard
  if (!auto) markWaiting(entry.gameId, 'sideboard', 'SIDEBOARD', null)
  void buildSideboardScreen(data).then((screen) => {
    if (!screen) return
    if (auto) submitSideboard(screen)
    else if (!holdSideboardOffScreen(screen)) setState({ sideboardScreen: screen })
  })
}

/** Keeps the sideboard of a game its player has switched away from. True when it was kept. */
export function holdSideboardOffScreen(screen: SideboardScreenState): boolean {
  const s = getState()
  const entry = entryOfTable(s, screen.tableId)
  if (!entry || isOnScreen(s, entry.gameId)) return false
  if (s.settings.autoSubmitSideboard) {
    submitSideboard(screen)
    return true
  }
  upsertMatch(entry.gameId, { sideboard: screen })
  if (entry.waiting !== 'sideboard') markWaiting(entry.gameId, 'sideboard', 'SIDEBOARD', null)
  return true
}

function updateView(entry: MatchEntry, method: string, view: GameView, messageId?: number): void {
  if (gameEventOrder(entry.gameId, messageId) === 'older') return
  noteGameEvent(entry.gameId, messageId, method === 'GAME_INIT')
  const patch: Partial<MatchEntry> = { view: hideHandHints(view, view) }
  const me = view.players?.find((p) => p.controlled)
  if (!entry.view && me?.hasLeft && (view.players?.length ?? 0) > 2) {
    removeMatch(entry.gameId)
    return
  }
  const answered = entry.waiting === 'prompt' && (
    method === 'GAME_INIT'
    || (entry.waitingTurn != null && view.turn > entry.waitingTurn)
    || (entry.waitingMethod === 'GAME_SELECT' && !me?.hasPriority)
  )
  upsertMatch(entry.gameId, answered ? { ...patch, ...settled(entry) } : patch)
}

function gameEvent(entry: MatchEntry, method: string, data: unknown, messageId?: number): void {
  const { gameId } = entry
  const view = gameViewFrom(data)
  if (view) updateView(entry, method, view, messageId)
  if (!getState().matches[gameId]) return
  if (method === 'GAME_INIT') {
    if (view) rememberGameStart(gameId, view)
    pushGameSettings(gameId)
  }
  if (method === 'GAME_OVER') {
    upsertMatch(gameId, { ...NOT_WAITING, request: null, held: null })
  }
  if (method === 'END_GAME_INFO') {
    const end = (data ?? {}) as GameEndInfo
    recordMatch(end, gameId, entry.view)
    const ended = matchIsOver(end) ? end : null
    upsertMatch(gameId, { ...NOT_WAITING, request: null, held: null, ended })
    if (ended) alertPlayer(gameId, tStatic('game', 'match_finished'), end.matchInfo ?? '')
  }
  if (method === 'USER_REQUEST_DIALOG') {
    upsertMatch(gameId, { request: data })
    markWaiting(gameId, 'prompt', method, entry.view?.turn ?? null)
  }
  if (PROMPT_METHOD.test(method)) {
    const current = view ?? entry.view
    const now = getState().matches[gameId]
    const voting = method === 'GAME_SELECT' && voteOpen(now)
    const reply = voting ? null : automaticReply(method, gameId, data, current, getState().settings)
    if (reply) {
      if (method === 'GAME_SELECT') endOwnPlay(gameId)
      upsertMatch(gameId, settled(now))
      sendAutomaticReply(reply, gameId)
    } else {
      markWaiting(gameId, 'prompt', method, current?.turn ?? null)
    }
  }
}

/** Takes the events of a game being played that is not on screen (GME-4, GME-5). True when consumed. */
export function routeBackgroundEvent(method: string, objectId: string | null, data: unknown, messageId?: number): boolean {
  if (method === 'START_GAME') return startGame(data)
  const s = getState()
  if (method === 'SIDEBOARD') {
    const entry = entryOfTable(s, (data as { currentTableId?: string } | null)?.currentTableId ?? objectId)
    if (!entry || isOnScreen(s, entry.gameId)) return false
    sideboardOffScreen(entry, data)
    return true
  }
  if (!method.startsWith('GAME_') && method !== 'END_GAME_INFO' && method !== 'USER_REQUEST_DIALOG') return false
  const gameId = objectId ?? (data as { gameId?: string } | null)?.gameId
  const entry = gameId ? s.matches[gameId] : undefined
  if (!entry) return false
  if (method === 'GAME_OVER' || method === 'END_GAME_INFO') upsertMatch(entry.gameId, { over: true })
  if (isOnScreen(s, entry.gameId)) return false
  gameEvent(entry, method, data, messageId)
  return true
}

/** The game of a table being played now: the server lists the games of a match in order. */
export function currentGameOf(table: TableView): string | null {
  return table.games?.at(-1) ?? null
}

/** Finds the games in progress the client does not know about, after a reload for example, and
 *  drops the ones whose table is gone (GME-7). */
export function syncMatches(tables: TableView[], username?: string): void {
  const name = username?.trim().toLowerCase()
  if (!name) return
  const listed = new Map<string, TableView>()
  for (const table of tables) {
    const gameId = currentGameOf(table)
    if (gameId && !table.isTournament && table.tableState !== 'FINISHED') listed.set(gameId, table)
  }
  for (const entry of Object.values(getState().matches)) {
    const known = listed.has(entry.gameId) || tables.some((t) => t.tableId === entry.tableId && t.tableState !== 'FINISHED')
    if (!known && entry.inLobby && !entry.ended && !isOnScreen(getState(), entry.gameId)) removeMatch(entry.gameId)
  }
  for (const [gameId, table] of listed) {
    const s = getState()
    const entry = s.matches[gameId]
    if (entry?.inLobby) continue
    const seated = table.seats?.some((seat) => seat.playerName?.toLowerCase() === name)
    if (!entry && (!seated || table.tableState !== 'DUELING' || s.leftGames[gameId])) continue
    if (!entry) {
      const previous = entryOfTable(s, table.tableId)
      if (previous && isOnScreen(s, previous.gameId)) continue
      if (previous) removeMatch(previous.gameId)
    }
    upsertMatch(gameId, { tableId: table.tableId, tableName: table.tableName, inLobby: true, ...(entry ? null : { listedOnly: true }) })
    if (!entry && !isOnScreen(s, gameId)) void cmds.joinGame(gameId)
  }
}

const isGameLog = (entry: { channel?: string }) => (entry.channel ?? 'system') === 'game'

/** Everything the store holds about the game on screen, empty. */
export function emptyScreen(s: AppState): Partial<AppState> {
  return {
    watchingTable: null,
    watchedGameRunning: null,
    game: null,
    gameId: null,
    gameChatId: null,
    chatMessages: s.roomChatId ? s.chatMessages.filter((m) => !m.chatId || m.chatId === s.roomChatId) : s.chatMessages,
    switchedHandKey: null,
    seatFocus: null,
    seatPeek: null,
    manaPreview: [],
    pointedCardId: null,
    spotlight: null,
    playableIds: [],
    playableWindow: null,
    combat: null,
    feedback: null,
    gameEnd: null,
    turnRecap: null,
    enteredThisTurn: {},
    sideboardScreen: null,
    pendingSideboardScreen: null,
    userRequest: null,
    rollbackDialogOpen: false,
    rollbackPendingFor: null,
    rollbackPendingAt: null,
    manaUndo: null,
    rollbackVote: null,
    viewer: null,
    playerMenu: null,
    inspectedCard: null,
    gameModal: null,
    priorityRequest: null,
    waitingFor: null,
    elimination: null,
    resumingGameId: null,
    error: null,
  }
}

function holdScreen(s: AppState, gameId: string): void {
  const me = s.game?.players?.find((p) => p.controlled)
  const left = s.sideboardScreen ?? s.pendingSideboardScreen
  const sideboard = left && !wasSideboardSubmitted(left) ? withSideboardDraft(left) : null
  const voting = s.rollbackVote?.outcome === 'voting' && s.rollbackVote.myVote === 'pending'
  const deciding = !!s.feedback || !!s.userRequest || voting
    || (!!s.priorityRequest && s.priorityRequest === s.game && !!me?.hasPriority)
  const waiting = sideboard ? 'sideboard' : deciding ? 'prompt' : null
  upsertMatch(gameId, {
    view: s.game,
    log: s.log.filter(isGameLog),
    sideboard,
    held: {
      userRequest: s.userRequest,
      rollbackVote: s.rollbackVote,
      rollbackPendingFor: s.rollbackPendingFor,
      rollbackPendingAt: s.rollbackPendingAt,
      elimination: s.elimination,
      switchedHandKey: s.switchedHandKey,
    },
    waiting,
    waitingMethod: waiting ? s.feedback?.method ?? (s.userRequest || voting ? 'USER_REQUEST_DIALOG' : 'GAME_SELECT') : null,
    waitingTurn: waiting ? s.game?.turn ?? null : null,
  })
}

function leaveScreen(): void {
  endLibraryPlan()
  clearFlights()
  const s = getState()
  const { gameId } = s
  const entry = gameId ? s.matches[gameId] : undefined
  if (gameId && entry?.ended) removeMatch(gameId)
  else if (gameId && entry) holdScreen(s, gameId)
  else if (gameId) void cmds.stopWatching(gameId)
  if (s.gameChatId) void cmds.leaveChat(s.gameChatId)
  setState({ ...emptyScreen(s), log: s.log.filter((e) => !isGameLog(e)) })
}

/** The lobby, with the game on screen still being played (GME-7). */
export function parkGame(): void {
  leaveScreen()
  clearActiveGame()
  setState({ phase: 'lobby' })
}

async function joinChatOf(gameId: string): Promise<void> {
  const chatId = await cmds.getGameChatId(gameId)
  if (!chatId || !isOnScreen(getState(), gameId)) return
  setState({ gameChatId: chatId })
  void cmds.joinChat(chatId)
}

/** Shows another game being played; the one on screen goes on without conceding (GME-3). */
export async function switchToGame(gameId: string): Promise<boolean> {
  const before = getState()
  if (!before.matches[gameId]) return false
  if (before.phase === 'game' && before.gameId === gameId) return true
  leaveScreen()
  const s = getState()
  const entry = s.matches[gameId]
  if (!entry) return false
  const { sideboard } = entry
  const elapsed = Math.floor((Date.now() - (sideboard?.receivedAt ?? Date.now())) / 1000)
  setState({
    phase: 'game',
    gameId,
    game: entry.view,
    gameEnd: entry.ended,
    log: [...s.log, ...entry.log].sort((a, b) => a.id - b.id),
    ...entry.held,
    sideboardScreen: sideboard
      ? { ...sideboard, timeLeft: Math.max(0, sideboard.timeLeft - elapsed), receivedAt: Date.now() }
      : null,
  })
  upsertMatch(gameId, { ...NOT_WAITING, sideboard: null, request: null, held: null, log: [], listedOnly: false })
  if (entry.ended) {
    clearActiveGame()
    return true
  }
  saveActiveGame(gameId)
  if (entry.request) handleUserRequestDialog(entry.request, gameId, getState())
  void joinChatOf(gameId).catch(() => {})
  const reply = await cmds.joinGame(gameId).catch((e: Error) => ({ ok: false, error: e.message }))
  const presence = reply?.ok && !entry.over ? await cmds.gamePresence(gameId).catch(() => 'unknown' as const) : 'unknown'
  const after = getState()
  if (!isOnScreen(after, gameId)) return !!reply?.ok
  const gone = presence === 'gone' && after.link === 'ok' && !!after.matches[gameId] && !after.matches[gameId].over
  if (reply?.ok && !gone) return true
  if (gone) removeMatch(gameId)
  else if (after.matches[gameId]) upsertMatch(gameId, entry)
  clearActiveGame()
  const error = gone ? tStatic('common', 'resume_game_gone') : translateError((reply as { error?: string }).error ?? 'FAILED', 'joinGame')
  setState({ ...emptyScreen(getState()), phase: 'lobby', error })
  return false
}

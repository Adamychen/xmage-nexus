import * as cmds from '../net/commands'
import type { GameEndInfo, GameView } from '../net/types'
import { raiseAttention } from '../game/attentionAlerts'
import { soundManager } from '../audio/soundManager'
import { t as tStatic } from '../i18n'
import { automaticReply, sendAutomaticReply } from './automaticReply'
import { getState, setState } from './state'
import type { AppState, MatchEntry } from './state'
import { gameEventOrder, gameViewFrom, matchIsOver, noteGameEvent } from './gameUtils'
import { pushGameSettings, recordMatch } from './events/game'
import { buildSideboardScreen, submitSideboard } from './events/sideboard'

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
  ended: null,
  log: [],
  inLobby: false,
}

const NOT_WAITING = { waiting: null, waitingMethod: null, waitingTurn: null } as const

export function upsertMatch(gameId: string, patch: Partial<MatchEntry>): void {
  const { matches } = getState()
  setState({ matches: { ...matches, [gameId]: { ...NEW_ENTRY, ...matches[gameId], ...patch, gameId } } })
}

export function removeMatch(gameId: string): void {
  const { [gameId]: gone, ...rest } = getState().matches
  if (gone) setState({ matches: rest })
}

export function isOnScreen(s: AppState, gameId: string): boolean {
  return (s.phase === 'game' && s.gameId === gameId) || s.resumingGameId === gameId
}

function entryOfTable(s: AppState, tableId: string | null): MatchEntry | undefined {
  return tableId ? Object.values(s.matches).find((m) => m.tableId === tableId) : undefined
}

export function opensInBackground(s: AppState, gameId: string, tableId: string | null): boolean {
  if (isOnScreen(s, gameId)) return false
  if (s.resumingGameId) return true
  const known = s.matches[gameId] ?? entryOfTable(s, tableId)
  if (known) return !isOnScreen(s, known.gameId)
  const current = s.phase === 'game' && s.gameId ? s.matches[s.gameId] : undefined
  return !!current?.tableId && !!tableId && current.tableId !== tableId
}

export function markWaiting(gameId: string, waiting: 'prompt' | 'sideboard', method: string, turn: number | null): void {
  const wasWaiting = getState().matches[gameId]?.waiting
  upsertMatch(gameId, { waiting, waitingMethod: method, waitingTurn: turn })
  if (wasWaiting) return
  soundManager.play('prompt_open', 'ui')
  if (typeof document === 'undefined' || !document.hidden) return
  const title = tStatic('game', 'notify_response')
  raiseAttention({
    label: title,
    title,
    body: tStatic('game', 'notify_response_body'),
    tag: `mage-${gameId}`,
    notify: getState().settings.browserNotifications,
  })
}

function startGame(data: unknown): boolean {
  const d = data as { gameId?: string; currentTableId?: string; parentTableId?: string; tableName?: string } | null
  const gameId = d?.gameId
  if (!gameId) return false
  const s = getState()
  const tableId = d.currentTableId ?? null
  const background = opensInBackground(s, gameId, tableId)
  const sameTable = entryOfTable(s, tableId)
  if (sameTable && sameTable.gameId !== gameId) removeMatch(sameTable.gameId)
  if (!background && s.phase === 'game' && s.gameId && s.gameId !== gameId) removeMatch(s.gameId)
  const table = s.lobby?.tables.find((t) => t.tableId === tableId)
  upsertMatch(gameId, {
    tableId: tableId ?? s.matches[gameId]?.tableId ?? null,
    parentTableId: d.parentTableId ?? null,
    tableName: table?.tableName ?? d.tableName ?? s.matches[gameId]?.tableName ?? sameTable?.tableName ?? null,
  })
  if (background) void cmds.joinGame(gameId)
  return background
}

function sideboardOffScreen(entry: MatchEntry, data: unknown): void {
  if (!getState().settings.autoSubmitSideboard) {
    upsertMatch(entry.gameId, { sideboard: { data, receivedAt: Date.now() } })
    markWaiting(entry.gameId, 'sideboard', 'SIDEBOARD', null)
    return
  }
  void buildSideboardScreen(data).then((screen) => {
    if (screen) submitSideboard(screen)
  })
}

function updateView(entry: MatchEntry, method: string, view: GameView, messageId?: number): void {
  if (gameEventOrder(entry.gameId, messageId) === 'older') return
  noteGameEvent(entry.gameId, messageId, method === 'GAME_INIT')
  const patch: Partial<MatchEntry> = { view }
  const me = view.players?.find((p) => p.controlled)
  const answered = entry.waiting === 'prompt' && (
    method === 'GAME_INIT'
    || (entry.waitingTurn != null && view.turn > entry.waitingTurn)
    || (entry.waitingMethod === 'GAME_SELECT' && !me?.hasPriority)
  )
  upsertMatch(entry.gameId, answered ? { ...patch, ...NOT_WAITING } : patch)
}

function gameEvent(entry: MatchEntry, method: string, data: unknown, messageId?: number): void {
  const { gameId } = entry
  const view = gameViewFrom(data)
  if (view) updateView(entry, method, view, messageId)
  if (method === 'GAME_INIT') pushGameSettings(gameId)
  if (method === 'GAME_OVER') {
    recordMatch((data as { winnerName?: string } | null)?.winnerName, gameId, entry.view)
    upsertMatch(gameId, NOT_WAITING)
  }
  if (method === 'END_GAME_INFO') {
    const end = (data ?? {}) as GameEndInfo
    upsertMatch(gameId, { ...NOT_WAITING, request: null, ended: matchIsOver(end) ? end : null })
  }
  if (method === 'USER_REQUEST_DIALOG') {
    upsertMatch(gameId, { request: data })
    markWaiting(gameId, 'prompt', method, entry.view?.turn ?? null)
  }
  if (PROMPT_METHOD.test(method)) {
    const current = view ?? entry.view
    const reply = automaticReply(method, gameId, data, current, getState().settings)
    if (reply) {
      upsertMatch(gameId, NOT_WAITING)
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
  if (!entry || isOnScreen(s, entry.gameId)) return false
  gameEvent(entry, method, data, messageId)
  return true
}

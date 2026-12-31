import { Gateway } from './Gateway'
import type { DeckJson } from './types'
import { applyArtPreferences } from '../cards/artPreferences'
import type { DraftReport } from '../system/report'

/** Tipo de juego y tipo de jugador reales del servidor (getGameTypes/getPlayerTypes). */
export interface GameTypeInfo {
  name: string
  minPlayers: number
  maxPlayers: number
  isMiniGame?: boolean
  [k: string]: unknown
}

let gateway: Gateway | null = null

export function setGateway(g: Gateway | null) {
  gateway = g
}

export function getGateway(): Gateway {
  if (!gateway) throw new Error('gateway no inicializado')
  return gateway
}

export async function measurePing(): Promise<number | null> {
  const startedAt = performance.now()
  const res = await gateway?.send('ping')
  return res?.ok ? Math.max(1, Math.round(performance.now() - startedAt)) : null
}

export async function connect(
  host: string,
  port: number,
  username: string,
  password: string,
  flagName?: string,
  avatarId?: number,
  resume?: { streamId: string; seq: number } | null,
) {
  return getGateway().send('connect', { host, port, username, password, flagName, avatarId, ...(resume ? { resume } : null) })
}

export async function getGameTypes(): Promise<GameTypeInfo[]> {
  const res = await getGateway().send<GameTypeInfo[]>('getGameTypes')
  return res.ok ? (res.data ?? []) : []
}

export async function getPlayerTypes(): Promise<string[]> {
  const res = await getGateway().send<string[]>('getPlayerTypes')
  return res.ok ? (res.data ?? []) : []
}

export async function getDeckTypes(): Promise<string[]> {
  const res = await getGateway().send<string[]>('getDeckTypes')
  return res.ok ? (res.data ?? []) : []
}

/** The seats a tournament type takes, from the server's catalogue (`TournamentTypeView`). */
export interface TournamentSeatLimits {
  minPlayers: number
  maxPlayers: number
}

/** The tournament types the server lists, by name, from the same catalogue request as the limits. */
export function tournamentTypeNamesOf(items: unknown[]): string[] {
  return items
    .map((item) => (typeof item === 'string' ? item : (item as { name?: string })?.name ?? ''))
    .filter((s): s is string => typeof s === 'string' && s.length > 0)
}

/** Seat limits per type name; an entry is kept only when both limits are positive integers, min <= max. */
export function tournamentTypeLimitsOf(items: unknown[]): Record<string, TournamentSeatLimits> {
  const limits: Record<string, TournamentSeatLimits> = {}
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    const { name, minPlayers, maxPlayers } = item as { name?: unknown; minPlayers?: unknown; maxPlayers?: unknown }
    if (typeof name !== 'string' || name.length === 0) continue
    if (!isPositiveInteger(minPlayers) || !isPositiveInteger(maxPlayers) || minPlayers > maxPlayers) continue
    limits[name] = { minPlayers, maxPlayers }
  }
  return limits
}

export interface TournamentCatalogue {
  names: string[]
  limits: Record<string, TournamentSeatLimits>
}

/** The server's tournament type catalogue in one request: the names and the seat limits of each type. */
export async function getTournamentCatalogue(): Promise<TournamentCatalogue> {
  const res = await getGateway().send<unknown[]>('getTournamentTypes')
  if (!res.ok || !Array.isArray(res.data)) return { names: [], limits: {} }
  return { names: tournamentTypeNamesOf(res.data), limits: tournamentTypeLimitsOf(res.data) }
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0
}

export async function getDraftCubes(): Promise<string[]> {
  const res = await getGateway().send<string[]>('getDraftCubes')
  return res.ok ? (res.data ?? []) : []
}

export interface BoosterSetInfo {
  code: string
  name: string
  releaseDate: number
}

export async function getExpansionsWithBoosters(): Promise<BoosterSetInfo[]> {
  const res = await getGateway().send<BoosterSetInfo[]>('getExpansionsWithBoosters')
  return res.ok ? (res.data ?? []) : []
}

export async function getRoomChatId(): Promise<string | undefined> {
  const res = await getGateway().send<string>('getRoomChatId')
  return res.ok ? res.data : undefined
}

export async function getGameChatId(gameId: string): Promise<string | undefined> {
  const res = await getGateway().send<string>('getGameChatId', { gameId })
  return res.ok ? res.data : undefined
}

/** Whether the server still has a game. `joinGame` answers ok for one that is over and sends
 *  nothing, so the chat of the game, which goes away with it, is the only way to know. */
export async function gamePresence(gameId: string): Promise<'here' | 'gone' | 'unknown'> {
  const res = await getGateway().send<string>('getGameChatId', { gameId })
  if (!res.ok) return 'unknown'
  return res.data ? 'here' : 'gone'
}

export async function getTableChatId(tableId: string): Promise<string | undefined> {
  const res = await getGateway().send<string>('getTableChatId', { tableId })
  return res.ok ? res.data : undefined
}

export async function getTournamentChatId(tournamentId: string): Promise<string | undefined> {
  const res = await getGateway().send<string>('getTournamentChatId', { tournamentId })
  return res.ok ? res.data : undefined
}

export async function joinChat(chatId: string) {
  return getGateway().send('joinChat', { chatId })
}

export async function leaveChat(chatId: string) {
  return getGateway().send('leaveChat', { chatId })
}

export async function sendChatMessage(chatId: string, text: string) {
  return getGateway().send('sendChatMessage', { chatId, text })
}

export interface CreateTableArgs {
  name: string
  gameType: string
  deckType: string
  winsNeeded: number
  playerTypes: string[]
  password?: string
  skillLevel?: 'BEGINNER' | 'CASUAL' | 'SERIOUS' | string
  rated?: boolean
  spectatorsAllowed?: boolean
  rollbackTurnsAllowed?: boolean
  timeLimit?: string
  bufferTime?: string
  freeMulligans?: number
  attackOption?: string
  range?: string
  minimumRating?: number
  quitRatio?: number
  edhPowerLevel?: number
  skipInitShuffling?: boolean
  skipStartingPlayerChoice?: boolean
  limited?: boolean
  mulliganType?: string
  customStartLifeEnabled?: boolean
  customStartLife?: number
  customStartHandSizeEnabled?: boolean
  customStartHandSize?: number
  planeChase?: boolean
  bannedUsers?: string[]
  /** skill 1-10 por plaza (desktop NewPlayerPanel.spnLevel, default 2) */
  seatSkills?: number[]
  /** mazos de los asientos "SIM" (oponentes simulados que une el proxy) */
  simDecks?: DeckJson[]
}

export async function createTable(args: CreateTableArgs) {
  return getGateway().send('createTable', { ...args })
}

export interface JoinTableArgs {
  roomId?: string
  tableId: string
  playerName: string
  playerType: string
  skill?: number
  deck?: DeckJson
  password?: string
  deckType?: string
  gameType?: string
}

export async function joinTable(args: JoinTableArgs) {
  const deck = args.playerType && args.playerType !== 'HUMAN' ? args.deck : applyArtPreferences(args.deck)
  return getGateway().send('joinTable', { ...args, deck })
}

export async function startMatch(tableId: string) {
  return getGateway().send('startMatch', { tableId })
}

export async function startTournament(tableId: string) {
  return getGateway().send('startTournament', { tableId })
}

export async function joinTournament(tournamentId: string) {
  return getGateway().send('joinTournament', { tournamentId })
}

export async function joinDraft(draftId: string) {
  return getGateway().send('joinDraft', { draftId })
}

/** Reordena dos asientos (solo dueño, mesa READY_TO_START) — paridad con Move Up/Down del desktop. */
export async function swapSeats(tableId: string, seatNum1: number, seatNum2: number) {
  return getGateway().send('swapSeats', { tableId, seatNum1, seatNum2 })
}

export async function watchTable(tableId: string) {
  return getGateway().send('watchTable', { tableId })
}

export async function watchGame(gameId: string) {
  return getGateway().send('watchGame', { gameId })
}

export async function joinGame(gameId: string) {
  return getGateway().send('joinGame', { gameId })
}

export async function stopWatching(gameId: string) {
  return getGateway().send('stopWatching', { gameId })
}

export async function leaveTable(tableId: string) {
  return getGateway().send('leaveTable', { tableId })
}

export async function removeTable(tableId: string) {
  return getGateway().send('removeTable', { tableId })
}

export async function submitDeck(tableId: string, deck: DeckJson) {
  return getGateway().send('submitDeck', { tableId, deck: applyArtPreferences(deck) })
}

export async function updateDeck(tableId: string, deck: DeckJson) {
  return getGateway().send('updateDeck', { tableId, deck })
}

/**
 * Pre-validación de un mazo contra la BD de cartas del proxy (misma release que
 * el servidor objetivo, semántica idéntica al servidor oficial: findCard estricto
 * por set+número). Advisory: si ready=false no bloquea el flujo.
 */
export async function validateDeck(deck: DeckJson): Promise<import('./types').DeckValidationResult | null> {
  const res = await getGateway().send<import('./types').DeckValidationResult>('validateDeck', { deck })
  return res.ok ? (res.data ?? null) : null
}

/**
 * Elegibilidad de comandante según las clases reales de XMage del proxy (misma
 * release que el servidor objetivo; resuelve casos como Grist, que xmage marca
 * elegible aunque su línea de tipo sea Planeswalker). Advisory: null si no hay
 * conexión o la BD de cartas del proxy no está disponible.
 */
export async function commanderEligibility(names: string[]): Promise<import('./types').CommanderEligibilityResult | null> {
  const res = await getGateway().send<import('./types').CommanderEligibilityResult>('commanderEligibility', { names })
  return res.ok ? (res.data ?? null) : null
}

/**
 * Validación COMPLETA del mazo con el DeckValidator oficial de XMage (misma
 * release que el servidor objetivo): tamaños, bans, comandante/partner,
 * identidad de color. deckType es el nombre de tipo de mesa de config.xml
 * (p.ej. "Variant Magic - Commander"). Advisory: null si no hay conexión o el
 * formato no tiene validador.
 */
export async function validateDeckFormat(deck: DeckJson, deckType?: string | null, gameType?: string | null): Promise<import('./types').DeckFormatValidationResult | null> {
  const res = await getGateway().send<import('./types').DeckFormatValidationResult>('validateDeckFormat', { deck, deckType, gameType })
  return res.ok ? (res.data ?? null) : null
}

/**
 * Impresión que elegirían los importadores de XMage para cada nombre
 * (`default`: findPreferredCoreExpansionCard; `oldest`: la más antigua no promo;
 * `set`: la de ese set si existe). Advisory: null sin conexión.
 */
export async function resolvePrintings(
  names: string[],
  strategy: 'default' | 'oldest' | 'set' = 'default',
  setCode?: string,
): Promise<import('./types').ResolvePrintingsResult | null> {
  const res = await getGateway().send<import('./types').ResolvePrintingsResult>('resolvePrintings', { names, strategy, setCode })
  return res.ok ? (res.data ?? null) : null
}

/**
 * Impresiones implementadas en la release de XMage del proxy (lista vacía =
 * carta no implementada). `limit` 1 basta para saber si existe. Advisory.
 */
export async function cardPrintings(names: string[], limit = 0): Promise<import('./types').CardPrintingsResult | null> {
  const res = await getGateway().send<import('./types').CardPrintingsResult>('cardPrintings', { names, limit })
  return res.ok ? (res.data ?? null) : null
}

/**
 * Fetch de un mazo en Moxfield/Archidekt vía el proxy (Java, sin CORS) en vez
 * de `fetch()` en el navegador: esas APIs no envían cabeceras CORS que
 * permitan llamarlas desde el origen del cliente web, así que un fetch
 * directo siempre falla con "Failed to fetch". Devuelve el JSON crudo tal
 * cual lo sirve la API de origen (el parseo a DeckV2 sigue en el cliente).
 */
export async function fetchOnlineDeckJson(source: 'moxfield' | 'archidekt', urlOrId: string): Promise<unknown | null> {
  const res = await getGateway().send<unknown>('fetchOnlineDeck', { source, urlOrId })
  return res.ok ? (res.data ?? null) : null
}

export async function fetchEdhrecPageViaProxy(slug: string) {
  return getGateway().send<unknown>('fetchOnlineDeck', { source: 'edhrec', urlOrId: slug })
}

export interface PhaseStops {
  yourTurn: Record<string, boolean>
  opponentTurn: Record<string, boolean>
}

export interface ServerPreferences {
  phases: PhaseStops
  confirmEmptyManaPool: boolean
  /** The appearance this player declares to the table (APR-6); empty declares none. */
  appearance: string
}

/** Always every field: the server replaces the whole UserData (see `pushServerPreferences`). */
export async function updatePreferences(prefs: ServerPreferences) {
  return getGateway().send('updatePreferences', {
    phases: prefs.phases,
    confirmEmptyManaPool: prefs.confirmEmptyManaPool,
    appearance: prefs.appearance,
  })
}

export async function quitMatch(gameId: string) {
  return getGateway().send('quitMatch', { gameId })
}

export async function sendPlayerAction(action: string, gameId: string, data?: unknown) {
  return getGateway().send('sendPlayerAction', { action, gameId, data })
}

export async function sendPlayerBoolean(value: boolean, gameId: string) {
  return getGateway().send('sendPlayerBoolean', { value, gameId })
}

export async function sendPlayerInteger(value: number, gameId: string) {
  return getGateway().send('sendPlayerInteger', { value, gameId })
}

export async function sendPlayerString(value: string, gameId: string) {
  return getGateway().send('sendPlayerString', { value, gameId })
}

export async function sendPlayerUUID(uuid: string | null, gameId: string) {
  return getGateway().send('sendPlayerUUID', { value: uuid, gameId })
}

export type TriggerAutoOrderKind =
  | 'TRIGGER_AUTO_ORDER_ABILITY_FIRST'
  | 'TRIGGER_AUTO_ORDER_ABILITY_LAST'
  | 'TRIGGER_AUTO_ORDER_NAME_FIRST'
  | 'TRIGGER_AUTO_ORDER_NAME_LAST'
  | 'TRIGGER_AUTO_ORDER_RESET_ALL'

export async function sendTriggerAutoOrder(kind: TriggerAutoOrderKind, gameId: string, data?: string | null) {
  return sendPlayerAction(kind, gameId, data ?? null)
}

export type HandPermissionAction =
  | 'REQUEST_PERMISSION_TO_SEE_HAND_CARDS'
  | 'PERMISSION_REQUESTS_ALLOWED_ON'
  | 'PERMISSION_REQUESTS_ALLOWED_OFF'
  | 'REVOKE_PERMISSIONS_TO_SEE_HAND_CARDS'
  | 'ADD_PERMISSION_TO_SEE_HAND_CARDS'

export async function requestHandPermission(gameId: string, playerId: string) {
  return sendPlayerAction('REQUEST_PERMISSION_TO_SEE_HAND_CARDS', gameId, playerId)
}

export async function setHandRequestsAllowed(gameId: string, allowed: boolean) {
  return sendPlayerAction(allowed ? 'PERMISSION_REQUESTS_ALLOWED_ON' : 'PERMISSION_REQUESTS_ALLOWED_OFF', gameId, null)
}

export async function revokeHandPermissions(gameId: string) {
  return sendPlayerAction('REVOKE_PERMISSIONS_TO_SEE_HAND_CARDS', gameId, null)
}

export async function viewSideboard(gameId: string, playerId: string) {
  return sendPlayerAction('VIEW_SIDEBOARD', gameId, playerId)
}

export async function viewLimitedDeck(gameId: string, playerId: string) {
  return sendPlayerAction('VIEW_LIMITED_DECK', gameId, playerId)
}

export type { ManaPaymentAction } from '../game/manaPayment'

export async function sendManaPaymentMode(kind: import('../game/manaPayment').ManaPaymentAction, gameId: string) {
  return sendPlayerAction(kind, gameId, null)
}

export async function sendPlayerManaType(gameId: string, playerId: string, manaType: string) {
  return getGateway().send('sendPlayerManaType', { gameId, playerId, manaType })
}

export async function disconnect() {
  return getGateway().send('disconnect')
}

export async function getFinishedMatches(roomId?: string): Promise<import('./types').MatchView[]> {
  const res = await getGateway().send<import('./types').MatchView[]>('getFinishedMatches', { roomId })
  return res.ok && Array.isArray(res.data) ? res.data : []
}

export async function replayGame(gameId: string) {
  return getGateway().send('replayGame', { gameId })
}

export async function sendCardPick(draftId: string, cardId: string, hiddenCards?: string[]) {
  return getGateway().send('sendCardPick', { draftId, cardId, hiddenCards })
}

export async function sendCardMark(draftId: string, cardId: string) {
  return getGateway().send('sendCardMark', { draftId, cardId })
}

export async function setBoosterLoaded(draftId: string) {
  return getGateway().send('setBoosterLoaded', { draftId })
}

export async function quitDraft(draftId: string) {
  return getGateway().send('quitDraft', { draftId })
}

export async function quitTournament(tournamentId: string) {
  return getGateway().send('quitTournament', { tournamentId })
}

export async function createTournamentTable(args: Record<string, unknown>) {
  return getGateway().send('createTournamentTable', args)
}

export async function joinTournamentTable(args: { roomId?: string; tableId: string; playerName?: string; playerType?: string; skill?: number; deck?: DeckJson; password?: string; deckType?: string; gameType?: string }) {
  const deck = args.playerType && args.playerType !== 'HUMAN' ? args.deck : applyArtPreferences(args.deck)
  return getGateway().send('joinTournamentTable', { ...args, deck })
}

export async function watchTournamentTable(tableId: string, roomId?: string) {
  return getGateway().send('watchTournamentTable', { tableId, roomId })
}

export async function getTournament(tournamentId: string) {
  const res = await getGateway().send('getTournament', { tournamentId })
  return res.ok ? res.data : null
}

/** The proxy's answer to a report: whether it was stored, and the reference if it was. */
export interface ReportAck {
  stored?: boolean
  id?: string
  reason?: string
}

/**
 * A player-submitted report. It rides the same WebSocket as the game because that is the one
 * channel both front ends have (the desktop CSP allows ws:, not an extra https host), and the
 * payload is already shrunk to what the proxy accepts.
 */
export async function sendReport(draft: DraftReport): Promise<{ ok: boolean; ack: ReportAck; error?: string }> {
  const res = await getGateway().send<ReportAck>('report_issue', { ...draft.wire })
  return { ok: res.ok, ack: res.data ?? {}, error: res.error }
}

import type { PhaseStops } from '../net/commands'
import { normalizePrioritySound, type PrioritySoundMode } from '../audio/prioritySound'
import type { DeckJson } from '../net/types'
import type { ConstructState, DraftState } from './slices/limited'
import { mergePhaseStops } from '../game/phaseStops'
import { normalizeDeckStacksScale } from '../decks/stacksScale'
import { DEFAULT_GAMEPLAY_PRESET } from '../settings/gameplayPresets'

export interface ConnectionInfo {
  /** Host del proxy WebSocket (ws://wsHost:proxyPort). */
  wsHost: string
  /** Puerto WS del proxy (8787=real, 8789=fake E2E). */
  proxyPort: number
  /** Host del servidor XMage destino (distinto del proxy permite jugar contra
   *  servers remotos con el proxy local). */
  serverHost: string
  port: number
  username: string
  /** Login input only: never written to storage (LBY-17). loadConn returns it empty. */
  password: string
  flagName?: string
  avatarId?: number
}

export interface ActiveGamePersistence {
  gameId: string
  tableId?: string | null
  role?: 'player' | 'watcher'
  savedAt: number
}

const STORAGE_KEY = 'mage-web-conn'
const ACTIVE_GAME_KEY = 'mage-web-active-game'
const ACTIVE_GAME_MAX_AGE_MS = 3 * 60 * 60 * 1000 // 3 horas

class MemoryStorage implements Storage {
  private data: Record<string, string> = {}
  get length() {
    return Object.keys(this.data).length
  }
  clear() {
    this.data = {}
  }
  getItem(key: string): string | null {
    return this.data[key] ?? null
  }
  key(index: number): string | null {
    return Object.keys(this.data)[index] ?? null
  }
  removeItem(key: string) {
    delete this.data[key]
  }
  setItem(key: string, value: string) {
    this.data[key] = value
  }
}

const memoryStorage = new MemoryStorage()

function getStorage(): Storage {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.getItem('__mage_probe__')
      return window.localStorage
    }
  } catch {}
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.getItem('__mage_probe__')
      return localStorage
    }
  } catch {}
  return memoryStorage
}

function writeJson(key: string, value: unknown) {
  try {
    getStorage().setItem(key, JSON.stringify(value))
  } catch {}
}

/** The connection record as stored on the device: everything except the password (LBY-17). */
function toSavedRecord(conn: ConnectionInfo): Partial<ConnectionInfo> {
  const saved: Partial<ConnectionInfo> = { ...conn }
  delete saved.password
  return saved
}

function readJson<T>(key: string): T | undefined {
  try {
    const raw = getStorage().getItem(key)
    if (raw == null) return undefined
    return JSON.parse(raw) as T
  } catch {
    return undefined
  }
}

const QUICK_TUNNEL_SUFFIX = '.trycloudflare.com'

function hostOf(url: string): string {
  return url.replace(/^wss?:\/\//i, '').replace(/[/:].*$/, '').toLowerCase()
}

function isQuickTunnel(url: string): boolean {
  return hostOf(url).endsWith(QUICK_TUNNEL_SUFFIX)
}

/** Quick tunnels get a new hostname on every restart of cloudflared, so a saved
 *  wsHost can point at a dead tunnel while the build carries the live one. Only
 *  that case is corrected: a saved tunnel that differs from a tunnel build default. */
function followBuildTunnel(conn: ConnectionInfo): ConnectionInfo {
  const build = (import.meta.env.VITE_DEFAULT_PROXY_HOST as string | undefined) ?? ''
  if (!isQuickTunnel(build) || !isQuickTunnel(conn.wsHost)) return conn
  if (hostOf(conn.wsHost) === hostOf(build)) return conn
  const next = { ...conn, wsHost: build }
  writeJson(STORAGE_KEY, toSavedRecord(next))
  return next
}

function readConn(): ConnectionInfo | null {
  const parsed = readJson<Partial<ConnectionInfo> & { host?: string }>(STORAGE_KEY)
  if (parsed !== undefined) {
    if (parsed && !parsed.wsHost) {
      return {
        wsHost: parsed.host ?? 'localhost',
        proxyPort: (parsed as { proxyPort?: number }).proxyPort ?? 8787,
        serverHost: parsed.host ?? parsed.serverHost ?? 'localhost',
        port: parsed.port ?? 17171,
        username: parsed.username ?? '',
        password: '',
      }
    }
    return { proxyPort: 8787, ...parsed, password: '' } as ConnectionInfo
  }
  return null
}

export function loadConn(): ConnectionInfo | null {
  const stored = readJson<Record<string, unknown>>(STORAGE_KEY)
  // a record written before LBY-17 still holds the password: drop it from the device
  if (stored && typeof stored === 'object' && 'password' in stored) {
    writeJson(STORAGE_KEY, toSavedRecord(stored as unknown as ConnectionInfo))
  }
  const conn = readConn()
  return conn ? followBuildTunnel(conn) : null
}

export function saveConn(conn: ConnectionInfo | null) {
  if (conn) writeJson(STORAGE_KEY, toSavedRecord(conn))
  else try { getStorage().removeItem(STORAGE_KEY) } catch {}
}

export function loadActiveGame(): ActiveGamePersistence | null {
  const parsed = readJson<ActiveGamePersistence>(ACTIVE_GAME_KEY)
  if (parsed && parsed.gameId && typeof parsed.savedAt === 'number') {
    if (Date.now() - parsed.savedAt < ACTIVE_GAME_MAX_AGE_MS) {
      return parsed
    }
    clearActiveGame()
  }
  return null
}

export function saveActiveGame(gameId: string | null, tableId?: string | null, role: 'player' | 'watcher' = 'player') {
  if (gameId) {
    const data: ActiveGamePersistence = {
      gameId,
      tableId: tableId ?? null,
      role,
      savedAt: Date.now(),
    }
    writeJson(ACTIVE_GAME_KEY, data)
  } else {
    clearActiveGame()
  }
}

/** Whether a login is the account of the saved connection (its active game
 *  and draft belong to it and must survive the login). */
export function isSameAccount(saved: ConnectionInfo | null, serverHost: string, port: number, username: string): boolean {
  if (!saved) return false
  return saved.serverHost.toLowerCase() === serverHost.toLowerCase()
    && saved.port === port
    && saved.username.toLowerCase() === username.toLowerCase()
}

export function clearActiveGame() {
  try {
    const storage = getStorage()
    storage.removeItem(ACTIVE_GAME_KEY)
  } catch {}
}

/** Position in the proxy's frame stream, kept across a page reload so the
 *  re-login replays the frames of the gap (log, chat, plays) instead of only
 *  the latest state. Per tab (sessionStorage): another tab is another stream. */
export interface ResumeTokenPersistence {
  streamId: string
  seq: number
  wsHost: string
  proxyPort: number
  serverHost: string
  port: number
  username: string
  savedAt: number
}

const RESUME_TOKEN_KEY = 'mage-web-resume'
// past the proxy's grace period the session (and its stream) is gone anyway
const RESUME_TOKEN_MAX_AGE_MS = 10 * 60 * 1000

function getSessionStorage(): Storage {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.getItem('__mage_probe__')
      return window.sessionStorage
    }
  } catch {}
  return memoryStorage
}

export function saveResumeToken(token: { streamId: string; seq: number }, conn: ConnectionInfo) {
  const stored: ResumeTokenPersistence = {
    streamId: token.streamId,
    seq: token.seq,
    wsHost: conn.wsHost,
    proxyPort: conn.proxyPort,
    serverHost: conn.serverHost,
    port: conn.port,
    username: conn.username,
    savedAt: Date.now(),
  }
  try {
    getSessionStorage().setItem(RESUME_TOKEN_KEY, JSON.stringify(stored))
  } catch {}
}

/** The saved token, only for the same proxy and account and while it can still be live. */
export function loadResumeToken(conn: ConnectionInfo): { streamId: string; seq: number } | null {
  let parsed: Partial<ResumeTokenPersistence> | null = null
  try {
    const raw = getSessionStorage().getItem(RESUME_TOKEN_KEY)
    parsed = raw ? (JSON.parse(raw) as Partial<ResumeTokenPersistence>) : null
  } catch {}
  if (!parsed || typeof parsed.streamId !== 'string' || typeof parsed.seq !== 'number') return null
  if (typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > RESUME_TOKEN_MAX_AGE_MS) return null
  const sameProxy = parsed.wsHost === conn.wsHost && parsed.proxyPort === conn.proxyPort
  const sameAccount = isSameAccount(conn, parsed.serverHost ?? '', parsed.port ?? -1, parsed.username ?? '')
  if (!sameProxy || !sameAccount) return null
  return { streamId: parsed.streamId, seq: parsed.seq }
}

export function clearResumeToken() {
  try {
    getSessionStorage().removeItem(RESUME_TOKEN_KEY)
  } catch {}
}

export interface ActiveDraftPersistence {
  /** Última instantánea del draft (el server no reenvía el estado al re-unirse). */
  draft: DraftState
  tournamentId?: string | null
  savedAt: number
}

const ACTIVE_DRAFT_KEY = 'mage-web-active-draft'
const ACTIVE_DRAFT_MAX_AGE_MS = 3 * 60 * 60 * 1000 // 3 horas

/** Draft en curso (instantánea + id) para recuperarlo tras recargar la página:
 *  el estado vive solo en memoria y el asiento autopickea por timeout. El server
 *  no responde `DRAFT_INIT` a un `joinDraft` en draft ya empezado, así que la
 *  instantánea es lo único que permite pintar el draft hasta el siguiente pick. */
export function loadActiveDraft(): ActiveDraftPersistence | null {
  const parsed = readJson<ActiveDraftPersistence>(ACTIVE_DRAFT_KEY)
  const draft = parsed?.draft
  if (
    parsed &&
    draft &&
    typeof draft.draftId === 'string' &&
    draft.draftId !== 'draft' &&
    draft.message &&
    typeof parsed.savedAt === 'number'
  ) {
    if (Date.now() - parsed.savedAt < ACTIVE_DRAFT_MAX_AGE_MS) {
      return withElapsedPickTime(parsed)
    }
    clearActiveDraft()
  }
  return null
}

/** The pick that was running keeps running on the server, so the time that
 *  passed since the snapshot was saved comes off its timeout (the snapshot is
 *  only written when a pick view arrives, so `savedAt` is the pick's start). */
function withElapsedPickTime(parsed: ActiveDraftPersistence): ActiveDraftPersistence {
  const pick = parsed.draft.message.draftPickView
  if (!pick?.picking) return parsed
  const elapsedSecs = (Date.now() - parsed.savedAt) / 1000
  const timeout = Math.max(0, Math.round(pick.timeout - elapsedSecs))
  return {
    ...parsed,
    draft: { ...parsed.draft, message: { ...parsed.draft.message, draftPickView: { ...pick, timeout } } },
  }
}

export function saveActiveDraft(draft: DraftState | null, tournamentId?: string | null) {
  if (draft && draft.draftId && draft.draftId !== 'draft' && draft.message) {
    const data: ActiveDraftPersistence = {
      draft,
      tournamentId: tournamentId ?? null,
      savedAt: Date.now(),
    }
    writeJson(ACTIVE_DRAFT_KEY, data)
  } else {
    clearActiveDraft()
  }
}

export function clearActiveDraft() {
  try {
    getStorage().removeItem(ACTIVE_DRAFT_KEY)
  } catch {}
}

const ACTIVE_CONSTRUCT_KEY = 'mage-web-active-construct'
const ACTIVE_CONSTRUCT_MAX_AGE_MS = 60 * 60 * 1000
const CONSTRUCT_SELECTION_KEY = 'mage-web-construct-selection'

interface ActiveConstructPersistence {
  construct: ConstructState
  savedAt: number
}

/** Construcción de mazo pendiente (pool del draft + mesa) para recuperarla tras
 *  recargar: el server no reenvía CONSTRUCT, así que sin esto la pantalla se
 *  pierde. El tiempo restante se descuenta desde que se guardó. */
export function loadActiveConstruct(): ConstructState | null {
  const parsed = readJson<ActiveConstructPersistence>(ACTIVE_CONSTRUCT_KEY)
  const construct = parsed?.construct
  if (!parsed || !construct || typeof construct.tableId !== 'string' || !construct.tableId || !construct.pool) {
    clearActiveConstruct()
    return null
  }
  const elapsedMs = Date.now() - parsed.savedAt
  const timeLeft = Math.round(construct.timeLeft - elapsedMs / 1000)
  if (elapsedMs > ACTIVE_CONSTRUCT_MAX_AGE_MS || timeLeft <= 0) {
    clearActiveConstruct()
    return null
  }
  return { ...construct, timeLeft }
}

export function saveActiveConstruct(construct: ConstructState | null) {
  if (construct && construct.tableId) {
    const data: ActiveConstructPersistence = { construct, savedAt: Date.now() }
    writeJson(ACTIVE_CONSTRUCT_KEY, data)
  } else {
    clearActiveConstruct()
  }
}

export function clearConstructSelection() {
  try {
    getStorage().removeItem(CONSTRUCT_SELECTION_KEY)
  } catch {}
}

export function clearActiveConstruct() {
  try {
    const storage = getStorage()
    storage.removeItem(ACTIVE_CONSTRUCT_KEY)
    storage.removeItem(CONSTRUCT_SELECTION_KEY)
  } catch {}
}

export interface ConstructSelectionCard {
  cardName: string
  setCode: string
  cardNumber: string
  amount: number
}

export interface ConstructSelection {
  main: ConstructSelectionCard[]
  pool: ConstructSelectionCard[]
}

interface ConstructSelectionPersistence extends ConstructSelection {
  tableId: string
}

function validSelectionCards(list: unknown): ConstructSelectionCard[] {
  if (!Array.isArray(list)) return []
  return list.filter((entry): entry is ConstructSelectionCard => {
    const card = entry as Partial<ConstructSelectionCard>
    return typeof card?.cardName === 'string'
      && typeof card?.setCode === 'string'
      && typeof card?.cardNumber === 'string'
      && typeof card?.amount === 'number'
      && card.amount > 0
  }).map((card) => ({ cardName: card.cardName, setCode: card.setCode, cardNumber: card.cardNumber, amount: card.amount }))
}

/** Armado en curso del mazo (main y pool) del construct `tableId`. Solo el
 *  armado: el pool lo sigue dando el server en el snapshot del CONSTRUCT. */
export function saveConstructSelection(tableId: string, selection: ConstructSelection) {
  if (!tableId) return
  const data: ConstructSelectionPersistence = { tableId, main: selection.main, pool: selection.pool }
  writeJson(CONSTRUCT_SELECTION_KEY, data)
}

/** The saved selection, only when it was made for the same construct table. */
export function loadConstructSelection(tableId: string): ConstructSelection | null {
  const parsed = readJson<Partial<ConstructSelectionPersistence>>(CONSTRUCT_SELECTION_KEY)
  if (!parsed || !tableId || parsed.tableId !== tableId) return null
  return { main: validSelectionCards(parsed.main), pool: validSelectionCards(parsed.pool) }
}

const ACTIVE_DECK_KEY = 'mage-web-active-deck'

export function saveActiveDeck(deck: DeckJson | null) {
  if (deck) writeJson(ACTIVE_DECK_KEY, deck)
  else clearActiveDeck()
}

export function loadActiveDeck(): DeckJson | null {
  return readJson<DeckJson>(ACTIVE_DECK_KEY) ?? null
}

const SEATED_DECKS_KEY = 'mage-web-seated-decks'
const SEATED_DECKS_KEPT = 12

export function saveSeatedDecks(decks: Record<string, DeckJson>) {
  writeJson(SEATED_DECKS_KEY, decks)
}

export function loadSeatedDecks(): Record<string, DeckJson> {
  const stored = readJson<Record<string, DeckJson>>(SEATED_DECKS_KEY)
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
}

export function withSeatedDeck(decks: Record<string, DeckJson>, tableId: string, deck: DeckJson): Record<string, DeckJson> {
  const others = Object.entries(decks).filter(([id]) => id !== tableId)
  return Object.fromEntries([...others, [tableId, deck] as const].slice(-SEATED_DECKS_KEPT))
}

export interface PlayedGame {
  deckName: string | null
  format: string | null
}

const PLAYED_GAMES_KEY = 'mage-web-played-games'
const PLAYED_GAMES_KEPT = 12

export function savePlayedGames(games: Record<string, PlayedGame>) {
  writeJson(PLAYED_GAMES_KEY, games)
}

export function loadPlayedGames(): Record<string, PlayedGame> {
  const stored = readJson<Record<string, PlayedGame>>(PLAYED_GAMES_KEY)
  return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
}

export function withPlayedGame(games: Record<string, PlayedGame>, gameId: string, game: PlayedGame): Record<string, PlayedGame> {
  const others = Object.entries(games).filter(([id]) => id !== gameId)
  return Object.fromEntries([...others, [gameId, game] as const].slice(-PLAYED_GAMES_KEPT))
}

export function clearActiveDeck() {
  try {
    getStorage().removeItem(ACTIVE_DECK_KEY)
  } catch {}
}

export interface FxSettings {
  effects: boolean
  animationSpeed: number
}

export const FX_SETTINGS_KEY = 'mage-web-settings'
const FX_SPEEDS = [0.5, 1, 1.5]
export const DEFAULT_FX_SETTINGS: FxSettings = { effects: true, animationSpeed: 1 }

export function loadFxSettings(): FxSettings {
  const parsed = readJson<Partial<FxSettings>>(FX_SETTINGS_KEY)
  if (parsed) {
    return {
      effects: parsed.effects !== false,
      animationSpeed: FX_SPEEDS.includes(parsed.animationSpeed as number)
        ? parsed.animationSpeed as number
        : DEFAULT_FX_SETTINGS.animationSpeed,
    }
  }
  return { ...DEFAULT_FX_SETTINGS }
}

export function saveFxSettings(fx: FxSettings) {
  writeJson(FX_SETTINGS_KEY, fx)
}

export interface AutoAnswerStored {
  pattern: string
  answer: boolean
  /** clave exacta del servidor (REQUEST_AUTO_ANSWER_TEXT_*), si se conoce */
  key?: string
}

export const AUTO_ANSWERS_KEY = 'mage-web-auto-answers'

export function loadAutoAnswers(): AutoAnswerStored[] {
  const parsed = readJson<unknown>(AUTO_ANSWERS_KEY)
  if (Array.isArray(parsed)) {
    return parsed
      .filter((entry): entry is AutoAnswerStored => {
        const record = entry as Partial<AutoAnswerStored>
        return typeof record?.pattern === 'string' && typeof record?.answer === 'boolean'
      })
      .map((entry) => ({
        pattern: entry.pattern,
        answer: entry.answer,
        ...(typeof entry.key === 'string' && entry.key ? { key: entry.key } : null),
      }))
  }
  return []
}

export function saveAutoAnswers(rules: AutoAnswerStored[]) {
  writeJson(AUTO_ANSWERS_KEY, rules)
}

export interface ChoiceMemoryStored {
  pattern: string
  value: string
}

export const CHOICE_MEMORY_KEY = 'mage-web-choice-memory'

export function loadChoiceMemory(): ChoiceMemoryStored[] {
  const parsed = readJson<unknown>(CHOICE_MEMORY_KEY)
  if (Array.isArray(parsed)) {
    return parsed
      .filter((entry): entry is ChoiceMemoryStored => {
        const record = entry as Partial<ChoiceMemoryStored>
        return typeof record?.pattern === 'string' && typeof record?.value === 'string'
      })
      .map((entry) => ({ pattern: entry.pattern, value: entry.value }))
  }
  return []
}

export function saveChoiceMemory(rules: ChoiceMemoryStored[]) {
  writeJson(CHOICE_MEMORY_KEY, rules)
}

export interface ManaPaymentStored {
  auto: boolean
  restricted: boolean
  useFirstAbility: boolean
  confirmEmptyPool: boolean
  smart: boolean
}

export const MANA_PAYMENT_KEY = 'mage-web-mana-payment'
export const DEFAULT_MANA_PAYMENT: ManaPaymentStored = {
  auto: true,
  restricted: true,
  useFirstAbility: false,
  confirmEmptyPool: true,
  smart: false,
}

export function loadManaPayment(): ManaPaymentStored {
  const parsed = readJson<Partial<ManaPaymentStored>>(MANA_PAYMENT_KEY)
  if (parsed) {
    return {
      auto: typeof parsed.auto === 'boolean' ? parsed.auto : DEFAULT_MANA_PAYMENT.auto,
      restricted: typeof parsed.restricted === 'boolean' ? parsed.restricted : DEFAULT_MANA_PAYMENT.restricted,
      useFirstAbility:
        typeof parsed.useFirstAbility === 'boolean' ? parsed.useFirstAbility : DEFAULT_MANA_PAYMENT.useFirstAbility,
      confirmEmptyPool:
        typeof parsed.confirmEmptyPool === 'boolean'
          ? parsed.confirmEmptyPool
          : DEFAULT_MANA_PAYMENT.confirmEmptyPool,
      smart: typeof parsed.smart === 'boolean' ? parsed.smart : DEFAULT_MANA_PAYMENT.smart,
    }
  }
  return { ...DEFAULT_MANA_PAYMENT }
}

export function saveManaPayment(mana: ManaPaymentStored) {
  writeJson(MANA_PAYMENT_KEY, mana)
}

const HAND_REQUESTS_KEY = 'mage-web-hand-requests'

export function loadHandRequestsAllowed(): boolean {
  const parsed = readJson<unknown>(HAND_REQUESTS_KEY)
  if (parsed === undefined) return true
  return parsed === true
}

export function saveHandRequestsAllowed(allowed: boolean) {
  writeJson(HAND_REQUESTS_KEY, allowed)
}

export const SMART_STOPS_KEY = 'mage-web-smart-stops'

export function loadSmartStops(): boolean {
  try {
    return getStorage().getItem(SMART_STOPS_KEY) === 'true'
  } catch {}
  return false
}

export function saveSmartStops(enabled: boolean) {
  try {
    getStorage().setItem(SMART_STOPS_KEY, String(enabled))
  } catch {}
}

export const DECK_STACKS_SCALE_KEY = 'mage-web-deck-stacks-scale'

export function loadDeckStacksScale(): number {
  return normalizeDeckStacksScale(readJson<unknown>(DECK_STACKS_SCALE_KEY))
}

export function saveDeckStacksScale(scale: number) {
  writeJson(DECK_STACKS_SCALE_KEY, normalizeDeckStacksScale(scale))
}

export type DeckEditorView = 'text' | 'table' | 'piles' | 'grid' | 'images'
export type DeckStacksGroup = 'type' | 'cmc' | 'color' | 'identity' | 'edh' | 'rarity' | 'free'
export type DeckStacksSort = 'cmc' | 'name'
export type DeckStacksCopies = 'separate' | 'together'

export const DECK_EDITOR_VIEWS: readonly DeckEditorView[] = ['text', 'table', 'piles', 'grid', 'images']
const DECK_STACKS_GROUPS: readonly DeckStacksGroup[] = ['type', 'cmc', 'color', 'identity', 'edh', 'rarity', 'free']
const DECK_STACKS_SORTS: readonly DeckStacksSort[] = ['cmc', 'name']
const DECK_STACKS_COPIES: readonly DeckStacksCopies[] = ['separate', 'together']

function normalizeChoice<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return choices.find((choice) => choice === value) ?? fallback
}

export const DECK_EDITOR_VIEW_KEY = 'mage-web-deck-editor-view'

export function loadDeckEditorView(): DeckEditorView {
  const stored = readJson<unknown>(DECK_EDITOR_VIEW_KEY)
  return stored === 'list' ? 'text' : normalizeChoice(stored, DECK_EDITOR_VIEWS, 'piles')
}

export function saveDeckEditorView(view: DeckEditorView) {
  writeJson(DECK_EDITOR_VIEW_KEY, normalizeChoice(view, DECK_EDITOR_VIEWS, 'piles'))
}

export const DECK_STACKS_GROUP_KEY = 'mage-web-deck-stacks-group'

export function loadDeckStacksGroup(): DeckStacksGroup {
  return normalizeChoice(readJson<unknown>(DECK_STACKS_GROUP_KEY), DECK_STACKS_GROUPS, 'type')
}

export function saveDeckStacksGroup(group: DeckStacksGroup) {
  writeJson(DECK_STACKS_GROUP_KEY, normalizeChoice(group, DECK_STACKS_GROUPS, 'type'))
}

export const DECK_STACKS_SORT_KEY = 'mage-web-deck-stacks-sort'

export function loadDeckStacksSort(): DeckStacksSort {
  return normalizeChoice(readJson<unknown>(DECK_STACKS_SORT_KEY), DECK_STACKS_SORTS, 'cmc')
}

export function saveDeckStacksSort(sort: DeckStacksSort) {
  writeJson(DECK_STACKS_SORT_KEY, normalizeChoice(sort, DECK_STACKS_SORTS, 'cmc'))
}

export const DECK_STACKS_COPIES_KEY = 'mage-web-deck-stacks-copies'

export function loadDeckStacksCopies(): DeckStacksCopies {
  return normalizeChoice(readJson<unknown>(DECK_STACKS_COPIES_KEY), DECK_STACKS_COPIES, 'separate')
}

export function saveDeckStacksCopies(copies: DeckStacksCopies) {
  writeJson(DECK_STACKS_COPIES_KEY, normalizeChoice(copies, DECK_STACKS_COPIES, 'separate'))
}

export const DECK_TEXT_ONE_COLUMN_KEY = 'mage-web-deck-text-one-column'

export function loadDeckTextOneColumn(): boolean {
  return readJson<unknown>(DECK_TEXT_ONE_COLUMN_KEY) === true
}

export function saveDeckTextOneColumn(oneColumn: boolean) {
  writeJson(DECK_TEXT_ONE_COLUMN_KEY, oneColumn === true)
}

export const DECK_EDITOR_DRAWER_KEY = 'mage-web-deck-editor-drawer'

export function loadDeckEditorDrawer(): boolean {
  return readJson<unknown>(DECK_EDITOR_DRAWER_KEY) === true
}

export function saveDeckEditorDrawer(open: boolean) {
  writeJson(DECK_EDITOR_DRAWER_KEY, open === true)
}

export const DECK_STACKS_SEPARATE_CREATURES_KEY = 'mage-web-deck-stacks-separate-creatures'

export function loadDeckStacksSeparateCreatures(): boolean {
  return readJson<unknown>(DECK_STACKS_SEPARATE_CREATURES_KEY) === true
}

export function saveDeckStacksSeparateCreatures(separate: boolean) {
  writeJson(DECK_STACKS_SEPARATE_CREATURES_KEY, separate === true)
}

export const DECK_EXPORT_PRINTINGS_KEY = 'mage-web-deck-export-printings'

export function loadDeckExportPrintings(): boolean {
  return readJson<unknown>(DECK_EXPORT_PRINTINGS_KEY) !== false
}

export function saveDeckExportPrintings(keep: boolean) {
  writeJson(DECK_EXPORT_PRINTINGS_KEY, keep !== false)
}

const GAMEPLAY_PRESET_KEY = 'mage-web-gameplay-preset'

/** The automation a player configured by hand, whatever they set it to. A player who has touched
 *  none of it has never answered the question, so the default preset stands for them (SET-15). */
function hasStoredAutomation(): boolean {
  try {
    const storage = getStorage()
    return [MANA_PAYMENT_KEY, SMART_STOPS_KEY, PHASE_STOPS_KEY].some((key) => storage.getItem(key) !== null)
  } catch {}
  return true
}

export function loadGameplayPreset(): string | null {
  try {
    const stored = getStorage().getItem(GAMEPLAY_PRESET_KEY)
    if (stored) return stored
    return hasStoredAutomation() ? null : DEFAULT_GAMEPLAY_PRESET
  } catch {}
  return DEFAULT_GAMEPLAY_PRESET
}

export function saveGameplayPreset(id: string | null) {
  try {
    if (id) getStorage().setItem(GAMEPLAY_PRESET_KEY, id)
    else getStorage().removeItem(GAMEPLAY_PRESET_KEY)
  } catch {}
}

const BROWSER_NOTIFICATIONS_KEY = 'mage-web-browser-notifications'
const BOARD_REWIND_KEY = 'mage-web-board-rewind'
const TURN_RECAP_KEY = 'mage-web-turn-recap'
const DRAFT_HELPER_KEY = 'mage-web-draft-helper'
const NOTIFICATION_ASKED_KEY = 'mage-web-notification-asked'

export function loadDraftHelper(): boolean {
  return readJson<unknown>(DRAFT_HELPER_KEY) !== false
}

export function saveDraftHelper(enabled: boolean) {
  writeJson(DRAFT_HELPER_KEY, enabled)
}

export function loadBoardRewind(): boolean {
  return readJson<unknown>(BOARD_REWIND_KEY) === true
}

export function saveBoardRewind(enabled: boolean) {
  writeJson(BOARD_REWIND_KEY, enabled)
}

export function loadTurnRecap(): boolean {
  return readJson<unknown>(TURN_RECAP_KEY) === true
}

export function saveTurnRecap(enabled: boolean) {
  writeJson(TURN_RECAP_KEY, enabled)
}

export function loadBrowserNotifications(): boolean {
  const parsed = readJson<unknown>(BROWSER_NOTIFICATIONS_KEY)
  if (parsed === undefined) return true
  return parsed === true
}

export function saveBrowserNotifications(enabled: boolean) {
  writeJson(BROWSER_NOTIFICATIONS_KEY, enabled)
}

export function loadNotificationAsked(): boolean {
  try {
    return getStorage().getItem(NOTIFICATION_ASKED_KEY) === '1'
  } catch {}
  return false
}

export function saveNotificationAsked() {
  try {
    getStorage().setItem(NOTIFICATION_ASKED_KEY, '1')
  } catch {}
}

export const PHASE_STOPS_KEY = 'mage-web-phase-stops'
export function loadPhaseStops(): PhaseStops {
  const parsed = readJson<unknown>(PHASE_STOPS_KEY)
  if (parsed) return mergePhaseStops(parsed)
  return mergePhaseStops(null)
}

export function savePhaseStops(stops: PhaseStops) {
  writeJson(PHASE_STOPS_KEY, stops)
}

const GAME_LOG_AUTOSAVE_KEY = 'mage-web-game-log'

export function loadGameLogAutoSave(): boolean {
  const parsed = readJson<unknown>(GAME_LOG_AUTOSAVE_KEY)
  if (parsed === undefined) return true
  return parsed === true
}

export function saveGameLogAutoSave(enabled: boolean) {
  writeJson(GAME_LOG_AUTOSAVE_KEY, enabled)
}

export interface AudioSettings {
  soundEnabled: boolean
  masterVolume: number
  sfxVolume: number
  uiVolume: number
  prioritySound: PrioritySoundMode
}

export const AUDIO_SETTINGS_KEY = 'mage-web-audio'
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  soundEnabled: true,
  masterVolume: 0.8,
  sfxVolume: 0.8,
  uiVolume: 0.7,
  // SET-14: the cue follows the client's own stops unless the player says otherwise.
  prioritySound: 'on-stop',
}

/**
 * `?mute=1` (or `?sound=off`) opens the client with the sound off, whatever is saved. It is what
 * a link handed to someone else should do when the point is to look at the client, not to hear it,
 * and it is not written back to the stored settings: the switch in the settings panel still owns
 * them, and a reload without the parameter sounds as it did before.
 */
function mutedByUrl(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const params = new URLSearchParams(window.location.search)
    const mute = params.get('mute')
    const sound = params.get('sound')
    return mute === '1' || mute === 'true' || sound === 'off' || sound === '0'
  } catch {
    return false
  }
}

export function loadAudioSettings(): AudioSettings {
  if (mutedByUrl()) {
    const stored = readJson<Partial<AudioSettings>>(AUDIO_SETTINGS_KEY)
    return { ...DEFAULT_AUDIO_SETTINGS, ...stored, soundEnabled: false, prioritySound: normalizePrioritySound(stored?.prioritySound) }
  }
  const parsed = readJson<Partial<AudioSettings>>(AUDIO_SETTINGS_KEY)
  if (parsed) {
    return {
      soundEnabled: parsed.soundEnabled !== false,
      masterVolume: typeof parsed.masterVolume === 'number' ? Math.max(0, Math.min(1, parsed.masterVolume)) : DEFAULT_AUDIO_SETTINGS.masterVolume,
      sfxVolume: typeof parsed.sfxVolume === 'number' ? Math.max(0, Math.min(1, parsed.sfxVolume)) : DEFAULT_AUDIO_SETTINGS.sfxVolume,
      uiVolume: typeof parsed.uiVolume === 'number' ? Math.max(0, Math.min(1, parsed.uiVolume)) : DEFAULT_AUDIO_SETTINGS.uiVolume,
      prioritySound: normalizePrioritySound(parsed.prioritySound),
    }
  }
  return { ...DEFAULT_AUDIO_SETTINGS }
}

export function saveAudioSettings(settings: AudioSettings) {
  writeJson(AUDIO_SETTINGS_KEY, settings)
}

export interface MusicSettings {
  musicEnabled: boolean
  musicVolume: number
}

export const MUSIC_SETTINGS_KEY = 'mage-web-music'
export const DEFAULT_MUSIC_SETTINGS: MusicSettings = { musicEnabled: true, musicVolume: 0.35 }

export const SOUND_MUSIC_SPLIT_KEY = 'mage-web-sound-music-split'

function migrateSoundMusicSplit(): void {
  if (readJson<boolean>(SOUND_MUSIC_SPLIT_KEY)) return
  const audio = readJson<Partial<AudioSettings>>(AUDIO_SETTINGS_KEY)
  if (audio?.soundEnabled === false) {
    const music = readJson<Partial<MusicSettings>>(MUSIC_SETTINGS_KEY)
    writeJson(MUSIC_SETTINGS_KEY, { ...DEFAULT_MUSIC_SETTINGS, ...music, musicEnabled: false })
  }
  writeJson(SOUND_MUSIC_SPLIT_KEY, true)
}

export function loadMusicSettings(): MusicSettings {
  migrateSoundMusicSplit()
  // Muted means muted: the music goes with the sound.
  if (mutedByUrl()) return { ...DEFAULT_MUSIC_SETTINGS, ...readJson<Partial<MusicSettings>>(MUSIC_SETTINGS_KEY), musicEnabled: false }
  const parsed = readJson<Partial<MusicSettings>>(MUSIC_SETTINGS_KEY)
  if (parsed) {
    return {
      musicEnabled: parsed.musicEnabled !== false,
      musicVolume: typeof parsed.musicVolume === 'number' ? Math.max(0, Math.min(1, parsed.musicVolume)) : DEFAULT_MUSIC_SETTINGS.musicVolume,
    }
  }
  return { ...DEFAULT_MUSIC_SETTINGS }
}

export function saveMusicSettings(settings: MusicSettings) {
  writeJson(MUSIC_SETTINGS_KEY, settings)
}

import { ZOOM_DEFAULT, normalizeZoom } from '../appearance/zoom'
import { normalizeAppearanceChoice, type AppearanceChoice } from '../appearance/appearanceChoice'
import { normalizeCardStyle, normalizeTapStyle, type CardStyle, type TapStyle } from '../board/compactCard'
import { CARD_PREVIEW_SCALE_DEFAULT, normalizeCardPreviewScale } from '../board/cardPreviewScale'
import { normalizeBoardSpotlight, normalizeBoardSpotlightPanel, normalizeSpotlightFollowTurn, normalizeBoardFill, normalizeStackCaption, normalizeCardRender, normalizeHandRail, normalizeHandRailWidth, normalizeHandRow, normalizePtBadgeMode, normalizeShowHandCost, normalizeShowManaSource, normalizeSicknessStyle, normalizeKeywordAuraMode, type CardRender, type KeywordAuraMode, type PtBadgeMode, type SicknessStyle } from '../board/cardOverlays'

export type ZoomLevel = number

export interface AppearanceSettings {
  sleeveId: string
  appearance?: AppearanceChoice
  uiScale: ZoomLevel
  cjkBoost: boolean
  playmatId?: string
  cardStyle?: CardStyle
  tapStyle?: TapStyle
  transparentDialogs?: boolean
  showHandCost?: boolean
  showManaSource?: boolean
  ptBadgeMode?: PtBadgeMode
  sicknessStyle?: SicknessStyle
  keywordAura?: KeywordAuraMode
  cardRender?: CardRender
  handRail?: boolean
  handRailWidth?: number
  handRow?: boolean
  boardFill?: boolean
  boardSpotlight?: boolean
  boardSpotlightPanel?: number
  spotlightFollowTurn?: boolean
  stackCaption?: boolean
  cardPreviewScale?: number
}

export const APPEARANCE_KEY = 'mage-web-appearance'
export const DEFAULT_APPEARANCE: AppearanceSettings = { sleeveId: 'classic', appearance: 'dark', uiScale: ZOOM_DEFAULT, cjkBoost: true, transparentDialogs: false, showHandCost: true, showManaSource: false, ptBadgeMode: 'always', sicknessStyle: 'badge', keywordAura: 'subtle', cardRender: 'image', handRail: false, handRailWidth: 260, handRow: false, boardFill: true, boardSpotlight: false, boardSpotlightPanel: 22, spotlightFollowTurn: false, stackCaption: true, cardPreviewScale: CARD_PREVIEW_SCALE_DEFAULT }

export function loadAppearanceSettings(): AppearanceSettings {
  const parsed = readJson<Partial<AppearanceSettings>>(APPEARANCE_KEY)
  if (parsed) {
    const sid = typeof parsed.sleeveId === 'string' ? parsed.sleeveId : DEFAULT_APPEARANCE.sleeveId
    const scale = normalizeZoom(parsed.uiScale)
    const cjkBoost = typeof parsed.cjkBoost === 'boolean' ? parsed.cjkBoost : DEFAULT_APPEARANCE.cjkBoost
    const playmatId = typeof parsed.playmatId === 'string' ? parsed.playmatId : undefined
    const transparentDialogs = parsed.transparentDialogs === true
    return { sleeveId: sid, appearance: normalizeAppearanceChoice(parsed.appearance), uiScale: scale, cjkBoost, cardStyle: normalizeCardStyle(parsed.cardStyle), tapStyle: normalizeTapStyle(parsed.tapStyle), transparentDialogs, showHandCost: normalizeShowHandCost(parsed.showHandCost), showManaSource: normalizeShowManaSource(parsed.showManaSource), ptBadgeMode: normalizePtBadgeMode(parsed.ptBadgeMode), sicknessStyle: normalizeSicknessStyle(parsed.sicknessStyle), keywordAura: normalizeKeywordAuraMode(parsed.keywordAura), cardRender: normalizeCardRender(parsed.cardRender), handRail: normalizeHandRail(parsed.handRail), handRailWidth: normalizeHandRailWidth(parsed.handRailWidth), handRow: normalizeHandRow(parsed.handRow), boardFill: normalizeBoardFill(parsed.boardFill), boardSpotlight: normalizeBoardSpotlight(parsed.boardSpotlight), boardSpotlightPanel: normalizeBoardSpotlightPanel(parsed.boardSpotlightPanel), spotlightFollowTurn: normalizeSpotlightFollowTurn(parsed.spotlightFollowTurn), stackCaption: normalizeStackCaption(parsed.stackCaption), cardPreviewScale: normalizeCardPreviewScale(parsed.cardPreviewScale), ...(playmatId ? { playmatId } : null) }
  }
  return { ...DEFAULT_APPEARANCE }
}

export function saveAppearanceSettings(s: AppearanceSettings) {
  writeJson(APPEARANCE_KEY, s)
}

export function applyAppearanceToDocument(s: AppearanceSettings, lang?: string) {
  try {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.dataset.uiScale = String(s.uiScale)
    root.dataset.dialogBackdrop = s.transparentDialogs ? 'clear' : 'dim'
    root.style.setProperty('zoom', String(s.uiScale))
    root.style.setProperty('--ui-zoom', String(s.uiScale))
    const isCjk = lang === 'ja' || lang === 'zhs' || lang === 'zh'
    const boost = s.cjkBoost && isCjk ? 1.15 : 1
    root.style.setProperty('--cjk-boost', String(boost))
    root.dataset.cjkBoost = boost !== 1 ? '1' : '0'
    if (lang) root.lang = lang === 'zhs' ? 'zh' : lang
  } catch {}
}

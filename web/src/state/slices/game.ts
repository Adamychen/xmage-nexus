import type { OutReason } from '../../board/outReason'
import type { CardView, DeckCardEntry, DeckJson, GameEndInfo, GameView, PermanentView } from '../../net/types'
import type { FeedbackPrompt, FeedbackCard } from '../../game/feedback'
import type { LibraryPlan } from '../../game/feedback/libraryPlan'
import type { LogEntry } from './lobby'
import { loadActiveDeck, loadSeatedDecks } from '../persistence'
import type { TurnRecap } from '../../game/turnRecap'
import type { RollbackVote } from '../rollbackVote'

export interface CombatState {
  mode: 'attack' | 'block'
  selectable: string[]
  special: boolean
  chosen: string[]
  /** CMB-16: the creature just sent as an attacker, while the engine asks who it attacks. It is
   *  not declared yet, and the engine takes no other answer until that question is answered. */
  pending?: string | null
}

/** A card in the sideboard screen (instance ID + resolved Scryfall data). */
export interface SideboardCard {
  instanceId: string
  setCode: string
  cardNumber: string
  name: string
}

/** State for the sideboard screen (between games in Bo3). */
export interface SideboardDraft {
  main: DeckCardEntry[]
  side: DeckCardEntry[]
}

export interface SideboardScreenState {
  deckName: string
  maindeck: SideboardCard[]
  sideboard: SideboardCard[]
  tableId: string
  parentTableId: string | null
  timeLeft: number
  receivedAt?: number
  /** The deck as the player left it when they went to another game. */
  draft?: SideboardDraft
  limited: boolean
}

/** A button of a generic server request dialog (USER_REQUEST_DIALOG). */
export interface UserRequestButton {
  text: string
  action: string
}

/** State for the generic user-request dialog (server-driven buttons → PlayerAction). */
export interface UserRequestView {
  title: string
  message: string
  gameId?: string
  /** Solicitant (UserRequestMessage.relatedUserId): viaja como `data` en la respuesta (ej. Accept del permiso de mano). */
  relatedUserId?: string
  buttons: UserRequestButton[]
}

/** State for read-only card viewers (VIEW_LIMITED_DECK / VIEW_SIDEBOARD). */
export interface CardViewerState {
  title: string
  cards: FeedbackCard[]
}

/** Open player context menu (right-click on a PlayerInfoBar). */
export interface PlayerMenuState {
  playerId: string
  x: number
  y: number
}

/** Elimination of the controlled player while a multiplayer game goes on
 *  (Commander): offers staying as spectator or leaving to the lobby. */
export interface EliminationState {
  gameId: string
  dismissed: boolean
}

/** What a game had open that the server does not send again when its player comes back. */
export type HeldScreen = Pick<GameSlice,
  'userRequest' | 'rollbackVote' | 'rollbackPendingFor' | 'rollbackPendingAt' | 'elimination' | 'switchedHandKey'>

/** A game this account is playing, on screen or not (GME-3). The screen fields of the store belong
 *  to the game on screen; `view`, `log` and `waiting` here are what the others need. */
export interface MatchEntry {
  gameId: string
  tableId: string | null
  parentTableId: string | null
  tableName: string | null
  view: GameView | null
  waiting: 'prompt' | 'sideboard' | null
  waitingMethod: string | null
  waitingTurn: number | null
  sideboard: SideboardScreenState | null
  request: unknown | null
  held: HeldScreen | null
  ended: GameEndInfo | null
  /** The game is over; its match may go on with another one. */
  over: boolean
  log: LogEntry[]
  inLobby: boolean
  /** Known only from the lobby list: no START_GAME has come and the player has not opened it. */
  listedOnly: boolean
}

export interface GameSlice {
  matches: Record<string, MatchEntry>
  /** Games of this session that are over for the player: a late lobby list must not bring them back. */
  leftGames: Record<string, true>
  game: GameView | null
  gameId: string | null
  gameChatId: string | null
  /** Clave de `opponentHands` cuya mano se muestra en la barra propia (Switch
   *  Hands / Mindslaver); null = mano propia. */
  switchedHandKey: string | null
  seatFocus: { gameId: string | null; playerId: string; combatTurn: number | null } | null
  /** BRD-37: seat the pointer (or the keyboard) is over in the turn strip or in
   *  the opponents' row, so each one lights the other up. Never persisted. */
  seatPeek: string | null
  /** MNA-15: the permanents smart payment would tap for the card under the pointer. */
  manaPreview: string[]
  /** CMB-8: the permanent the pointed or focused row of a dialog stands for. */
  pointedCardId: string | null
  spotlight: { gameId: string; playerId: string; pickedIn: string | null } | null
  playableIds: string[]
  playableWindow: { turn: number; phase: string | null } | null
  combat: CombatState | null
  gameEnd: GameEndInfo | null
  myDeck: DeckJson | null
  seatedDecks: Record<string, DeckJson>
  feedback: FeedbackPrompt | null
  libraryPlan: LibraryPlan | null
  libraryPrompt: FeedbackPrompt | null
  sideboard: DeckCardEntry[]
  sideboardScreen: SideboardScreenState | null
  /** Sideboard de la próxima partida (Bo3) recibido mientras aún se muestra el
   * diálogo de fin de partida sin cerrar (ver `handleSideboard` / `clearGameEnd`):
   * se retiene aquí para no taparle al jugador el resultado "partida perdida,
   * el match continúa" antes de que le dé tiempo a leerlo. */
  pendingSideboardScreen: SideboardScreenState | null
  userRequest: UserRequestView | null
  rollbackDialogOpen: boolean
  /** gameId con rollback pendiente: lo pedí/acepté yo o el servidor lo anunció (ver armRollbackPending). */
  rollbackPendingFor: string | null
  /** Epoch ms of the last arm of `rollbackPendingFor` (expires after ROLLBACK_PENDING_TTL_MS). */
  rollbackPendingAt: number | null
  /** MNA-19: undo sent and not answered yet; `asked` once the real state has been asked for. */
  manaUndo: { gameId: string; asked: boolean } | null
  /** Rollback vote in progress or just resolved (blocking dialog). */
  rollbackVote: RollbackVote | null
  viewer: CardViewerState | null
  playerMenu: PlayerMenuState | null
  inspectedCard: CardView | PermanentView | null
  /** DLG-11: the window the game menu has open. It lives here and not in the menu because turning
   *  the side panel on or off swaps the whole board, and with it the menu that held the flag. */
  gameModal: 'settings' | 'help' | 'report' | null
  /** Dungeon room progress by `dungeonProgressKey(gameId, dungeon)` (visit order). */
  dungeonProgress: Record<string, string[]>
  /** Speed level 1-4 by `speedLevelKey(gameId, player)` (chat sniff, engine field not in DTO). */
  speedLevels: Record<string, number>
  /** Why each player left the game by `outReasonKey(gameId, player)` (log sniff, the view only has `hasLeft`). */
  outReasons: Record<string, OutReason>
  turnRecap: TurnRecap | null
  enteredThisTurn: Record<string, true>
  priorityRequest: GameView | null
  waitingFor: string | null
  elimination: EliminationState | null
}

export const initialGame: GameSlice = {
  matches: {},
  leftGames: {},
  game: null,
  gameId: null,
  gameChatId: null,
  switchedHandKey: null,
  seatFocus: null,
  seatPeek: null,
  manaPreview: [],
  pointedCardId: null,
  spotlight: null,
  playableIds: [],
  playableWindow: null,
  combat: null,
  gameEnd: null,
  myDeck: loadActiveDeck(),
  seatedDecks: loadSeatedDecks(),
  feedback: null,
  libraryPlan: null,
  libraryPrompt: null,
  sideboard: [],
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
  dungeonProgress: {},
  speedLevels: {},
  outReasons: {},
  turnRecap: null,
  enteredThisTurn: {},
  priorityRequest: null,
  waitingFor: null,
  elimination: null,
}

import type { GameEndInfo, GameView, PlayerView } from '../net/types'
import type { FeedbackPrompt } from '../game/feedback'
import { playableObjectIds } from '../board/playableUtils'
import type { AppState, CombatState } from './state'

export const BASIC_LANDS = ['Mountain', 'Plains', 'Island', 'Swamp', 'Forest']

export const STEP_RANK: Record<string, number> = {
  UNTAP: 0,
  UPKEEP: 1,
  DRAW: 2,
  PRECOMBAT_MAIN: 3,
  BEGIN_COMBAT: 4,
  DECLARE_ATTACKERS: 5,
  DECLARE_BLOCKERS: 6,
  FIRST_COMBAT_DAMAGE: 7,
  COMBAT_DAMAGE: 8,
  END_COMBAT: 9,
  POSTCOMBAT_MAIN: 10,
  END_TURN: 11,
  CLEANUP: 12,
}

export function emptyCombat(): CombatState {
  return { mode: 'attack', selectable: [], special: false, chosen: [] }
}

export function isCombatStep(game: GameView): boolean {
  return game.step === 'DECLARE_ATTACKERS' || game.step === 'DECLARE_BLOCKERS'
}

/** The game on screen when this player has a seat in it; a spectator has nothing on the server to set up. */
export function playedGameId({ gameId, game }: Pick<AppState, 'gameId' | 'game'>): string | null {
  return gameId && game?.players?.some((p) => p.controlled) ? gameId : null
}

/**
 * Every game going on that this player has a seat in, on screen or not (SET-19). One whose board
 * has not arrived is left out: its GAME_INIT brings it the settings of that moment.
 */
export function playedGameIds(s: Pick<AppState, 'gameId' | 'game' | 'matches'>): string[] {
  const onScreen = playedGameId(s)
  const offScreen = Object.values(s.matches)
    .filter((m) => m.gameId !== s.gameId && !m.over && !m.ended && m.view?.players?.some((p) => p.controlled))
    .map((m) => m.gameId)
  return onScreen ? [onScreen, ...offScreen] : offScreen
}

export function everyoneElseLeft(players: readonly PlayerView[] | null | undefined): boolean {
  const others = (players ?? []).filter((p) => !p.controlled)
  return others.length > 0 && others.every((p) => p.hasLeft === true)
}

export function gamesLostBy(name: string | undefined, end: Pick<GameEndInfo, 'matchView'>): number {
  const record = end.matchView?.result?.split('], ').find((r) => r.startsWith(`${name} [`))
  return Number(record?.match(/-(\d+)\]?$/)?.[1] ?? 0)
}

export function matchIsOver(end: Pick<GameEndInfo, 'matchView' | 'matchInfo'> | null | undefined): boolean {
  if (!end) return false
  return end.matchView?.endTime != null || /won the match/i.test(end.matchInfo ?? '')
}

export type GameResult = 'victory' | 'defeat' | 'draw'

export function gameResultOf(
  end: Pick<GameEndInfo, 'won' | 'gameInfo' | 'players'>,
  game: Pick<GameView, 'players'> | null | undefined,
): GameResult | null {
  const players = game?.players ?? end.players
  if (!players?.some((p) => p.controlled)) return null
  if (end.won) return 'victory'
  if (/^game is a draw/i.test(end.gameInfo ?? '')) return 'draw'
  return end.won === false ? 'defeat' : null
}

export function stringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean)
  if (value && typeof value === 'object') return Object.keys(value)
  return []
}

export function targetFirstId(data: unknown): string | null {
  const record = (data ?? {}) as Record<string, unknown>
  const list = (value: unknown): string[] => {
    if (Array.isArray(value)) {
      return value
        .map((item) => (typeof item === 'string' ? item : ((item as Record<string, unknown> | null)?.id as string | undefined) ?? ''))
        .filter(Boolean) as string[]
    }
    if (value && typeof value === 'object') return Object.keys(value as Record<string, unknown>)
    return []
  }
  const options = (record.options ?? {}) as Record<string, unknown>
  return [...list(record.targets), ...list(options.possibleTargets)][0] ?? null
}

export function gameViewFrom(value: unknown): GameView | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const embedded = record.gameView
  if (embedded && typeof embedded === 'object' && !Array.isArray(embedded)) {
    return embedded as GameView
  }
  if ('myHand' in record && 'phase' in record) return value as GameView
  return null
}

export interface CombatActors {
  attackingIds: string[]
  blockingIds: string[]
}

/** Atacantes/bloqueadores actuales derivados directamente de los grupos de
 *  combate del GameView (verdad del servidor, presente también en las vistas
 *  de espectador). Único sustento fiable: el campo `attacking` no existe en el
 *  contrato y `perm.tapped` llega tarde o se pierde fuera de los pasos
 *  DECLARE. */
export function combatActorsFrom(game: GameView | null): CombatActors {
  if (!game || !Array.isArray(game.combat)) {
    return { attackingIds: [], blockingIds: [] }
  }
  const attacking = new Set<string>()
  const blocking = new Set<string>()
  for (const group of game.combat) {
    const record = group as Record<string, unknown>
    stringList(record.attackers).forEach((id) => attacking.add(id))
    stringList(record.blockers).forEach((id) => blocking.add(id))
  }
  return { attackingIds: Array.from(attacking), blockingIds: Array.from(blocking) }
}

export function combatChosenFrom(game: GameView | null, mode?: 'attack' | 'block'): string[] {
  if (!game) return []
  const actors = combatActorsFrom(game)
  if (mode === 'attack') return actors.attackingIds
  if (mode === 'block') return actors.blockingIds
  return Array.from(new Set([...actors.attackingIds, ...actors.blockingIds]))
}

/** Ventana de combate del GAME_SELECT: options.possibleAttackers (declarar
 *  atacantes) o options.possibleBlockers (declarar bloqueadores). null si el
 *  select es de prioridad (cierra la ventana de combate). */
export function combatFromSelect(data: unknown, currentGame: GameView | null): CombatState | null {
  const record = (data ?? {}) as Record<string, unknown>
  const options = (record.options ?? {}) as Record<string, unknown>
  const declaringAttackers = 'possibleAttackers' in options
  if (!declaringAttackers && !('possibleBlockers' in options)) return null
  const mode: 'attack' | 'block' = declaringAttackers ? 'attack' : 'block'
  const selectable = stringList(mode === 'attack' ? options.possibleAttackers : options.possibleBlockers)
  const chosenFromGame = combatChosenFrom(currentGame, mode)
  const chosenFromOptions = stringList(options.chosen ?? options.chosenTargets ?? options.attackers)
  const chosen = Array.from(new Set([...chosenFromGame, ...chosenFromOptions]))
  return {
    mode,
    selectable,
    special: mode === 'attack' && typeof options.specialButton === 'string',
    chosen,
  }
}

/** Ids jugables consolidados. */
export function consolidatePlayables(
  game: GameView,
  method: string,
  currentFeedback: FeedbackPrompt | null | undefined,
  currentPlayableIds: string[],
  currentPlayableWindow: { turn: number; phase: string | null } | null,
): { ids: string[]; window: { turn: number; phase: string | null } | null } {
  const turn = game.turn
  const phase = game.phase
  const objects = game.canPlayObjects?.objects
  const hasObjects = !!objects && Object.keys(objects).length > 0
  if (method === 'GAME_SELECT' || method === 'GAME_PLAY_MANA' || hasObjects) {
    const ids = playableObjectIds(game, currentFeedback ?? undefined)
    const me = game.players?.find((p) => p.controlled)
    // Jugar una tierra exige pila vacía (CR 305.1/116.2): con un hechizo en la
    // pila (split second incluido) no se ofrece aunque sea tu main y tengas
    // prioridad.
    const stackEmpty = Object.keys(game.stack ?? {}).length === 0
    if (game.phase === 'PRECOMBAT_MAIN' && me?.isActive === true && me?.hasPriority && stackEmpty) {
      for (const [id, card] of Object.entries(game.myHand ?? {})) {
        if (BASIC_LANDS.includes(card.name ?? '') || BASIC_LANDS.includes(card.displayName ?? '')) {
          if (!ids.includes(id)) ids.push(id)
        }
      }
    }
    return { ids, window: ids.length > 0 ? { turn, phase } : null }
  }
  if (currentPlayableIds.length === 0) return { ids: [], window: currentPlayableWindow }
  if (currentPlayableWindow && (currentPlayableWindow.turn !== turn || currentPlayableWindow.phase !== phase)) {
    return { ids: [], window: null }
  }
  return { ids: currentPlayableIds, window: currentPlayableWindow }
}

/**
 * Turn/step comparison against the view on screen. Only a heuristic: extra
 * combats/main phases and rollbacks legitimately move the step backwards, so
 * events of the same game are ordered by server messageId (`gameEventOrder`)
 * and this is the fallback for frames without one (and rollback detection).
 */
export function isOlderThanCurrentGame(
  next: GameView,
  objectId: string | null,
  currentGame: GameView | null,
  currentGameId: string | null,
): boolean {
  if (!currentGame) return false
  // If event belongs to a different game, reject overwriting active game
  if (objectId != null && currentGameId != null && objectId !== currentGameId) {
    return true
  }
  if (currentGame.myPlayerId !== next.myPlayerId) return false
  if (next.turn < currentGame.turn) return true
  if (next.turn > currentGame.turn) return false
  return (next.step ? STEP_RANK[next.step] ?? 0 : 0) < (currentGame.step ? STEP_RANK[currentGame.step] ?? 0 : 0)
}

/**
 * Server callback ids are monotonic per XMage session (mage.server.Session),
 * so within one game they order events exactly. A new session (re-login after
 * the proxy grace period) restarts them: `resetGameEventOrder` on every
 * `connected` and on a login that opened a new session (`attached: false`).
 * Until the first event after a reset the order is unknown. A GAME_INIT is the
 * authoritative start of a game, so it re-bases the order instead of only
 * raising it (a session restart must not leave a stale high-water mark).
 */
const lastGameMessageId = new Map<string, number>()

export function resetGameEventOrder(): void {
  lastGameMessageId.clear()
}

export function gameEventOrder(gameId: string, messageId: unknown): 'older' | 'current' | 'unknown' {
  if (typeof messageId !== 'number') return 'unknown'
  const last = lastGameMessageId.get(gameId)
  if (last == null) return 'unknown'
  return messageId < last ? 'older' : 'current'
}

export function noteGameEvent(gameId: string, messageId: unknown, rebase = false): void {
  if (typeof messageId !== 'number') return
  const last = lastGameMessageId.get(gameId)
  if (rebase || last == null || messageId > last) lastGameMessageId.set(gameId, messageId)
}

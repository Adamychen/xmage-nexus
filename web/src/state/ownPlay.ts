import type { GameView } from '../net/types'

/**
 * SET-20: what the player has played in each game since they last passed. Smart stops read it to keep
 * the window that follows. It is kept by game because the window can arrive with another table on
 * screen.
 */
interface OwnPlay {
  /** What was already on the stack before the play. */
  before: ReadonlySet<string>
  /** Played with a modifier held (KEY-10), whatever the switch says. */
  hold: boolean
}

const plays = new Map<string, OwnPlay>()

/** A spell or an activated ability of the player that the play put on the stack. Their triggers do not count. */
function isOnStack(play: OwnPlay, game: GameView): boolean {
  const me = game.players?.find((p) => p.controlled)?.playerId
  return Object.entries(game.stack ?? {}).some(([id, card]) =>
    !play.before.has(id)
    && !!me && (card.controllerId ?? card.sourceCard?.controllerId) === me
    && !card.abilityType?.startsWith('TRIGGERED'))
}

/** The player clicked something to play. What they already hold stays held until they pass. */
export function noteOwnPlay(gameId: string, game: GameView | null, hold: boolean): void {
  const current = plays.get(gameId)
  if (current && game && isOnStack(current, game)) plays.set(gameId, { ...current, hold: current.hold || hold })
  else plays.set(gameId, { before: new Set(Object.keys(game?.stack ?? {})), hold })
}

/** The player passed, by hand or through smart stops. */
export function endOwnPlay(gameId: string): void {
  plays.delete(gameId)
}

export function resetOwnPlays(): void {
  plays.clear()
}

/** Whether this window follows a play of the player that keeps priority. `always` is the Hold priority switch. */
export function holdsOwnPlay(gameId: string, game: GameView, always: boolean): boolean {
  const play = plays.get(gameId)
  return !!play && (always || play.hold) && isOnStack(play, game)
}

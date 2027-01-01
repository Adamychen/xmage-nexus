import * as cmds from '../net/commands'
import type { GameView, PlayerView } from '../net/types'
import { poolHasMana } from '../game/manaPool'
import { requestUndo } from './actions'
import { isRollbackVoteBlocking, isRollbackVoting } from './rollbackVote'
import { getState, setState, type AppState } from './state'

/** How long the server gets to answer the undo before the real state is asked for anyway. */
export const MANA_UNDO_ANSWER_MS = 2000
/** How long it then gets to send that state before the button is given back. */
export const MANA_UNDO_REFRESH_MS = 3000

let timer: ReturnType<typeof setTimeout> | null = null

function ownSeat(game: GameView | null): PlayerView | undefined {
  return game?.players?.find((p) => p.controlled)
}

/**
 * MNA-19: whether pressing the undo would give the player's floating mana back. The engine saves the
 * state before the first mana ability since the player's last play (`PlayerImpl.playManaAbility`), and
 * also before attackers and blockers are declared, which is why a declaration being made is left out.
 */
export function canUndoMana(s: AppState): boolean {
  const { game, gameId } = s
  const me = ownSeat(game)
  if (!game || !gameId || s.gameEnd || !me?.hasPriority) return false
  if (!((me.statesSavedSize ?? 0) > 0) || !poolHasMana(me.manaPool)) return false
  if (Object.keys(game.stack ?? {}).length > 0) return false
  if (s.feedback || s.userRequest || (s.combat?.selectable.length ?? 0) > 0) return false
  return !isRollbackVoteBlocking(s.rollbackVote) && !isRollbackVoting(s.rollbackVote, gameId)
}

function wait(ms: number, then: () => void): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(then, ms)
}

function settle(): void {
  if (timer) clearTimeout(timer)
  timer = null
  if (getState().manaUndo) setState({ manaUndo: null })
}

/**
 * The engine restores the state on the thread of the request, where `GameSessionPlayer.getGameView`
 * hands out the last view it had already sent, so the board would keep the lands tapped. Answering the
 * priority with an id that is no card, player or target makes the engine ask for it again, this time
 * with the real state. The id of the game is the one id that is surely none of those.
 */
async function askForRealState(gameId: string): Promise<void> {
  const s = getState()
  if (s.gameId !== gameId || s.manaUndo?.gameId !== gameId || !canUndoMana(s)) {
    settle()
    return
  }
  setState({ manaUndo: { gameId, asked: true } })
  wait(MANA_UNDO_REFRESH_MS, settle)
  const res = await cmds.sendPlayerUUID(gameId, gameId)
  if (!res.ok) settle()
}

/** MNA-19: takes back every mana made since the player's last play. */
export async function undoMana(): Promise<void> {
  const s = getState()
  const { gameId } = s
  if (!gameId || s.manaUndo?.gameId === gameId || !canUndoMana(s)) return
  setState({ manaUndo: { gameId, asked: false } })
  wait(MANA_UNDO_ANSWER_MS, () => void askForRealState(gameId))
  const res = await requestUndo(gameId)
  if (!res.ok) settle()
}

/** Called with every view of the game on screen, once it is in the store. */
export function noteManaUndoView(method: string): void {
  const s = getState()
  const pending = s.manaUndo
  if (!pending) return
  const undone = !((ownSeat(s.game)?.statesSavedSize ?? 0) > 0)
  if (pending.gameId !== s.gameId || undone) {
    settle()
    return
  }
  // A priority request before asking is a tap that was still on its way, not the answer.
  if (method === 'GAME_SELECT') {
    if (pending.asked) settle()
  } else if (!pending.asked && (method === 'GAME_UPDATE' || method === 'GAME_UPDATE_AND_INFORM')) {
    void askForRealState(pending.gameId)
  }
}

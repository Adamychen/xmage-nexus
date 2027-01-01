import type { GameView } from '../net/types'
import { stackTargetIds } from '../board/stackEntries'
import type { FeedbackPrompt } from './feedback'
import { stripTargetProgress } from './feedback/progress'

/**
 * TGT-13: one question of the engine that is answered by picking permanents, from its first prompt
 * to its last. The engine asks it once per answer and the prompt is gone between an answer and the
 * next one (PRM-9), so what the piles are drawn from is kept here and not read from the prompt.
 */
export interface TargetPicks {
  question: string
  prompt: FeedbackPrompt
  /** The view the open prompt was asked over: a newer one with no prompt is the end of the question. */
  game: GameView | null
  /** Every copy the question has offered. */
  pool: ReadonlySet<string>
  open: ReadonlySet<string>
  chosen: ReadonlySet<string>
  /** The answer on its way to the server. */
  sent: string | null
  /** Clicks waiting for the next prompt, oldest first (PRM-17: one answer per prompt). */
  queue: readonly string[]
  max: number
  /** Copies something on the stack already points at, which the player can tell from the rest. */
  aimedAt: ReadonlySet<string>
}

const SHARES_AMOUNT = /\bto (?:divide|distribute) \d+ /i

function picksPermanents(feedback: FeedbackPrompt): boolean {
  return feedback.method === 'GAME_TARGET'
    && !feedback.isDefenderPick
    && !feedback.isStartingPlayer
    && !SHARES_AMOUNT.test(feedback.message)
}

function questionOf(feedback: FeedbackPrompt): string {
  return [feedback.gameId, feedback.sourceId ?? feedback.sourceName ?? '', stripTargetProgress(feedback.message)].join('|')
}

function mostOf(feedback: FeedbackPrompt): number {
  const progress = feedback.progress
  if (!progress) return 1
  if (progress.max != null) return progress.max
  return progress.remaining != null ? progress.selected + progress.remaining : Infinity
}

function toggled(ids: ReadonlySet<string>, id: string | null): ReadonlySet<string> {
  if (id === null) return ids
  const next = new Set(ids)
  if (!next.delete(id)) next.add(id)
  return next
}

function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id))
}

export function advanceTargetPicks(picks: TargetPicks | null, feedback: FeedbackPrompt | null, game: GameView | null): TargetPicks | null {
  if (!feedback) return picks && picks.game === game ? picks : null
  if (!picksPermanents(feedback)) return null
  if (picks?.prompt === feedback) return picks.sent !== null || picks.game === game ? picks : { ...picks, game }
  const open = new Set(feedback.options.map((option) => option.id))
  const chosen = new Set(feedback.chosenTargets ?? [])
  const question = questionOf(feedback)
  const asked = { question, prompt: feedback, game, open, chosen, sent: null, max: mostOf(feedback) }
  if (picks?.question !== question) {
    const aimedAt = new Set(Object.values(game?.stack ?? {}).flatMap((object) => stackTargetIds(object)).filter((id) => !chosen.has(id)))
    return { ...asked, pool: new Set([...open, ...chosen]), queue: [], aimedAt }
  }
  // A server that did not do what was asked of it ends the clicks that counted on it.
  const agreed = sameIds(toggled(picks.chosen, picks.sent), chosen)
  return {
    ...asked,
    pool: new Set([...picks.pool, ...open, ...chosen]),
    queue: agreed ? picks.queue.filter((id) => open.has(id) || chosen.has(id)) : [],
    aimedAt: picks.aimedAt,
  }
}

/** The chosen copies as the player has left them, with the clicks the server has not confirmed yet. */
export function chosenPicks(picks: TargetPicks): ReadonlySet<string> {
  return picks.queue.reduce(toggled, toggled(picks.chosen, picks.sent))
}

function click(picks: TargetPicks, id: string): TargetPicks {
  const queue = picks.queue.includes(id) ? picks.queue.filter((waiting) => waiting !== id) : [...picks.queue, id]
  return { ...picks, queue }
}

/** One more copy out of a pile: the first of its `ids` that can still be picked. */
export function pickOneOf(picks: TargetPicks, ids: readonly string[]): TargetPicks {
  const chosen = chosenPicks(picks)
  if (chosen.size >= picks.max) return picks
  const id = ids.find((candidate) => !chosen.has(candidate) && (picks.open.has(candidate) || picks.chosen.has(candidate)))
  return id === undefined ? picks : click(picks, id)
}

export function returnOneOf(picks: TargetPicks, ids: readonly string[]): TargetPicks {
  const chosen = chosenPicks(picks)
  const id = [...ids].reverse().find((candidate) => chosen.has(candidate))
  return id === undefined ? picks : click(picks, id)
}

/** The click the open prompt takes now, if it has not been answered. */
export function nextAnswer(picks: TargetPicks | null, feedback: FeedbackPrompt | null): string | null {
  return picks && picks.prompt === feedback && picks.sent === null ? picks.queue[0] ?? null : null
}

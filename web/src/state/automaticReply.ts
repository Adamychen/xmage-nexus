import * as cmds from '../net/commands'
import type { GameView } from '../net/types'
import { parseFeedback } from '../game/feedback'
import type { FeedbackPrompt } from '../game/feedback'
import { findAutoAnswer } from '../game/autoAnswers'
import { findChoiceMemory } from '../game/choiceMemory'
import { isMulliganAsk, isStartingPlayerMessage, isVotingAsk } from '../game/feedback/detect'
import { decideStop } from '../game/stopPolicy'
import { isControllingPriority } from './control'
import { holdsOwnPlay } from './ownPlay'
import { targetFirstId } from './gameUtils'
import type { AppState } from './state'

type Settings = AppState['settings']

export type AutomaticReply =
  | { kind: 'uuid' | 'string'; value: string }
  | { kind: 'boolean'; value: boolean }

export function sendAutomaticReply(reply: AutomaticReply, gameId: string): void {
  if (reply.kind === 'boolean') void cmds.sendPlayerBoolean(reply.value, gameId)
  else if (reply.kind === 'uuid') void cmds.sendPlayerUUID(reply.value, gameId)
  else void cmds.sendPlayerString(reply.value, gameId)
}

export function startingPlayerReply(data: unknown, view: GameView | null, settings: Settings): AutomaticReply | null {
  const message = (data as { message?: string } | null)?.message ?? ''
  const isSpectator = !(view?.players ?? []).some((p) => p.controlled)
  if (!(settings.autoStartingPlayer || isSpectator) || !/starting player/i.test(message)) return null
  const first = targetFirstId(data)
  return first ? { kind: 'uuid', value: first } : null
}

export function rememberedAnswerReply(data: unknown, settings: Settings): AutomaticReply | null {
  const d = data as { question?: string; message?: string; options?: unknown } | null
  const question = d?.question ?? d?.message ?? ''
  if (isMulliganAsk(question) || isVotingAsk(question) || isStartingPlayerMessage(question)) return null
  const opts = d?.options && typeof d.options === 'object' && !Array.isArray(d.options) ? d.options as Record<string, unknown> : null
  const key = typeof opts?.autoAnswerMessage === 'string' ? opts.autoAnswerMessage : undefined
  const rule = findAutoAnswer(settings.autoAnswers ?? [], question, key)
  return rule ? { kind: 'boolean', value: rule.answer } : null
}

export function rememberedChoiceReply(feedback: FeedbackPrompt, settings: Settings): { kind: 'string'; value: string } | null {
  if (feedback.mode !== 'string' || !feedback.choiceSpecial) return null
  const rule = findChoiceMemory(settings.choiceMemory ?? [], feedback.message)
  if (!rule || !feedback.options.some((opt) => opt.value === rule.value)) return null
  return { kind: 'string', value: rule.value }
}

export function priorityWindowStop(gameId: string, view: GameView, settings: Settings): 'controlled-priority' | 'phase-stop' | 'own-play' | null {
  if (isControllingPriority(view)) return 'controlled-priority'
  if (decideStop(view, settings.phaseStops).action === 'stop') return 'phase-stop'
  return holdsOwnPlay(gameId, view, settings.holdPriority) ? 'own-play' : null
}

/** What the player's own settings answer to a prompt, or null when it needs the player. */
export function automaticReply(
  method: string,
  gameId: string,
  data: unknown,
  view: GameView | null,
  settings: Settings,
): AutomaticReply | null {
  if (method === 'GAME_TARGET') return startingPlayerReply(data, view, settings)
  if (method === 'GAME_ASK') return rememberedAnswerReply(data, settings)
  const feedback = parseFeedback(method, gameId, data)
  if (method !== 'GAME_SELECT') return feedback ? rememberedChoiceReply(feedback, settings) : null
  const myPriority = view?.players?.some((p) => p.controlled && p.hasPriority)
  if (feedback || !view || !myPriority || !settings.smartStops) return null
  return priorityWindowStop(gameId, view, settings) ? null : { kind: 'boolean', value: false }
}

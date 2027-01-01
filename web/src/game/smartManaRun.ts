import type { GameView } from '../net/types'
import { getState } from '../state/state'
import type { FeedbackPrompt } from './feedback'
import { parseRemainingManaCost } from './manaCost'
import type { PoolKey } from './manaPayment'
import { nextSmartManaAction, type ManaAction, type OpenedFilter } from './smartManaPayment'

/**
 * MNA-7: what smart payment remembers from one mana prompt to the next. It lives outside the mana
 * bar because the bar goes away while the engine asks something else (the color of a City of Brass)
 * and the payment is still the same one when it comes back.
 */
interface Step {
  symbols: string
  units: number
  action: ManaAction
  floating: number
}

interface Run {
  /** The player has stepped in, or there was nothing the solver could do. */
  byHand: boolean
  /** The last answer given for each thing being paid: the spell, and a Signet tapped for it. */
  steps: Map<string, Step | null>
  handled: FeedbackPrompt | null
  opened: Map<string, OpenedFilter>
  prepaid: number
  /** The last time the engine gave priority: once it does, the payment before it is over. */
  priority: GameView | null
}

const newRun = (): Run => ({ byHand: false, steps: new Map(), handled: null, opened: new Map(), prepaid: 0, priority: getState().priorityRequest })
let run: Run | null = null

/** Forgets the payment, whatever state it was in. */
export function endSmartPayment(): void {
  run = null
}

/** The player tapped a source, spent floating mana or asked for a special payment. */
export function payByHand(): void {
  run ??= newRun()
  run.byHand = true
}

const floatingOf = (pool: Record<PoolKey, number>) => Object.values(pool).reduce((sum, n) => sum + n, 0)

const ownPermanent = (game: GameView, id: string) => (game.players ?? []).find((p) => p.controlled)?.battlefield?.[id]

/** Whether the prompt asks for the cost of a mana ability, as a Signet does in the middle of a payment. */
const asksForManaAbility = (game: GameView, payee: string) =>
  (ownPermanent(game, payee)?.rules ?? []).some((r) => /^\{[^T}]+\}.*\{T\}[^:]*:\s*Add\s/i.test(r))

/** Whether our last answer paid for something although the cost reads the same: half of a {2/W}, or
 *  one attack tax after another. */
function lastAnswerPaid(step: Step, game: GameView, floating: number): boolean {
  if (step.action.kind === 'payPool') return floating < step.floating
  const { id } = step.action
  const source = ownPermanent(game, id)
  return (!source || source.tapped === true) && floating <= step.floating
}

/** The answer to `prompt`, or null when it is the player's to give. */
export function nextPaymentStep(prompt: FeedbackPrompt, game: GameView, pool: Record<PoolKey, number>): ManaAction | null {
  if (run?.priority !== getState().priorityRequest) run = null
  if (run?.handled === prompt) return null
  const payee = prompt.sourceId ?? ''
  if (run && run.steps.size > 0 && !run.steps.has(payee) && !asksForManaAbility(game, payee)) run = null
  run ??= newRun()
  const previous = run.steps.get(payee)
  if (!run.steps.has(payee)) run.steps.set(payee, null)
  if (run.byHand) return null

  const cost = parseRemainingManaCost(prompt.message)
  const symbols = (prompt.message.match(/\{[^}]+\}/g) ?? []).join('')
  const units = cost.generic + cost.pips.length
  const floating = floatingOf(pool)
  if (previous && units >= previous.units && !lastAnswerPaid(previous, game, floating)) {
    payByHand()
    return null
  }
  run.prepaid = previous?.symbols === symbols && cost.pips.some((p) => p.orGeneric) ? run.prepaid + 1 : 0
  const opened = run.opened.get(payee)
  const action = nextSmartManaAction(game, prompt.message, pool, { sourceId: prompt.sourceId, opened, prepaid: run.prepaid })
  if (!action || (action.kind === 'payPool' && !prompt.playerId)) {
    payByHand()
    return null
  }
  run.handled = prompt
  run.steps.set(payee, { symbols, units, action, floating })
  if (action.kind === 'tapPermanent' && action.opens) run.opened.set(action.id, action.opens)
  return action
}

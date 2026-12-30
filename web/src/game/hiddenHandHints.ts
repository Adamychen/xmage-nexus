import type { CardView, GameView } from '../net/types'

/** The mark the engine writes in `rules` between the text of a card and its hints. */
export const HINT_START = /<hintstart\s*\/?>/i
/**
 * The engine sends these to everyone who sees the card. "Land cards in your hand" tells what the cards
 * are; "cards in your hand" (`CardsInControllerHandCount.ANY`) only how many, which is public (CR 402.3).
 */
export const HIDDEN_ZONE = /^(?!cards? in your hand\b).*\bin your (?:hand|sideboard)\b/i
const RULES = ['rules', 'leftSplitRules', 'rightSplitRules'] as const

function withoutHiddenHints(lines: string[]): string[] {
  const start = lines.findIndex((line) => HINT_START.test(line))
  if (start < 0) return lines
  const kept = lines.filter((line, i) => i <= start || !HIDDEN_ZONE.test(line))
  return kept.length > start + 1 ? kept : kept.slice(0, start)
}

/** The cards that are the viewer's by the zone they are in: outside the table a card has no controller, and its owner counts (CR 108.4a). */
function ownCardIds({ myHand, players }: GameView): Set<string> {
  const me = players?.find((p) => p.controlled)
  if (!me) return new Set()
  const zones = [myHand, me.battlefield, me.graveyard, me.exile, me.sideboard, me.helperCards]
  const loose = [me.topCard, ...(me.commandList ?? [])] as (CardView | null)[]
  return new Set([...zones.flatMap((zone) => Object.keys(zone ?? {})), ...loose.flatMap((card) => card?.id ?? [])])
}

/**
 * CRD-22: takes out of every card in `data`, in place, what it counts in a hand or a sideboard that is
 * not the viewer's. It is done where the data comes in, so no place that prints a card can forget it.
 * A card that nothing says is the viewer's is taken for somebody else's.
 */
export function hideHandHints<T>(data: T, game: GameView | null | undefined): T {
  if (!game) return data
  const me = game.players?.find((p) => p.controlled)
  const own = ownCardIds(game)
  const visit = (node: unknown, inherited: boolean): void => {
    if (!node || typeof node !== 'object') return
    const card = node as CardView
    const mine = card.controllerId
      ? card.controllerId === me?.playerId
      : card.controllerName
        ? card.controllerName === me?.name
        : inherited || own.has(card.id ?? '')
    if (!mine) {
      for (const key of RULES) if (Array.isArray(card[key])) card[key] = withoutHiddenHints(card[key])
    }
    for (const value of Object.values(node)) visit(value, mine)
  }
  visit(data, false)
  return data
}

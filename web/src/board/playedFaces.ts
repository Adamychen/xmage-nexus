import type { CardView, GameView } from '../net/types'
import { isAbilityCard } from '../cards/cardImages'
import { castFromCommand } from './commandFx'
import { isCopyCard } from './stackEntries'
import { castCard, isStackReplacement, stackDepartures } from './stackLinks'

/** FX-21: how long a card just played may wait face down for its picture before its text is shown. */
export const READ_BY_MS = 800
/** How long after a permanent appeared its flight may still be about to start. */
const ENTRY_WINDOW_MS = 400

export interface PlayedCard {
  at: number
  /** It came from a hand or a library this player does not see. */
  hidden: boolean
}

let played = new Map<string, PlayedCard>()

const isMine = (game: GameView, card: CardView): boolean => {
  const id = card.controllerId ?? card.sourceCard?.controllerId
  const name = card.controllerName ?? card.sourceCard?.controllerName
  const owner = (game.players ?? []).find((p) => (id ? p.playerId === id : p.name === name))
  return owner?.controlled === true
}

function castUnseen(id: string, spell: CardView, prev: GameView, next: GameView): boolean {
  return !isMine(prev, spell) && spell.isAbility !== true && !isAbilityCard(spell) && !isCopyCard(spell)
    && !castCard(id, spell, prev, next) && !castFromCommand(spell, id, prev, next)
}

/** Every card that was face up somewhere on the table. */
function inView(game: GameView): Set<string> {
  return new Set((game.players ?? []).flatMap((p) => [
    ...Object.keys(p.battlefield ?? {}), ...Object.keys(p.graveyard ?? {}), ...Object.keys(p.exile ?? {}),
    ...(p.commandList ?? []).map((c) => String((c as { id?: string }).id)),
  ]).concat(Object.keys(game.myHand ?? {})))
}

/**
 * FX-21: read while the update renders, before anything draws it: the cards played in this update,
 * when, and whether they were hidden until now. A face-down card is left out: it is only a back.
 */
export function primePlayedFaces(prev: GameView | null | undefined, next: GameView | null | undefined): void {
  if (!prev || !next) return
  const at = Date.now()
  const mark = (id: string, card: CardView, hidden: boolean) => {
    if (card.faceDown === true) played.delete(id)
    else played.set(id, { at, hidden })
  }
  const prevStack = prev.stack ?? {}
  if (!isStackReplacement(prevStack, next.stack ?? {})) {
    for (const [id, spell] of Object.entries(next.stack ?? {})) {
      if (!(id in prevStack)) mark(id, spell, castUnseen(id, spell, prev, next))
    }
  }
  const seen = inView(prev)
  const resolved = new Set<string>()
  for (const { cardId, playerId, zone } of stackDepartures(prev, next).values()) {
    const card = next.players?.find((p) => p.playerId === playerId)?.[zone]?.[cardId]
    resolved.add(cardId)
    if (card) mark(cardId, card, false)
  }
  for (const player of next.players ?? []) {
    const before = prev.players?.find((p) => p.playerId === player.playerId)
    if (!before) continue
    for (const [id, card] of Object.entries(player.battlefield ?? {})) {
      if (id in (before.battlefield ?? {}) || resolved.has(id) || card.isToken === true) continue
      mark(id, card, player.controlled !== true && !seen.has(id) && !(id in prevStack))
    }
  }
}

export function playedCard(id: string | null | undefined): PlayedCard | null {
  return id ? played.get(id) ?? null : null
}

/** Whether the board is about to fly this permanent in, so its place waits empty for it. */
export function entryFlightPending(id: string): boolean {
  const card = played.get(id)
  return card !== undefined && Date.now() - card.at <= ENTRY_WINDOW_MS
}

export function clearPlayedFaces(): void {
  played = new Map()
}

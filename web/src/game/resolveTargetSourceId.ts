import type { GameView } from '../net/types'

export function resolveTargetSourceId(game: GameView, sourceName: string | undefined, sourceId?: string): string | undefined {
  if (!sourceName) return undefined
  for (const [key, card] of Object.entries(game.stack ?? {})) {
    if (
      card.name === sourceName ||
      card.displayName === sourceName ||
      (card.rules && card.rules[0]?.includes(sourceName))
    ) {
      return card.id ?? card.parentId ?? key
    }
  }
  if (sourceId && (game.players ?? []).some((player) => player.battlefield?.[sourceId])) return sourceId
  for (const player of game.players ?? []) {
    for (const [permId, perm] of Object.entries(player.battlefield ?? {})) {
      if (perm.name === sourceName || perm.displayName === sourceName) {
        return perm.id ?? perm.parentId ?? permId
      }
    }
  }
  for (const [handId, handCard] of Object.entries(game.myHand ?? {})) {
    if (handCard.name === sourceName || handCard.displayName === sourceName) {
      return handCard.id ?? handCard.parentId ?? handId
    }
  }
  return undefined
}

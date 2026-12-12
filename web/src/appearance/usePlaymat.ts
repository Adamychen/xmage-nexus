import { useStore, useSettings } from '../state/store'
import { useCustomPlaymat } from './customPlaymat'
import { CUSTOM_PLAYMAT_ID, effectivePlaymat, type PlaymatId } from './playmats'
import { parseAppearanceToken } from './appearanceToken'

type PlaymatGame =
  | {
      myPlayerId?: string | null
      players?: { playerId: string; controlled?: boolean; userData?: unknown }[]
    }
  | null
  | undefined

/**
 * The mat a player declared in their `UserData` (BRD-72); empty when they declared none, which
 * is every desktop client, every nexus build older than the token, and every custom image.
 */
export function declaredPlaymatOf(game: PlaymatGame, playerId: string | null | undefined): string {
  if (!playerId) return ''
  const player = game?.players?.find((p) => p.playerId === playerId)
  const raw = (player?.userData as { userIdStr?: unknown } | undefined)?.userIdStr
  return parseAppearanceToken(raw).playmatId ?? ''
}

/**
 * The mat drawn inside one seat: my own choice on my own board, on another seat the mat that
 * player declared, and `null` for a seat that declared nothing, which is drawn in that seat's
 * own colour and never left empty.
 */
export function resolvePlaymatFor(
  seatId: string | null | undefined,
  myPlayerId: string | null | undefined,
  playmatId: PlaymatId,
  customImageUrl: string | null,
  declaredPlaymatId = '',
): PlaymatId | null {
  const mine = !!seatId && !!myPlayerId && seatId === myPlayerId
  if (mine) return effectivePlaymat(playmatId, customImageUrl)
  return declaredPlaymatId ? (declaredPlaymatId as PlaymatId) : null
}

export function usePlaymatFor(seatId: string | null | undefined): PlaymatId | null {
  const { playmatId } = useSettings()
  const custom = useCustomPlaymat()
  const myPlayerId = useStore((s) => s.game?.myPlayerId ?? s.game?.players?.find((p) => p.controlled)?.playerId)
  // A catalogue id, not the player: the selector has to return the same value across frames or
  // every seat re-renders with each game view.
  const declared = useStore((s) =>
    seatId && seatId !== myPlayerId ? declaredPlaymatOf(s.game, seatId) : '',
  )
  return resolvePlaymatFor(seatId, myPlayerId, playmatId, custom, declared)
}

export { CUSTOM_PLAYMAT_ID }

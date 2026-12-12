import { useMemo } from 'react'
import type { PlayerView } from '../net/types'
import { useStore } from '../state/store'
import { useCustomPlaymat } from './customPlaymat'
import { identityColorsFor, playmatVars } from './playmatIdentity'
import { CUSTOM_PLAYMAT_ID, usePlaymatFor } from './usePlaymat'
import './playmats.css'

/**
 * BRD-72: the mat of the seat's own owner, drawn inside that seat.
 *
 * One layer per seat and no layer over the table, so the same component serves every layout and
 * the copies in the side panel. A seat whose mat this client cannot draw gets no `data-playmat`
 * at all, which is the neutral surface in that seat's colour.
 */
export default function ZonePlaymat({ player }: { player: PlayerView | undefined }) {
  const seatId = player?.playerId
  const custom = useCustomPlaymat()
  const game = useStore((s) => s.game)
  const id = usePlaymatFor(seatId)
  const vars = useMemo(() => {
    if (id === CUSTOM_PLAYMAT_ID && custom) return { '--mat-img': `url("${custom}")` } as React.CSSProperties
    // The colours are the seat owner's own commanders, not the reader's (BRD-72).
    if (id === 'identity') return playmatVars(identityColorsFor(game, seatId)) as React.CSSProperties
    return undefined
  }, [id, custom, game, seatId])
  return (
    <div
      className="playmat-layer zone-playmat"
      {...(id ? { 'data-playmat': id } : null)}
      data-testid={`zone-playmat-${seatId ?? 'none'}`}
      style={vars}
      aria-hidden="true"
    />
  )
}

import { useMemo } from 'react'
import type { PlayerView } from '../net/types'
import { useStore } from '../state/store'
import { useSettings } from '../state/store'
import { useCustomPlaymat } from './customPlaymat'
import { effectivePlaymat, normalizePlaymat, type PlaymatId } from './playmats'
import { identityColorsFor, playmatVars } from './playmatIdentity'
import './playmats.css'
import './zonePlaymat.css'

/**
 * PROTOTYPE: the mat of the seat's own owner, drawn inside that seat.
 * The debug override (`globalThis.__zoneMats`) only exists while the design is being reviewed.
 */
export default function ZonePlaymat({ player }: { player: PlayerView | undefined }) {
  const settings = useSettings()
  const custom = useCustomPlaymat()
  const game = useStore((s) => s.game)
  const override = (globalThis as unknown as { __zoneMats?: Record<string, string> }).__zoneMats
  const own = player?.controlled === true
  const declared = override?.[player?.playerId ?? '']
  const id: PlaymatId = declared === 'neutral'
    ? 'neutral' as PlaymatId
    : declared
    ? normalizePlaymat(declared)
    : own
      ? effectivePlaymat(settings.playmatId, custom)
      : 'neutral' as PlaymatId
  const vars = useMemo(() => {
    if (id === 'custom' && custom) return { '--mat-img': `url("${custom}")` } as React.CSSProperties
    if (id === 'identity') return playmatVars(identityColorsFor(game, player?.playerId)) as React.CSSProperties
    return undefined
  }, [id, custom, game, player?.playerId])
  return <div className="playmat-layer zone-playmat" data-playmat={id} data-testid={`zone-playmat-${player?.playerId ?? 'none'}`} style={vars} aria-hidden="true" />
}

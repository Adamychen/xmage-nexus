import './TurnSweep.css'

/**
 * BRD-74: the gold edge of whoever is playing, with a light travelling it. It is drawn over the
 * whole of what reads as that player's place: the mat in the main area, and in the side panel the
 * copy's cell, so the frame closes around the life and the name too.
 */
export function TurnSweep() {
  return (
    <svg className="turn-sweep" aria-hidden="true" focusable="false">
      <rect className="turn-sweep-track" width="100%" height="100%" rx={0} />
      <rect className="turn-sweep-light" width="100%" height="100%" rx={0} pathLength="100" />
    </svg>
  )
}

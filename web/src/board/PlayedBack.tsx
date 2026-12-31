import { getSleeveDef } from '../appearance/sleeves'
import { useSleeveFor } from '../appearance/useSleeve'
import { fxMotionAllowed } from './fx'
import './PlayedBack.css'

/** FX-21: the back a card just played shows until its picture arrives, in its player's sleeve. */
export default function PlayedBack({ playerId, leaving = false }: { playerId: string | null | undefined; leaving?: boolean }) {
  const sleeve = useSleeveFor(playerId)
  return (
    <span
      className={`played-back${!leaving ? '' : fxMotionAllowed() ? ' face-turn-out' : ' face-fade-out'}`}
      style={{ background: sleeve.css ?? getSleeveDef('wood').css }}
      data-sleeve-id={sleeve.id}
      data-played-back
      aria-hidden="true"
    >
      {sleeve.imageUrl
        ? <img src={sleeve.imageUrl} alt="" draggable={false} />
        : <span className="played-back-emblem" style={{ color: sleeve.accent }}>{sleeve.emblem}</span>}
    </span>
  )
}

import type { RoomDoors } from '../game/rooms'
import Icon from '../ui/Icon'
import '../cards/sidewaysCard.css'

/** BRD-83: the locked halves of a Room drawn from its printed image, lying down. */
export default function RoomLocks({ doors }: { doors: RoomDoors }) {
  return (['left', 'right'] as const).filter((side) => !doors[side]).map((side) => (
    <span key={side} className={`room-lock is-${side}`} data-room-lock={side} aria-hidden="true">
      <span className="room-lock-mark"><Icon name="lock" size="100%" /></span>
    </span>
  ))
}

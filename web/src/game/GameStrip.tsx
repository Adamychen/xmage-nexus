import type { ReactNode } from 'react'
import './GameStrip.css'

interface GameStripProps {
  left: ReactNode
  center: ReactNode
  right: ReactNode
}

export default function GameStrip({ left, center, right }: GameStripProps) {
  return (
    <div className="game-strip" data-testid="game-strip">
      <div className="game-strip-left">{left}</div>
      <div className="game-strip-center">{center}</div>
      <div className="game-strip-right">{right}</div>
    </div>
  )
}

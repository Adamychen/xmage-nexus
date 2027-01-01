import { useEffect, useReducer, useState } from 'react'
import { fxMotionAllowed, fxMotionDuration, fxOpacityDuration } from './fx'
import { playedCard, READ_BY_MS } from './playedFaces'

const TURN_MS = 260
const FADE_MS = 150

export type Face = 'picture' | 'text' | 'back'

export interface PlayedFace {
  /** The card was played in this game: it is drawn by the rule of FX-21. */
  played: boolean
  face: Face
  /** The face it is leaving, while the change lasts. */
  from: 'back' | 'text' | null
  /** Class of the face coming in, with its leading space. A back that only fades is over it already. */
  comingIn: string
}

/** FX-21: what a card shows while its picture is on its way: its back for a moment, then its text. */
export function usePlayedFace(id: string | null | undefined, hasPicture: boolean, mayWait = true): PlayedFace {
  const card = playedCard(id)
  const [, readNow] = useReducer((n: number) => n + 1, 0)
  const face: Face = hasPicture
    ? 'picture'
    : mayWait && card?.hidden && Date.now() < card.at + READ_BY_MS ? 'back' : 'text'

  useEffect(() => {
    if (face !== 'back' || !card) return
    const limit = setTimeout(readNow, card.at + READ_BY_MS - Date.now() + 1)
    return () => clearTimeout(limit)
  }, [face, card])

  const [shown, setShown] = useState<{ face: Face; from: PlayedFace['from'] }>({ face, from: null })
  if (shown.face !== face) {
    setShown({ face, from: card && face !== 'back' && shown.face !== 'picture' && fxOpacityDuration(FADE_MS) > 0 ? shown.face : null })
  }
  const turns = shown.from === 'back' && fxMotionAllowed()

  useEffect(() => {
    if (!shown.from) return
    const done = setTimeout(() => setShown((s) => ({ ...s, from: null })), turns ? fxMotionDuration(TURN_MS) : fxOpacityDuration(FADE_MS))
    return () => clearTimeout(done)
  }, [shown, turns])

  return { played: card !== null, face, from: shown.from, comingIn: turns ? ' face-turn-in' : shown.from === 'text' ? ' face-fade-in' : '' }
}

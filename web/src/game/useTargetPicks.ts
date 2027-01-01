import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GameView } from '../net/types'
import { soundManager } from '../audio/soundManager'
import type { TargetPicksControl } from '../board/targetPicksContext'
import { getState } from '../state/store'
import type { FeedbackPrompt } from './feedback'
import { advanceTargetPicks, nextAnswer, pickOneOf, returnOneOf, type TargetPicks } from './targetPicks'
import { useTargetPick } from './useTargetPick'

/**
 * TGT-13: the picks of the open target question. A click on a pile is queued and goes out when the
 * prompt that can take it is open, so clicking faster than the server answers loses nothing.
 */
export function useTargetPicks(
  gameId: string | null,
  feedback: FeedbackPrompt | null,
  game: GameView | null,
  onError: (error?: string) => void,
): { onTargetClick: (id: string) => Promise<void>; control: TargetPicksControl | null } {
  const [held, setHeld] = useState<TargetPicks | null>(null)
  const picks = advanceTargetPicks(held, feedback, game)
  if (picks !== held) setHeld(picks)

  const send = useTargetPick(gameId, (error) => {
    setHeld((p) => p && { ...p, sent: null, queue: [] })
    onError(error)
  })
  const onTargetClick = (id: string) => {
    const open = getState().feedback
    setHeld((p) => (p && p.prompt === open && p.sent === null ? { ...p, sent: id } : p))
    return send(id)
  }

  const sendRef = useRef(send)
  useLayoutEffect(() => {
    sendRef.current = send
  })
  const next = nextAnswer(picks, feedback)
  useEffect(() => {
    if (next === null) return
    setHeld((p) => (p && p.sent === null && p.queue[0] === next ? { ...p, sent: next, queue: p.queue.slice(1) } : p))
    void sendRef.current(next)
  }, [next, feedback])

  const pick = useCallback((ids: readonly string[]) => {
    soundManager.play('tap', 'game')
    setHeld((p) => p && pickOneOf(p, ids))
  }, [])
  const giveBack = useCallback((ids: readonly string[]) => {
    soundManager.play('tap', 'game')
    setHeld((p) => p && returnOneOf(p, ids))
  }, [])
  const control = useMemo(() => picks && { picks, pick, giveBack }, [picks, pick, giveBack])
  return { onTargetClick, control }
}

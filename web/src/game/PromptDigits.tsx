import { useContext, useEffect, useRef } from 'react'
import { LayerContext, anyLayerOpen, isTopLayer } from '../ui/useEscape'
import { SPACE_SHORTCUT_OFF_SELECTOR } from '../ui/clickable'
import { getState } from '../state/state'
import { isRollbackVoteBlocking } from '../state/rollbackVote'
import { getRewind, viewedSnapshot } from './rewind'

const TEXT_ENTRY = 'textarea, select, [contenteditable], input:not([type="checkbox"], [type="radio"], [type="button"])'

function isTextEntry(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  return el.isContentEditable || el.closest(TEXT_ENTRY) !== null
}

interface PromptDigitsProps {
  options: number
  /** Receives the position of the option in its list, from 0. Null while the answer is being sent. */
  onPick: ((index: number) => void) | null
}

/**
 * KEY-7: the digits answer the open question wherever the focus is, because nothing moves it to the
 * options when the question opens and a click on the board takes it away. They stand down where
 * Space does (KEY-3 to KEY-5), and for anything opened on top of the question: a bar on the board
 * gives way to every dialog, and a dialog, which draws this inside itself, to the ones above it.
 */
export default function PromptDigits({ options, onPick }: PromptDigitsProps) {
  const layer = useContext(LayerContext)
  const latest = useRef({ options, onPick })
  useEffect(() => {
    latest.current = { options, onPick }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!/^[1-9]$/.test(e.key) || e.repeat || e.defaultPrevented) return
      if (e.ctrlKey || e.metaKey || e.altKey || isTextEntry(e.target)) return
      const { options: count, onPick: pick } = latest.current
      const index = Number(e.key) - 1
      if (!pick || index >= count) return
      if (layer ? !isTopLayer(layer) : anyLayerOpen()) return
      if (document.querySelector(SPACE_SHORTCUT_OFF_SELECTOR)) return
      // DLG-14: while the question is set aside the board is only being looked at.
      if (document.querySelector('.arena-prompt.is-peek')) return
      if (isRollbackVoteBlocking(getState().rollbackVote) || viewedSnapshot(getRewind())) return
      e.preventDefault()
      pick(index)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [layer])
  return null
}

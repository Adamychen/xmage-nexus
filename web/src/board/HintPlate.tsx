import { useMemo, useRef } from 'react'
import type { CardView } from '../net/types'
import BadgeTip from '../ui/BadgeTip'
import { cardHintValues } from './hintValues'
import { useHintRoom } from './useHintRoom'

export interface HintPlateProps {
  card: Pick<CardView, 'id' | 'name' | 'rules'>
  /** The corner has a number, drawn as a badge or only printed. */
  overStat: boolean
  keywords: number
  compact: boolean
}

/** BRD-82: what a condition of the card counts, on the card. */
export default function HintPlate({ card, overStat, keywords, compact }: HintPlateProps) {
  const { id, name, rules } = card
  const values = useMemo(() => cardHintValues(rules, { name, id }), [rules, name, id])
  const numberRef = useRef<HTMLSpanElement>(null)
  useHintRoom(numberRef, values.length > 0, keywords, compact)
  if (values.length === 0) return null
  const [first, ...others] = values
  return (
    <BadgeTip
      className={`hint-value${overStat ? ' over-stat' : ''}${first.value === 0 ? ' is-zero' : ''}`}
      data-badge-zone="hint"
      tip={{ title: first.text, body: others.map((v) => v.text).join('\n') || undefined }}
    >
      <span className="hint-value-number" ref={numberRef}>{first.value}</span>
    </BadgeTip>
  )
}

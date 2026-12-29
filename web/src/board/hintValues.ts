import { plainEngineText, type TextSubject } from '../utils/textRefs'

/** A number the engine counts for a card, and the words that say what it is. */
export interface HintValue {
  value: number
  text: string
}

interface HintOwner extends TextSubject {
  /** The card is the viewer's, so what it says about a hand is the viewer's own. */
  mine: boolean
}

const HINT_START = /<hintstart\s*\/?>/i
/** `ValueHint` ("Lands you control: 4") and its kin, some with the list behind ("…: 2 (Forest, Island)"). */
const COUNT = /^[^<>]+: (-?\d+)(?: \([^()]*\))?$/
/** A condition that also says whether it holds: "ICON_BADYou control three or more artifacts (current: 2)", "ICON_GOODOpponent graveyard size: 8 (need: 8)". */
const CURRENT = /^ICON_(?:GOOD|BAD)[^<>]+?(?: \(current: (-?\d+)\)|: (-?\d+) \(need: \d+\))$/
/** The class level has its badge on the card and the speed its plaque beside the player. */
const SHOWN_ELSEWHERE = /^(?:class level|your current speed):/i
/** The engine sends these to everyone who sees the card. */
const HIDDEN_ZONE = /\bin your (?:hand|sideboard)\b/i

/**
 * BRD-82: the numbers a card's conditions count right now, in the engine's order. They are read only
 * from the hints, which come in `rules` behind a mark, so a number the card prints is never one.
 */
export function cardHintValues(rules: readonly string[] | null | undefined, { mine, ...subject }: HintOwner): HintValue[] {
  const start = rules?.findIndex((line) => HINT_START.test(line)) ?? -1
  if (!rules || start < 0) return []
  const out: HintValue[] = []
  for (const line of rules.slice(start + 1)) {
    const found = line.startsWith('ICON_') ? CURRENT.exec(line) : COUNT.exec(line)
    if (!found || SHOWN_ELSEWHERE.test(line) || (!mine && HIDDEN_ZONE.test(line))) continue
    const text = plainEngineText(line, subject)
    if (!out.some((v) => v.text === text)) out.push({ value: Number(found[1] ?? found[2]), text })
  }
  return out
}

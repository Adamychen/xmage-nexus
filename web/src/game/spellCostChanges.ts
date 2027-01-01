import type { CardView, PermanentView } from '../net/types'

/** The words that say what a spell is: types, subtypes, supertypes and colors. */
interface SpellWords {
  words: Set<string>
  everyCreatureType: boolean
}

/** MNA-14: a permanent that makes some spells cost more or less generic mana. */
export interface CostChange {
  /** Each alternative is a list of words a spell must have, all of them. */
  subjects: string[][]
  chosenType: string | null
  /** Generic mana it adds; negative when it takes some off. */
  generic: number
}

/** Only the whole sentence is read. "for each", "where X is" or "from your graveyard" are left
 *  out, because the amount or the spells they name are not in the view. */
const CHANGE_RE = /^(?:(.+) )?spells((?: (?:you|your opponents) cast)?(?: of the chosen type)?(?: (?:you|your opponents) cast)?) cost \{(\d+)\} (less|more)(?: to cast)?\.?$/i
const CHOSEN_TYPE_RE = /^Chosen type: (.+)$/i

/** "Red creature", "Time Lord". More words are a condition ("As long as it's your turn, ..."). */
const MAX_SUBJECT_WORDS = 2

const wordsOf = (text: string) => text.toLowerCase().split(/[^a-z]+/).filter(Boolean)
const plain = (rule: string) => rule.replace(/<[^>]*>/g, '').trim()

function spellWords(card: CardView, typeLine?: string): SpellWords {
  const types: string[] = typeLine ? [typeLine] : [...(card.cardTypes ?? []), ...(card.superTypes ?? []), ...((card.subTypes ?? []) as string[])]
  const colors = Object.entries(card.color ?? {}).filter(([, has]) => has === true).map(([name]) => name)
  const words = new Set([...types, ...colors].flatMap(wordsOf))
  if (colors.length === 0) words.add('colorless')
  if (colors.length > 1) words.add('multicolored')
  return { words, everyCreatureType: (card.rules ?? []).some((r) => /^changeling\b/i.test(plain(r))) }
}

/** What the permanents on the table do to the cost of the spells of one player. `mine` says who
 *  controls each of them. */
export function readCostChanges(permanents: { perm: PermanentView; mine: boolean }[]): CostChange[] {
  return permanents.flatMap(({ perm, mine }) => {
    if (perm.phasedIn === false) return []
    const rules = (perm.rules ?? []).map(plain)
    const chosen = rules.map((r) => CHOSEN_TYPE_RE.exec(r)?.[1]).find(Boolean)
    return rules.flatMap((rule): CostChange[] => {
      const m = CHANGE_RE.exec(rule)
      if (!m) return []
      const [, subject = '', whose, amount, direction] = m
      if (/you cast/i.test(whose) ? !mine : /opponents cast/i.test(whose) && mine) return []
      const ofChosenType = /chosen type/i.test(whose)
      if (ofChosenType && !chosen) return []
      const subjects = subject.replace(/\bspells\b/gi, '').split(/\s*,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+/i).map((s) => s.toLowerCase().trim().split(/\s+/).filter(Boolean))
      if (subject && subjects.some((s) => s.length === 0 || s.length > MAX_SUBJECT_WORDS)) return []
      return [{ subjects, chosenType: ofChosenType ? chosen! : null, generic: direction.toLowerCase() === 'less' ? -Number(amount) : Number(amount) }]
    })
  })
}

/** The generic mana those permanents leave in a cost that asks for `generic`. `typeLine` is the one
 *  of a half of a card, whose types are not those of the card. */
export function genericAfterChanges(generic: number, card: CardView, changes: CostChange[], typeLine?: string): number {
  if (changes.length === 0) return generic
  const { words, everyCreatureType } = spellWords(card, typeLine)
  const has = (word: string) => (word.startsWith('non') ? !words.has(word.slice(3)) : words.has(word))
  const applies = ({ subjects, chosenType }: CostChange) =>
    subjects.some((subject) => subject.every(has)) && (!chosenType || everyCreatureType || wordsOf(chosenType).every(has))
  return Math.max(0, changes.filter(applies).reduce((sum, c) => sum + c.generic, generic))
}

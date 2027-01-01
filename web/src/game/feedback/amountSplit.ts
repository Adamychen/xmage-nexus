import type { CardView, GameView, PermanentView } from '../../net/types'
import { counterName } from '../../board/counterName'
import { plainEngineText } from '../../utils/textRefs'
import type { FeedbackItem, JsonRecord } from './types'

/**
 * CMB-8: what the server asks to share out (`GAME_GET_MULTI_AMOUNT`). The engine says it in
 * `options.title` and `options.header`: the constants of `MultiAmountType` and the three combat
 * texts of `CombatGroup`. Anything else is `other` and keeps the server's own words.
 */
export type SplitKind =
  | 'combat' | 'combat-trample' | 'combat-blocker'
  | 'damage' | 'mana' | 'counters' | 'move-counters' | 'remove-counters' | 'lands'
  | 'other'

export interface AmountSplit {
  kind: SplitKind
  title?: string
  header?: string
  /** The creature whose damage is shared out. Face down it has no id. */
  source?: { id?: string; name: string; pt: string }
  /** What the counters are removed from. */
  from?: string
}

const OBJECT_ID = /object_id='([0-9a-fA-F-]{36})'/
const COMBAT_HEADER = /^Assign combat damage among creatures (blocking|blocked by) (.+), P\/T: (-?\d+\/-?\d+)( \(Unassigned damage tramples through\))?$/
const REMOVE_HEADER = /^Remove counters(?: \(from (.+)\))?$/

const KNOWN: Record<string, SplitKind> = {
  'Add mana|Distribute mana among colors': 'mana',
  'Assign damage|Assign damage among targets': 'damage',
  'Add +1/+1 counters|Distribute +1/+1 counters among creatures': 'counters',
  'Choose counters|Move counters': 'move-counters',
  'Choose lands|Add lands to your battlefield': 'lands',
}

export function objectIdIn(text: string): string | undefined {
  return OBJECT_ID.exec(text)?.[1]
}

export function parseAmountSplit(options: JsonRecord): AmountSplit {
  const title = typeof options.title === 'string' ? options.title : undefined
  const header = typeof options.header === 'string' ? options.header : undefined
  const combat = header ? COMBAT_HEADER.exec(header) : null
  if (combat) {
    const [, side, who, pt, tramples] = combat
    return {
      kind: side === 'blocked by' ? 'combat-blocker' : tramples ? 'combat-trample' : 'combat',
      title,
      header,
      source: { id: objectIdIn(who), name: plainEngineText(who), pt },
    }
  }
  const remove = title === 'Choose counters' && header ? REMOVE_HEADER.exec(header) : null
  if (remove) return { kind: 'remove-counters', title, header, from: remove[1] ? plainEngineText(remove[1]) : undefined }
  return { kind: KNOWN[`${title}|${header}`] ?? 'other', title, header }
}

export function isCombatSplit(kind: SplitKind): boolean {
  return kind === 'combat' || kind === 'combat-trample' || kind === 'combat-blocker'
}

export interface SplitRow {
  item: FeedbackItem
  /** The name as a player reads it; the raw text when it is not one the client knows how to read. */
  name: string
  /** Names with no card to say them: the engine's own words for them, to be translated. */
  nameless?: 'face-down' | 'no-name'
  cardId?: string
  card: PermanentView | null
  power?: number
  toughness?: number
  marked: number
  life?: number
  mana?: string
  /** How many of that counter there are. */
  available?: number
  /** Which one of the rows with the same name this is, when there are several. */
  copy?: { index: number; count: number }
  /** Damage that is lethal for it, only when it is certain. */
  lethal?: number
}

const CREATURE_ROW = /^(.*), P\/T: (-?\d+)\/(-?\d+)$/s
const PLAYER_ROW = /^(.*), life: (-?\d+)$/s
const COUNTER_ROW = /^(.+) \((\d+)\)$/

interface CombatSide {
  cards: Array<[string, PermanentView]>
  defender?: string
}

function cardsOf(field: unknown): Array<[string, PermanentView]> {
  return field && typeof field === 'object' && !Array.isArray(field) ? Object.entries(field as Record<string, PermanentView>) : []
}

/** The creatures the damage goes to, as the combat of the view has them. */
function combatSide(split: AmountSplit, items: FeedbackItem[], game: GameView | null): CombatSide | null {
  const named = items.flatMap((item) => (item.objectId ? [item.objectId] : []))
  const groups = ((game?.combat ?? []) as unknown as JsonRecord[]).map((group) => ({
    attackers: cardsOf(group.attackers),
    blockers: cardsOf(group.blockers),
    defender: typeof group.defenderName === 'string' && group.defenderName ? group.defenderName : undefined,
  }))
  const has = (cards: Array<[string, unknown]>, id: string) => cards.some(([key]) => key === id)
  const sourceId = split.source?.id
  if (split.kind === 'combat-blocker') {
    if (!sourceId) return null
    return { cards: groups.filter((g) => has(g.blockers, sourceId)).flatMap((g) => g.attackers) }
  }
  const matches = groups.filter((g) =>
    sourceId ? has(g.attackers, sourceId) : g.blockers.length === items.length && named.every((id) => has(g.blockers, id)))
  return matches.length === 1 ? { cards: matches[0].blockers, defender: matches[0].defender } : null
}

function findOnBattlefield(game: GameView | null, id: string | undefined): PermanentView | null {
  if (!id) return null
  for (const player of game?.players ?? []) {
    const found = player.battlefield?.[id]
    if (found) return found
  }
  return null
}

export function splitDefender(split: AmountSplit, items: FeedbackItem[], game: GameView | null): string | undefined {
  return split.kind === 'combat-trample' ? combatSide(split, items, game)?.defender : undefined
}

export function splitRows(split: AmountSplit, items: FeedbackItem[], max: number, game: GameView | null): SplitRow[] {
  const combat = isCombatSplit(split.kind)
  const side = combat ? combatSide(split, items, game)?.cards ?? [] : []
  // A face-down creature is named without its id, but the rows come in the order of the combat
  // group: its place gives it away as long as every creature that is named sits in its own.
  const inOrder = side.length === items.length && items.every((item, i) => !item.objectId || item.objectId === side[i][0])

  const rows = items.map((item, i): SplitRow => {
    const cardId = item.objectId ?? (inOrder ? side[i][0] : undefined)
    const card = findOnBattlefield(game, cardId) ?? (inOrder ? side[i][1] : null)
    const row: SplitRow = { item, name: plainEngineText(item.label), cardId, card, marked: Number(card?.damage ?? 0) }
    if (split.kind === 'mana' && /^[WUBRGC]$/.test(item.label)) return { ...row, mana: item.label }
    if (split.kind === 'move-counters' || split.kind === 'remove-counters') {
      const counter = COUNTER_ROW.exec(item.label)
      return { ...row, name: counterName(counter?.[1] ?? item.label), available: counter ? Number(counter[2]) : undefined }
    }
    const creature = CREATURE_ROW.exec(item.label)
    if (creature) {
      const name = plainEngineText(creature[1])
      const nameless = name === 'face down creature' ? 'face-down' : name === 'a creature without name' ? 'no-name' : undefined
      const shown = !nameless && card && !card.faceDown ? card.displayName || name : name
      return { ...row, name: shown, nameless, power: Number(creature[2]), toughness: Number(creature[3]) }
    }
    const player = PLAYER_ROW.exec(item.label)
    return player ? { ...row, name: plainEngineText(player[1]), life: Number(player[2]) } : row
  })

  const counts = new Map<string, number>()
  for (const row of rows) counts.set(row.name, (counts.get(row.name) ?? 0) + 1)
  const seen = new Map<string, number>()
  for (const row of rows) {
    const count = counts.get(row.name) ?? 1
    if (count < 2) continue
    const index = (seen.get(row.name) ?? 0) + 1
    seen.set(row.name, index)
    row.copy = { index, count }
  }

  if (combat) {
    const lethal = lethalDamage(rows, max, split.kind === 'combat-trample')
    rows.forEach((row, i) => { row.lethal = lethal[i] })
  }
  return rows
}

function hasType(card: CardView, type: string): boolean {
  return (card.cardTypes ?? []).some((t) => String(t).toUpperCase() === type)
}

/** `PermanentImpl.getLethalDamage`, for one guess of the two things the view does not say. */
function lethalGuess(row: SplitRow, byPower: boolean, deathtouch: boolean): number {
  const card = row.card as PermanentView
  let lethal = Math.max(Number(byPower ? row.power : row.toughness) - row.marked, 0)
  if (deathtouch) lethal = Math.min(1, lethal)
  if (hasType(card, 'PLANESWALKER')) lethal = Math.min(lethal, Number(card.loyalty ?? 0))
  if (hasType(card, 'BATTLE')) lethal = Math.min(lethal, Number(card.defense ?? 0))
  return lethal
}

/** The split `CombatGroup` proposes: lethal to each in turn and, without trample, the rest to the first. */
function engineSplit(lethal: number[], damage: number, trample: boolean): number[] {
  let remaining = damage
  const split = lethal.map((need) => {
    const given = Math.min(remaining, need)
    remaining -= given
    return given
  })
  if (!trample) split[0] += remaining
  return split
}

/**
 * Lethal damage per row, or undefined where it is not certain. The server never says it, and the
 * view does not tell whether the damage has deathtouch or is measured by power (Zilortha), so every
 * combination is tried: the ones that would not have proposed the split the server sent are out, and
 * a number stands only when those left agree on it. With none left, a proposal the damage did not
 * run out on is itself the lethal damage.
 */
function lethalDamage(rows: SplitRow[], damage: number, trample: boolean): Array<number | undefined> {
  const proposed = rows.map((row) => row.item.defaultValue ?? row.item.min)
  const guesses = rows.every((row) => row.card && row.power !== undefined)
    ? [false, true]
        .flatMap((byPower) => [false, true].map((deathtouch) => rows.map((row) => lethalGuess(row, byPower, deathtouch))))
        .filter((guess) => engineSplit(guess, damage, trample).every((given, i) => given === proposed[i]))
    : []
  if (guesses.length > 0) {
    return rows.map((_, i) => (guesses.every((guess) => guess[i] === guesses[0][i]) ? guesses[0][i] : undefined))
  }
  let given = 0
  return proposed.map((value, i) => {
    given += value
    return given < damage && (trample || i > 0) ? value : undefined
  })
}

export type SplitValues = Record<string, number>

export function splitValues(items: FeedbackItem[], chosen: SplitValues): SplitValues {
  return Object.fromEntries(items.map((item) => {
    const value = chosen[item.id] ?? item.defaultValue ?? item.min
    return [item.id, Math.max(item.min, Math.min(item.max, value))]
  }))
}

export interface SplitTotal {
  assigned: number
  /** Not assigned yet; never negative. */
  left: number
  /** What is missing to reach the least the server takes, or what is over the most. */
  short: number
  over: number
}

export function splitTotal(values: SplitValues, limits: { min: number; max: number }): SplitTotal {
  const assigned = Object.values(values).reduce((sum, value) => sum + value, 0)
  return {
    assigned,
    left: Math.max(0, limits.max - assigned),
    short: Math.max(0, limits.min - assigned),
    over: Math.max(0, assigned - limits.max),
  }
}

/** The most a row can hold without taking from another one. */
export function splitCap(item: FeedbackItem, values: SplitValues, left: number): number {
  return Math.min(item.max, values[item.id] + left)
}

/** Everything the limits allow on one row, taken from what is left first and then from the last rows. */
export function allToRow(items: FeedbackItem[], values: SplitValues, id: string, limits: { min: number; max: number }): SplitValues {
  const target = items.find((item) => item.id === id)
  if (!target) return values
  const others = items.filter((item) => item !== target)
  const wanted = Math.max(target.min, Math.min(target.max, limits.max - others.reduce((sum, item) => sum + item.min, 0)))
  const next = { ...values, [id]: wanted }
  let { over } = splitTotal(next, limits)
  for (const item of others.reverse()) {
    const taken = Math.min(over, next[item.id] - item.min)
    next[item.id] -= taken
    over -= taken
  }
  return next
}

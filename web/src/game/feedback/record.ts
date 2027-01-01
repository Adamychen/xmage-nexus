import type { FeedbackCard, FeedbackItem, FeedbackOption, JsonRecord } from './types'
import { METADATA_OPTION_KEYS } from './types'
import type { CardView } from '../../net/types'
import { plainEngineText } from '../../utils/textRefs'

export function asRecord(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as JsonRecord : {}
}

export function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : value == null ? undefined : String(value)
}

export function secondMessageOf(data: JsonRecord): string | undefined {
  const value = asRecord(data.options).secondMessage
  const raw = stringValue(value)
  return raw ? stripHtml(raw) : undefined
}

const OBJECT_ID_RE = /object_id='([0-9a-fA-F-]{36})'/

/**
 * The object a prompt comes from. The engine names it with `MageObject.getLogName()`, whose HTML
 * carries `object_id='<uuid>'` of that exact object: in `options.secondMessage` (`HumanPlayer.chooseUse`,
 * the target prompts), in `subMessage` (choices) or in the " (source: …)" suffix of the message (amounts).
 */
export function promptSourceIdOf(data: JsonRecord): string | undefined {
  const candidates = [asRecord(data.options).secondMessage, data.subMessage, data.message, data.question]
  for (const value of candidates) {
    const raw = stringValue(value)
    const match = raw ? OBJECT_ID_RE.exec(raw) : null
    if (match) return match[1]
  }
  return undefined
}

/**
 * `Choice.subMessage` (ChoiceImpl.java): el motor lo usa para llevar el nombre
 * de la fuente en GAME_CHOOSE_CHOICE (p.ej. ChoiceCreatureType/ChoicePlaneswalkerType
 * hacen setSubMessage(sourceObject.getLogName())). No todos los Choice lo rellenan.
 */
export function subMessageOf(data: JsonRecord): string | undefined {
  const raw = stringValue(data.subMessage)
  return raw ? stripHtml(raw) : undefined
}

const SOURCE_SUFFIX_RE = /\s*\(source:\s*(.+?)\)\s*$/i

/**
 * `HumanPlayer.getAmount` concatena `message + CardUtil.getSourceLogName(game, source)`,
 * que produce el sufijo literal " (source: <Nombre>)" — no es un campo separado del wire,
 * hay que extraerlo del propio mensaje. Ver CardUtil.getSourceLogName(Game, Ability).
 */
export function splitSourceSuffix(message: string): { message: string; sourceName?: string } {
  const match = SOURCE_SUFFIX_RE.exec(message)
  if (!match) return { message }
  return { message: message.slice(0, match.index).trimEnd(), sourceName: stripHtml(match[1]) }
}

/** The name the server writes as HTML with the object's id behind it (`getLogName()`), as a name. */
export function stripHtml(html: string): string {
  return plainEngineText(html)
}

/**
 * PRM-22: `HumanPlayer.chooseMode` builds its question as `message + "<br>" + obj.getLogName()`,
 * so the card that asks is the tail of the string and not a field of its own. Split there: the
 * question keeps its own words and the card is named as every other ability prompt names it.
 */
export function splitBreakSuffix(message: string): { message: string; sourceName?: string } {
  const parts = message.split(/<br\s*\/?>/i)
  if (parts.length < 2) return { message }
  const sourceName = stripHtml(parts[parts.length - 1]).trim()
  if (!sourceName) return { message }
  return { message: parts.slice(0, -1).join(' ').trim(), sourceName }
}

export function chosenTargetsOf(data: JsonRecord): string[] | undefined {
  const targets = stringList(asRecord(data.options).chosenTargets)
  return targets.length ? targets : undefined
}

/** `HumanPlayer.getOptions` publishes `options.targetZone` with the Target's
 *  `Zone` (HAND, GRAVEYARD, EXILED, LIBRARY…); player targets carry null.
 *  Kept as sent (just normalized to uppercase) so the board maps it. */
export function targetZoneOf(data: JsonRecord): string | undefined {
  return stringValue(asRecord(data.options).targetZone)?.trim().toUpperCase() || undefined
}

export function controlledPlayerId(value: unknown): string | undefined {
  const game = asRecord(value)
  const players = Array.isArray(game.players) ? game.players : []
  const player = players.find((item) => asRecord(item).controlled === true)
  return stringValue(asRecord(player).playerId)
}

export function boundsFrom(data: JsonRecord): { min: number; max: number } {
  const min = numberValue(data.min, 0)
  const max = numberValue(data.max, 1)
  return { min, max: max < min ? min : max }
}

export function numberValue(value: unknown, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : fallback
}

export function optionEntries(value: unknown): FeedbackOption[] {
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      const record = asRecord(item)
      const id = stringValue(record.id) ?? String(index)
      const label = stringValue(record.label) ?? stringValue(record.name) ?? stringValue(item) ?? id
      return { id, label, value: stringValue(record.value) ?? id }
    })
  }
  return Object.entries(asRecord(value)).map(([id, item]) => {
    const itemRecord = asRecord(item)
    const label = stringValue(itemRecord.label) ?? stringValue(itemRecord.name) ?? stringValue(item) ?? id
    return { id, label, value: stringValue(itemRecord.value) ?? id }
  })
}

/**
 * Display label of a raw cardsView entry. AbilityViews (trigger order) are named
 * "Ability" and carry the real card in `sourceCard`/`sourceName`, so fall back to
 * the source before showing a bare "Ability".
 */
function cardLabel(card: JsonRecord, fallback: string): string {
  const direct = stringValue(card.displayName) ?? stringValue(card.name)
  if (direct && !/^ability$/i.test(direct)) return direct
  const source = asRecord(card.sourceCard)
  return stringValue(card.sourceName) ?? stringValue(source.displayName) ?? stringValue(source.name) ?? direct ?? fallback
}

export function cardOptions(value: unknown): FeedbackOption[] {
  if (Array.isArray(value)) {
    return value.map((item, index) => {
      const card = asRecord(item)
      const id = stringValue(card.id) ?? stringValue(card.parentId) ?? String(index)
      return { id, label: cardLabel(card, stringValue(item) ?? id), value: id }
    })
  }
  return Object.entries(asRecord(value)).map(([id, item]) => {
    const card = asRecord(item)
    const actualId = stringValue(card.id) ?? id
    return { id: actualId, label: cardLabel(card, stringValue(item) ?? actualId), value: actualId }
  })
}

export function cleanChoices(val: unknown): JsonRecord {
  const rec = asRecord(val)
  const out: JsonRecord = {}
  for (const [k, v] of Object.entries(rec)) {
    if (!METADATA_OPTION_KEYS.has(k)) out[k] = v
  }
  return out
}

export function registerCardLabels(zone: unknown, labels: Map<string, string>) {
  if (!zone || typeof zone !== 'object') return
  const values = Array.isArray(zone) ? zone : Object.values(zone)
  for (const item of values) {
    const record = asRecord(item)
    const id = stringValue(record.id) ?? stringValue(record.parentId)
    if (id) {
      const name = stringValue(record.displayName) ?? stringValue(record.name)
      if (name) labels.set(id, name)
    }
  }
}

export function targetOptions(data: JsonRecord, fallbackLabel: (index: number, id: string) => string): FeedbackOption[] {
  const labels = new Map(cardOptions(data.cardsView1).map((option) => [option.id, option.label]))
  const game = asRecord(data.gameView)
  registerCardLabels(game.myHand, labels)
  registerCardLabels(game.stack, labels)
  registerCardLabels(game.myHelperEmblems, labels)

  const players = Array.isArray(game.players) ? game.players : []
  for (const player of players) {
    const record = asRecord(player)
    const id = stringValue(record.playerId)
    if (id) labels.set(id, stringValue(record.name) ?? id)
    registerCardLabels(record.battlefield, labels)
    registerCardLabels(record.graveyard, labels)
    registerCardLabels(record.exile, labels)
    registerCardLabels(record.commandList, labels)
  }
  const targets = stringList(data.targets)
  const possibleTargets = stringList(asRecord(data.options).possibleTargets)
  // PRM-11: the engine omits options.possibleTargets when no card is legal, so the shown cards
  // are not candidates: a pick there is refused and the same prompt comes back.
  const candidateIds = targets.length ? targets : possibleTargets
  return candidateIds.map((id, index) => {
    return { id, label: labels.get(id) ?? fallbackLabel(index, id), value: id }
  })
}

export function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => typeof item === 'string' ? item : stringValue(asRecord(item).id))
      .filter((item): item is string => Boolean(item))
  }
  if (value && typeof value === 'object') return Object.keys(value)
  return []
}

export function multiAmountItems(value: unknown, fallbackLabel: (index: number) => string): FeedbackItem[] {
  if (!Array.isArray(value)) return []
  return value.map((item, index) => {
    const record = asRecord(item)
    const label = stringValue(record.message) ?? fallbackLabel(index)
    return {
      id: stringValue(record.id) ?? String(index),
      label,
      objectId: OBJECT_ID_RE.exec(label)?.[1],
      min: numberValue(record.min, 0),
      max: numberValue(record.max, 999),
      defaultValue: numberValue(record.defaultValue, numberValue(record.min, 0)),
    }
  })
}

export function cardSummary(value: unknown, fallback: string, summarize: (fallback: string, count: number) => string): string {
  const cards = cardOptions(value)
  return cards.length ? summarize(fallback, cards.length) : fallback
}

/**
 * Card data from a single cardsView (cardsView1/cardsView2) for visual rendering.
 *
 * `CardsView(Collection<? extends Ability>, Game)` (Mage.Common) keys each entry
 * by the ability UUID and serializes an `AbilityView`: `name` is literally
 * "Ability", `displayName` is null and the real card (`name`, set, number) sits
 * nested in `sourceCard`. Trigger order (GAME_TARGET PICK_ABILITY) is the only
 * prompt that sends abilities, so flatten the source card here or the dialog
 * shows "Ability" with no art.
 */
export function feedbackCardsFrom(view: unknown): FeedbackCard[] | undefined {
  if (!view || typeof view !== 'object') return undefined
  const entries = Object.entries(asRecord(view))
  if (entries.length === 0) return undefined
  return entries.map(([id, item]) => {
    const c = asRecord(item)
    const color = asRecord(c.color)
    const source = asRecord(c.sourceCard)
    const rawName = stringValue(c.name) ?? id
    const sourceName = stringValue(c.sourceName)
    const isAbility = Boolean(sourceName) || /^ability$/i.test(rawName) || /ability/i.test(stringValue(c.mageObjectType) ?? '')
    const abilityName = sourceName ?? stringValue(source.displayName) ?? stringValue(source.name)
    const setName = stringValue(c.expansionSetCode)
    const setNumber = stringValue(c.cardNumber)
    const sourceSet = stringValue(source.expansionSetCode)
    const sourceNumber = stringValue(source.cardNumber)
    return {
      id: stringValue(c.id) ?? id,
      name: isAbility && abilityName ? abilityName : rawName,
      displayName: stringValue(c.displayName) ?? (isAbility ? abilityName : undefined),
      expansionSetCode: isAbility ? (sourceSet || setName) : setName,
      cardNumber: isAbility ? (sourceNumber && sourceNumber !== '0' ? sourceNumber : setNumber) : setNumber,
      manaCost: stringList(c.manaCostLeftStr),
      cardTypes: stringList(c.cardTypes),
      power: stringValue(c.power),
      toughness: stringValue(c.toughness),
      color: (color.white || color.blue || color.black || color.red || color.green)
        ? { white: !!color.white, blue: !!color.blue, black: !!color.black, red: !!color.red, green: !!color.green }
        : null,
      rules: Array.isArray(c.rules) ? c.rules.map((r) => String(r)) : undefined,
      targets: stringList(c.targets).length ? stringList(c.targets) : undefined,
      ...(isAbility && stringValue(source.id) ? { sourceCard: source as unknown as CardView } : {}),
      faceDown: c.faceDown === true,
    }
  })
}

/** Card data from the server for visual card grid rendering. */
export function feedbackCards(data: JsonRecord): FeedbackCard[] | undefined {
  return feedbackCardsFrom(data.cardsView1)
}

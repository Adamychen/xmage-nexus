import type { CardView, GameView, PermanentView, PlayerView } from '../net/types'
import { commanderPlaysCount, commanderTax, commandersOf, commandZoneCommanders } from '../board/commanders'
import {
  affordableSpells,
  bestSpellsToKeep,
  leavesOpen,
  optionsLeft,
  type HandSpell,
  type ManaTable,
  type PendingCost,
  type SpellCost,
} from './manaHandPlan'
import { isManaColor, parseRemainingManaCost, paysPip, type ManaColor, type ManaPip, type ManaSource, type ParsedCost } from './manaCost'
import { genericAfterChanges, readCostChanges, type CostChange } from './spellCostChanges'
import type { PoolKey } from './manaPayment'

export type ManaAction =
  | { kind: 'payPool'; color: PoolKey }
  /** `opens` is there for a source with a mana cost of its own (MNA-16): the engine asks for that
   *  cost next, and the answer needs to know what the mana it adds is wanted for. */
  | { kind: 'tapPermanent'; id: string; opens?: OpenedFilter }

/** A permanent that turns mana into other mana, as a Signet does. */
export interface ManaFilter {
  id: string
  /** Generic mana it asks for. */
  cost: number
  /** What it adds, one entry per mana. */
  adds: ManaColor[][]
}

/** A Signet that was tapped and is asking for its {1}. */
export interface OpenedFilter {
  filter: ManaFilter
  /** The Signets already tapped that are waiting for this one, the last to finish at the end. */
  waiting: ManaFilter[]
  /** The cost they were all tapped for, as it stood then. */
  owed: ParsedCost
}

const COLORED: ManaColor[] = ['W', 'U', 'B', 'R', 'G']
const ALL_COLORS: ManaColor[] = [...COLORED, 'C']

const POOL_LETTER: Record<PoolKey, ManaColor> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
  colorless: 'C',
}

const isColored = (s: string): s is ManaColor => (COLORED as string[]).includes(s)

/** A tap-for-mana ability of any shape, extra costs included (`{T}, Sacrifice this artifact:`).
 *  What it adds may be unreadable, but the permanent announces itself as a mana source all the
 *  same: MNA-13 counts these so one wording the solver cannot read never makes a payable cost
 *  look hopeless. */
const TAP_ADD_LOOSE = /^((?:\{[^}]+\})*)(?:,\s*)?\{T\}[^:]*:\s*Add\s+(.+)$/i
/** MNA-16: a tap that asks for generic mana first, `{1}, {T}: Add {U}{B}`. */
const FILTER_RE = /^\{(\d+)\}, (\{T\}: Add .+)$/i
/** An ability the engine only allows some of the time (Temple of the False God, the Verge lands). */
const CONDITIONAL_RE = /\bActivate (?:this ability )?only if\b/i
/** Powerstones. Any other "can't be spent" is a wording nobody has read. */
const ARTIFACT_MANA_RE = /\bmana can't be spent to cast a nonartifact spell\b/i
const CANNOT_SPEND_RE = /\bmana can't be spent\b/i
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 }
/** An amount only the board can tell (Gaea's Cradle, Cabal Coffers). */
const OPEN_ENDED_RE = /\bfor each\b|\bequal to\b|\bX mana\b|\bthat much\b/i
/** The only shape a source can be modelled from: tapping and nothing else. */
const TAP_ADD_RE = /^\{T\}:\s*Add\s+(.+)$/i
/** Conditional mana (Cavern of Souls): the engine would take the tap and the mana it made could
 *  not pay this cost. A trailing sentence that only grants a bonus, as Path of Ancestry's scry
 *  does, is not one of these. */
const SPEND_ONLY_RE = /\bSpend this mana only\b/i
/** A run of symbols with no separator: `{G}`, and `{C}{C}` for the two mana of a Sol Ring. */
const SYMBOL_RUN_RE = /^(?:\{[WUBRGC]\})+$/i
/** Exotic Orchard, Fellwar Stone and Reflecting Pool, as `AnyColorLandsProduceManaEffect` writes
 *  them. "color" leaves colourless out, "type" keeps it; only the plain "land" form is read, not
 *  the filtered ones ("a Swamp an opponent controls"). */
const REFLECT_RE = /^one mana of any (color|type) that a land (an opponent controls|you control) could produce$/i

/** The engine writes a plain apostrophe, but a rule can reach the view escaped or curled. */
const normalize = (text: string) =>
  text.replace(/&(?:apos|#0*39|rsquo|#8217);/gi, "'").replace(/[‘’ʼ]/g, "'")

/** What the board as a whole tells a mana wording. Built once per solve. */
export interface BoardManaContext {
  /** Colours of the player's commanders, for "in your commander's color identity". */
  commanderIdentity: ManaColor[]
  /** Mana the lands this player controls could produce, for Reflecting Pool. */
  ownLandColors: ManaColor[]
  /** Mana the lands the other players control could produce, for Exotic Orchard. */
  opponentLandColors: ManaColor[]
  /** Whether the server lists this mana ability among what can be used now; undefined when it says
   *  nothing about mana at all, as during an attack tax. Absent for a seat that is not the payer. */
  canUse?: (id: string, rule: string) => boolean | undefined
  /** Names of the permanents this player controls, for the lands of Urza. */
  ownNames?: Set<string>
  /** The payment is for a spell that is not an artifact, which a Powerstone cannot help with. */
  nonartifactSpell?: boolean
}

const NO_BOARD: BoardManaContext = { commanderIdentity: [], ownLandColors: [], opponentLandColors: [] }

interface ManaContext extends BoardManaContext {
  /** The permanent's own colours, for "any of this creature's colors" (Katilda). */
  ownColors: ManaColor[]
}

/** The mana one activation of `rule` adds, or null when the wording cannot be modelled. */
function producedMana(rule: string, ctx: ManaContext): { colors: ManaColor[]; amount: number } | null {
  const m = TAP_ADD_RE.exec(normalize(rule).trim())
  if (!m) return null
  if (SPEND_ONLY_RE.test(m[1])) return null
  if (CANNOT_SPEND_RE.test(m[1]) && !ARTIFACT_MANA_RE.test(m[1])) return null
  const dot = m[1].indexOf('.')
  const clause = (dot < 0 ? m[1] : m[1].slice(0, dot)).trim()
  const pick = (colors: ManaColor[]) => (colors.length > 0 ? { colors: [...colors], amount: 1 } : null)
  const anyColor = /^(\w+) mana (?:of any(?: one)? color|in any combination of colors)$/i.exec(clause)
  if (anyColor && NUMBER_WORDS[anyColor[1].toLowerCase()]) {
    return { colors: [...COLORED], amount: NUMBER_WORDS[anyColor[1].toLowerCase()] }
  }
  if (/^one mana of any color in your commander's color identity$/i.test(clause)) return pick(ctx.commanderIdentity)
  if (/^one mana of any of this creature's colors$/i.test(clause)) return pick(ctx.ownColors)
  const reflect = REFLECT_RE.exec(clause)
  if (reflect) {
    const pool = /you control/i.test(reflect[2]) ? ctx.ownLandColors : ctx.opponentLandColors
    return pick(/^color$/i.test(reflect[1]) ? pool.filter((c) => c !== 'C') : pool)
  }
  const compact = clause.replace(/\s+/g, '')
  if (SYMBOL_RUN_RE.test(compact)) {
    const symbols = [...compact.matchAll(/\{([WUBRGC])\}/gi)].map((s) => s[1].toUpperCase() as ManaColor)
    return { colors: [...new Set(symbols)], amount: symbols.length }
  }
  const colors: ManaColor[] = []
  for (const part of clause.split(/\s*,\s*(?:or\s+)?|\s+or\s+/i)) {
    const symbol = /^\{([WUBRGC])\}$/i.exec(part.trim())
    if (!symbol) return null
    colors.push(symbol[1].toUpperCase() as ManaColor)
  }
  return pick([...new Set(colors)])
}

function canTap(perm: PermanentView): boolean {
  if (perm.tapped === true || perm.phasedIn === false) return false
  const isCreature = (perm.cardTypes ?? []).some((t) => t.toUpperCase() === 'CREATURE')
  return !(isCreature && perm.summoningSickness === true)
}

function ownColorsOf(perm: PermanentView): ManaColor[] {
  const color = perm.color
  if (!color) return []
  const out: ManaColor[] = []
  if (color.white) out.push('W')
  if (color.blue) out.push('U')
  if (color.black) out.push('B')
  if (color.red) out.push('R')
  if (color.green) out.push('G')
  return out
}

/** The colours of a player's commanders, read wherever the engine's own marker finds them
 *  (`commandersOf`): `commandList` holds a commander only while it waits in the command zone,
 *  and the rest of the game is played after the first cast. Partners contribute one identity
 *  each. */
export function commanderIdentityOf(player: PlayerView | undefined): ManaColor[] {
  const out = new Set<ManaColor>()
  for (const commander of commandersOf(player)) {
    if (!commander.isCommander) continue
    for (const match of (commander.card?.originalColorIdentity ?? '').matchAll(/\{([WUBRG])\}/g)) {
      out.add(match[1] as ManaColor)
    }
  }
  return [...out]
}

const isLand = (perm: PermanentView) => (perm.cardTypes ?? []).some((t) => t.toUpperCase() === 'LAND')

/** Mana the lands these players control could produce. "Could produce" is about the abilities, not
 *  about being untapped (CR 106.7), so a tapped land counts. The wordings that ask this question
 *  back are read with an empty board, which is the engine's own `inManaTypeCalculation` guard: two
 *  Reflecting Pools do not make each other produce anything. */
function landProducedColors(players: PlayerView[]): ManaColor[] {
  const out = new Set<ManaColor>()
  for (const player of players) {
    const base: BoardManaContext = { ...NO_BOARD, commanderIdentity: commanderIdentityOf(player) }
    for (const [, perm] of battlefieldEntries(player)) {
      if (!isLand(perm)) continue
      for (const rule of perm.rules ?? []) {
        for (const color of producedMana(rule, { ...base, ownColors: ownColorsOf(perm) })?.colors ?? []) {
          out.add(color)
        }
      }
    }
  }
  return [...out]
}

/** Everything the board tells this seat's mana wordings. Without a `game` the land sets are empty,
 *  so a Reflecting Pool or an Exotic Orchard stays unreadable and is only counted (MNA-13). */
export function boardManaContext(player: PlayerView, game?: GameView | null): BoardManaContext {
  const others = (game?.players ?? []).filter((p) => p.playerId !== player.playerId)
  return {
    commanderIdentity: commanderIdentityOf(player),
    ownLandColors: landProducedColors([player]),
    opponentLandColors: landProducedColors(others),
    ownNames: new Set(battlefieldEntries(player).map(([, perm]) => urzaName(perm.name))),
  }
}

const urzaName = (name: string) => name.toLowerCase().replace(/-/g, ' ')

/** `Add {C}. If you control an Urza's Mine and an Urza's Power-Plant, add {C}{C}{C} instead`. */
function urzaAmount(rule: string, names: Set<string> | undefined): number {
  const m = /\. If you control (.+), add ((?:\{C\})+) instead/i.exec(normalize(rule))
  const others = m?.[1].match(/Urza's [\w-]+/gi) ?? []
  return m && others.length > 0 && others.every((name) => names?.has(urzaName(name))) ? m[2].length / 3 : 0
}

/** Whether a mana ability can be used for this payment; undefined when there is no telling. */
function usableNow(id: string, rule: string, board: BoardManaContext): boolean | undefined {
  if (board.nonartifactSpell && ARTIFACT_MANA_RE.test(normalize(rule))) return false
  if (!CONDITIONAL_RE.test(rule) || !board.canUse) return true
  return board.canUse(id, rule)
}

/** What one tap of `perm` can produce, and how much of it. */
function tapManaOf(id: string, perm: PermanentView, board: BoardManaContext): { colors: ManaColor[]; amount: number } | null {
  if (!canTap(perm)) return null
  const ctx: ManaContext = { ...board, ownColors: ownColorsOf(perm) }
  const colors = new Set<ManaColor>()
  let amount = 0
  for (const rule of perm.rules ?? []) {
    const produced = producedMana(rule, ctx)
    if (!produced || usableNow(id, rule, board) !== true) continue
    for (const color of produced.colors) colors.add(color)
    amount = Math.max(amount, produced.amount, urzaAmount(rule, board.ownNames))
  }
  return colors.size > 0 ? { colors: [...colors], amount } : null
}

/** The mana cost and the mana of a permanent that can only be tapped by paying (Signet). */
function filterOf(id: string, perm: PermanentView, board: BoardManaContext): ManaFilter | null {
  if (!canTap(perm)) return null
  for (const rule of perm.rules ?? []) {
    const m = FILTER_RE.exec(normalize(rule).trim())
    if (!m || usableNow(id, rule, board) !== true) continue
    const produced = producedMana(m[2], { ...board, ownColors: ownColorsOf(perm) })
    if (!produced) continue
    const symbols = [...m[2].slice(m[2].indexOf('Add')).matchAll(/\{([WUBRGC])\}/g)].map((x) => [x[1] as ManaColor])
    const adds = symbols.length === produced.amount ? symbols : Array.from({ length: produced.amount }, () => produced.colors)
    return { id, cost: Number(m[1]), adds }
  }
  return null
}

/** MNA-16: the untapped Signets and the like that `ownManaSources` cannot list as plain taps. */
export function ownManaFilters(me: PlayerView, board: BoardManaContext = boardManaContext(me)): ManaFilter[] {
  return battlefieldEntries(me).flatMap(([id, perm]) => {
    const filter = tapManaOf(id, perm, board) ? null : filterOf(id, perm, board)
    return filter ? [filter] : []
  })
}

const PAIN_TO_YOU_RE = /deals?\s+\d*\s*damage to you|lose[sd]?\s+(\d+\s+)?life/i

function tapPainOf(perm: PermanentView): boolean {
  const rules = perm.rules ?? []
  if (!rules.some((r) => TAP_ADD_RE.test(normalize(r).trim()))) return false
  return rules.some((r) => PAIN_TO_YOU_RE.test(r))
}

/** "Doesn't untap during your untap step", said by the permanent about itself. */
const STAYS_TAPPED_RE = /\bdoesn't untap during (?:your|its controller's) (?:next )?untap step\b/i

/** Wild Growth, Mirari's Wake: a tap makes more than the land says, and how much is not modelled. */
const MORE_MANA_RE = /\b(?:tapped|taps? .+) for mana\b.*\b(?:adds?|produces?)\b/i

const hasType = (types: string[] | undefined, type: string) => (types ?? []).some((t) => t.toUpperCase() === type)

function battlefieldEntries(player: PlayerView): [string, PermanentView][] {
  const bf = player.battlefield as unknown
  if (Array.isArray(bf)) {
    return (bf as PermanentView[]).flatMap((p): [string, PermanentView][] => {
      const id = p.id ?? p.parentId
      return id ? [[id, p]] : []
    })
  }
  return Object.entries((bf ?? {}) as Record<string, PermanentView>)
}

export function ownManaSources(
  me: PlayerView,
  pool: Record<PoolKey, number>,
  board: BoardManaContext = boardManaContext(me),
): ManaSource[] {
  const sources: ManaSource[] = []
  for (const color of Object.keys(POOL_LETTER) as PoolKey[]) {
    for (let i = 0; i < (pool[color] ?? 0); i++) {
      sources.push({ key: `pool:${color}:${i}`, kind: 'pool', poolColor: color, produces: [POOL_LETTER[color]], amount: 1, painful: false })
    }
  }
  for (const [id, perm] of battlefieldEntries(me)) {
    const produced = tapManaOf(id, perm, board)
    if (!produced) continue
    sources.push({
      key: `tap:${id}`, kind: 'tap', id, produces: produced.colors, amount: produced.amount, painful: tapPainOf(perm),
      ...(hasType(perm.superTypes, 'SNOW') ? { snow: true } : null),
      ...(hasType(perm.cardTypes, 'CREATURE') ? { creature: true } : null),
      ...((perm.rules ?? []).some((r) => STAYS_TAPPED_RE.test(normalize(r))) ? { staysTapped: true } : null),
    })
  }
  return sources
}

/** How much mana a wording nobody could model says it adds, at most; Infinity when only the board
 *  can tell. */
function announcedAmount(clause: string): number {
  if (OPEN_ENDED_RE.test(clause)) return Infinity
  const symbols = /^(?:\{[WUBRGC]\})+/i.exec(clause)
  if (symbols) return symbols[0].length / 3
  return NUMBER_WORDS[/^(\w+) mana\b/i.exec(clause)?.[1].toLowerCase() ?? ''] ?? 1
}

/** MNA-13: the mana of the untapped permanents that announce a tap-for-mana ability the solver
 *  could not read, and no limit while something makes a tap add more. They are never spent, they
 *  only keep an unreadable wording from making a payable cost look hopeless. */
export function unknownManaAmount(me: PlayerView, board: BoardManaContext = boardManaContext(me)): number {
  let total = 0
  for (const [id, perm] of battlefieldEntries(me)) {
    if ((perm.rules ?? []).some((rule) => MORE_MANA_RE.test(rule))) return Infinity
    if (!canTap(perm) || tapManaOf(id, perm, board) || filterOf(id, perm, board)) continue
    const amounts = (perm.rules ?? []).flatMap((rule) => {
      const m = TAP_ADD_LOOSE.exec(normalize(rule).trim())
      if (!m || usableNow(id, rule, board) === false) return []
      const price = parseRemainingManaCost(m[1])
      return [Math.max(0, announcedAmount(m[2]) - price.generic - price.pips.length)]
    })
    total += Math.max(0, ...amounts)
  }
  return total
}

export function opponentOpenManaCount(game: GameView): number {
  let count = 0
  for (const player of game.players ?? []) {
    if (player.controlled) continue
    const board = boardManaContext(player, game)
    for (const [id, perm] of battlefieldEntries(player)) if (tapManaOf(id, perm, board)) count++
  }
  return count
}

const hasFlash = (card: CardView) => (card.rules ?? []).some((r) => /\bflash\b/i.test(r))
const isInstant = (card: CardView) => (card.cardTypes ?? []).some((t) => t.toUpperCase() === 'INSTANT')

export function reservedColorsForInstants(hand: Record<string, CardView>): Set<ManaColor> {
  const reserved = new Set<ManaColor>()
  for (const card of Object.values(hand ?? {})) {
    if (!isInstant(card) && !hasFlash(card)) continue
    const cost = parseRemainingManaCost((card.manaCostLeftStr ?? []).join(''))
    for (const pip of cost.pips) for (const c of pip.options) if (isColored(c)) reserved.add(c)
  }
  return reserved
}

/** The printed cost of a card in hand, or null when it has none or holds a symbol this cannot
 *  price. Unlike the cost being paid, a wrong guess here only moves a preference, so {X} counts as
 *  one mana and {2/W} as its colour. */
function printedCost(symbols: string[] | undefined): ParsedCost | null {
  if (!symbols || symbols.length === 0) return null
  const cost = parseRemainingManaCost(symbols.join(''))
  for (const token of cost.unresolved) {
    const options = token.split('/').filter(isManaColor)
    if (token === 'X') cost.generic++
    else if (options.length > 0) cost.pips.push({ options })
    else return null
  }
  return { ...cost, unresolved: [] }
}

const costChangesFor = (game: GameView, me: PlayerView): CostChange[] =>
  readCostChanges((game.players ?? []).flatMap((p) => battlefieldEntries(p).map(([, perm]) => ({ perm, mine: p.playerId === me.playerId }))))

/** Every way of casting `card` from the hand or the command zone, with the tax and with what the
 *  permanents on the table change in its cost. */
function spellCosts(card: CardView, changes: CostChange[], tax = 0): SpellCost[] {
  const flash = hasFlash(card)
  const half = (symbols: string[] | undefined, typeLine: string | undefined): SpellCost[] => {
    const cost = printedCost(symbols)
    if (!cost) return []
    // Only a half announces its own type line; the types of the card are those of its main part.
    const instant = flash || (typeLine ? /\binstant\b/i.test(typeLine) : isInstant(card))
    return [{ ...cost, generic: genericAfterChanges(cost.generic + tax, card, changes, typeLine), instant }]
  }
  return [...half(card.manaCostLeftStr, card.leftSplitTypeLine), ...half(card.manaCostRightStr, card.rightSplitTypeLine)]
}

/** An ability of a card in hand (cycling) is paid while the card is still there, and the prompt
 *  comes from it. A spell being cast is on the stack already. */
const isBeingPaidFor = (id: string, card: CardView, sourceId: string | undefined) =>
  sourceId !== undefined && (sourceId === id || sourceId === card.id)

/** MNA-14: what the player could still cast before their lands untap. On your own turn that is
 *  everything until the end step, whatever the stack or the step, since a main phase is still to
 *  come; after that, and on another player's turn, only instants and flash. */
export function spellsStillCastable(game: GameView, me: PlayerView, sourceId?: string): HandSpell[] {
  const ownTurn = (me.isActive || game.activePlayerId === me.playerId) && game.phase !== 'END'
  const changes = costChangesFor(game, me)
  const spells: HandSpell[] = []
  const add = (key: string, costs: SpellCost[]) => {
    const now = costs.filter((c) => ownTurn || c.instant)
    if (now.length > 0) spells.push({ key, costs: now })
  }
  for (const [id, card] of Object.entries(game.myHand ?? {})) {
    if (!isBeingPaidFor(id, card, sourceId)) add(id, spellCosts(card, changes))
  }
  for (const [id, card] of commandZoneCommanders(me)) {
    if (!isBeingPaidFor(id, card, sourceId)) add(id, spellCosts(card, changes, commanderTax(commanderPlaysCount(card))))
  }
  return spells
}

const OPPONENT_OPEN_WEIGHT = 0.25

function spendScores(
  sources: ManaSource[],
  reserved: Set<ManaColor>,
  opponentOpenMana: number,
): Map<string, number> {
  const producers: Record<string, number> = {}
  for (const s of sources) if (s.kind === 'tap') for (const c of s.produces) producers[c] = (producers[c] ?? 0) + 1
  const pressure = 1 + Math.max(0, opponentOpenMana) * OPPONENT_OPEN_WEIGHT
  const scores = new Map<string, number>()
  for (const s of sources) {
    if (s.kind === 'pool') {
      scores.set(s.key, -1000)
      continue
    }
    let score = s.produces.length * 10
    if (s.produces.length === 1 && s.produces[0] === 'C') score -= 5
    for (const c of s.produces) {
      if (!reserved.has(c)) continue
      const left = producers[c] ?? 0
      score += (left <= 1 ? 100 : 10 / left) * pressure
    }
    scores.set(s.key, score)
  }
  return scores
}

/** How much the castable part of the hand asks for each colour. */
function colorDemand(spells: HandSpell[], opponentOpenMana: number): Map<ManaColor, number> {
  const pressure = 1 + Math.max(0, opponentOpenMana) * OPPONENT_OPEN_WEIGHT
  const demand = new Map<ManaColor, number>()
  for (const cost of spells.flatMap((s) => s.costs)) {
    for (const color of cost.pips.flatMap((p) => p.options)) {
      demand.set(color, (demand.get(color) ?? 0) + (cost.instant ? pressure : 1))
    }
  }
  return demand
}

/** Cheapest to give up first: floating mana, then what does not hurt (MNA-9), then what could not
 *  attack or block, then the old spend score, then the colour the hand asks for least, then
 *  the colour with most producers left, so different ones stay open. The id only settles what is
 *  a tie in every other way. */
function rankSources(
  sources: ManaSource[],
  reserved: Set<ManaColor>,
  opponentOpenMana: number,
  demand: Map<ManaColor, number>,
): ManaSource[] {
  const scores = spendScores(sources, reserved, opponentOpenMana)
  const producers = (color: ManaColor) => sources.filter((s) => s.kind === 'tap' && s.produces.includes(color)).length
  const wanted = (s: ManaSource) => s.produces.reduce((sum, c) => sum + (demand.get(c) ?? 0), 0)
  const rarest = (s: ManaSource) => Math.min(...s.produces.map(producers))
  const ranks = new Map(sources.map((s) => [s.key, [Number(s.kind === 'tap'), Number(s.painful), Number(s.creature === true), scores.get(s.key)!, wanted(s), -rarest(s)]]))
  return [...sources].sort((a, b) => {
    const [ra, rb] = [ranks.get(a.key)!, ranks.get(b.key)!]
    const differs = ra.findIndex((value, i) => value !== rb[i])
    return differs < 0 ? a.key.localeCompare(b.key) : ra[differs] - rb[differs]
  })
}

/** MNA-13: a maximum matching, not a perfect one, and floating mana takes the pips it can before
 *  any permanent does. Pips no known source covers are left to the player instead of stopping the
 *  whole payment. A {2/W} waits for the rest, because it has another way of being paid. */
function matchPips(pips: ManaPip[], ranked: ManaSource[]): Map<string, ManaPip> {
  const eligible = (pip: ManaPip) => ranked.filter((s) => paysPip(s, pip))
  const order = pips
    .map((pip, index) => ({ pip, index, candidates: eligible(pip) }))
    .sort((a, b) => Number(a.pip.orGeneric ?? 0) - Number(b.pip.orGeneric ?? 0) || a.candidates.length - b.candidates.length || a.index - b.index)
  const owner = new Map<string, number>()
  const visit = (pipIndex: number, seen: Set<string>, poolOnly: boolean): boolean => {
    for (const source of order[pipIndex].candidates) {
      if (seen.has(source.key) || (poolOnly && source.kind !== 'pool')) continue
      seen.add(source.key)
      const holder = owner.get(source.key)
      if (holder === undefined || visit(holder, seen, poolOnly)) {
        owner.set(source.key, pipIndex)
        return true
      }
    }
    return false
  }
  const covered = order.map((_, i) => visit(i, new Set(), true))
  covered.forEach((done, i) => {
    if (!done) visit(i, new Set(), false)
  })
  return new Map([...owner].map(([key, pipIndex]) => [key, order[pipIndex].pip]))
}

/** The states the payment can be in after tapping `source`. A dual land can pay one pip or
 *  another, and the engine decides which, so each one is a state of its own. */
function statesAfterTap(source: ManaSource, table: ManaTable, cost: PendingCost) {
  const taps = table.taps.filter((s) => s !== source)
  const state = (pips: ManaPip[], generic: number) => ({
    cost: { pips, generic: Math.max(0, generic) },
    table: { ...table, taps },
    surplus: Array<ManaSource>(Math.max(0, -generic)).fill(source),
  })
  if (cost.pips.length === 0) return [state([], cost.generic - source.amount)]
  return cost.pips.flatMap((pip, i) =>
    paysPip(source, pip)
      ? [state(cost.pips.filter((_, j) => j !== i), cost.generic - (source.amount - 1))]
      : [],
  )
}

/** The least mana that would be left over if `need` were paid with whole sources of these sizes. */
function leastWaste(amounts: number[], need: number): number {
  let sums = new Set([0])
  let least = Infinity
  for (const amount of amounts) {
    const next = new Set(sums)
    for (const sum of sums) {
      if (sum + amount >= need) least = Math.min(least, sum + amount - need)
      else next.add(sum + amount)
    }
    sums = next
  }
  return need <= 0 ? -need : least
}

/** MNA-14: the next permanent to tap, among those that finish the payment and keep `keep`
 *  castable; `ranked` settles the rest. */
function chooseTap(
  candidates: ManaSource[],
  table: ManaTable,
  cost: PendingCost,
  keep: SpellCost[],
  spells: HandSpell[],
): ManaSource | undefined {
  /** 0 is best. Mana that would be left floating counts only when nothing better exists, and a tap
   *  that keeps the hand under one answer of the engine and not another is worse than one that
   *  always does. */
  const gradeOf = (states: ReturnType<typeof statesAfterTap>): number => {
    const withSurplus = (s: (typeof states)[number]): ManaTable => ({ ...s.table, floating: [...s.table.floating, ...s.surplus] })
    if (states.every((s) => leavesOpen(s.table, s.cost, keep))) return 0
    if (states.every((s) => leavesOpen(withSurplus(s), s.cost, keep))) return 1
    if (states.some((s) => leavesOpen(withSurplus(s), s.cost, keep))) return 2
    return states.some((s) => leavesOpen(s.table, s.cost, [])) ? 3 : 4
  }
  const need = cost.pips.length + cost.generic
  // Two lands of the same kind are the same question, and a board has few kinds.
  const kinds = new Map<string, number[]>()
  let best: ManaSource | undefined
  let bestKind: number[] = []
  for (const source of candidates) {
    const signature = `${source.produces.join('')}:${source.amount}:${source.painful}:${source.snow}`
    let kind = kinds.get(signature)
    if (!kind) {
      const states = statesAfterTap(source, table, cost)
      const others = table.taps.filter((s) => s !== source).map((s) => s.amount)
      kind = [
        gradeOf(states),
        -Math.min(...states.map((s) => optionsLeft(s.table, s.cost, spells))),
        leastWaste(others, need - source.amount),
      ]
      kinds.set(signature, kind)
    }
    const differs = kind.findIndex((value, i) => value !== bestKind[i])
    if (!best || (differs >= 0 && kind[differs] < bestKind[differs])) {
      best = source
      bestKind = kind
    }
  }
  return best
}

/** The Signets worth activating are few, and each one doubles the search. */
const MAX_FILTERS = 4

/** Every way of activating some of `filters`, fewest first and in every order, because one can pay
 *  for the next; two of the same kind are one question. */
function filterChoices(filters: ManaFilter[]): ManaFilter[][] {
  const kindOf = (f: ManaFilter) => `${f.cost}:${f.adds.map((c) => c.join('')).join(',')}`
  const seen = new Set<string>()
  const all: ManaFilter[][] = [[]]
  // `all` grows as it is walked: each order is followed by the ones that add one more to it.
  for (const some of all) {
    for (const next of filters.slice(0, MAX_FILTERS)) {
      const longer = [...some, next]
      const kinds = longer.map(kindOf).join('|')
      if (some.includes(next) || seen.has(kinds)) continue
      seen.add(kinds)
      all.push(longer)
    }
  }
  return all
}

const poolKeyOf = (color: ManaColor) => (Object.keys(POOL_LETTER) as PoolKey[]).find((key) => POOL_LETTER[key] === color)
const asFloating = (key: string, produces: ManaColor[], stage = 0): ManaSource => ({ key, kind: 'pool', produces, amount: 1, painful: false, stage })
const spent = (spells: SpellCost[]) => spells.reduce((sum, c) => sum + c.generic + c.pips.length, 0)

/** What the solver knows besides the cost and the sources. */
export interface PaymentContext {
  reserved?: Set<ManaColor>
  opponentOpenMana?: number
  /** Mana of the sources it could not read (MNA-13). */
  unknownMana?: number
  hand?: HandSpell[]
  filters?: ManaFilter[]
  /** The Signet whose cost is the one being paid. */
  opened?: OpenedFilter
}

/** A {2/W} that no source of its colour is free for is paid as generic mana. */
function settleMonoHybrid(cost: ParsedCost, sources: ManaSource[]): ParsedCost {
  if (!cost.pips.some((p) => p.orGeneric)) return cost
  const colored = new Set(matchPips(cost.pips, sources).values())
  const generic = cost.pips.filter((p) => p.orGeneric && !colored.has(p))
  return {
    ...cost,
    pips: cost.pips.filter((p) => !generic.includes(p)),
    generic: cost.generic + generic.reduce((sum, p) => sum + (p.orGeneric ?? 0), 0),
  }
}

/** The order the engine takes mana in for a generic cost (`ManaCostImpl.assignGeneric`). */
const GENERIC_ORDER: ManaColor[] = ['C', 'B', 'U', 'W', 'G', 'R']

interface FilterPlan {
  /** The Signets that pay for each other: the mana of each goes to the cost of the next, which has
   *  to be open by then, so the last one is the first to be activated. */
  chain: ManaFilter[]
  /** The ones activated once those are done. */
  then: ManaFilter[]
  /** What the first of the chain asks for. */
  price: number
}

/** The table a plan leaves: the engine spends the mana of a Signet at once on the cost that is open,
 *  without asking, and only what does not fit there floats for a later one. */
function tableAfter({ chain, then, price }: FilterPlan, taps: ManaSource[], floating: ManaSource[], owed: ParsedCost): ManaTable {
  const feeds = [price]
  const loose = [...floating]
  let cost = owed
  const steps = [...chain, ...then]
  steps.forEach((filter, i) => {
    const waiting = i + 1 < chain.length ? chain[i + 1] : undefined
    const open: ParsedCost = waiting ? { generic: waiting.cost, pips: [], unresolved: [] } : cost
    const { cost: left, surplus } = costAfter(filter.adds, undefined, open, taps)
    if (waiting) feeds.push(left.generic)
    else {
      cost = left
      if (i + 1 < steps.length) feeds.push(steps[i + 1].cost)
    }
    surplus.forEach((c, n) => loose.push(asFloating(`filter:${filter.id}:${n}`, c, i + 1)))
  })
  return { taps, floating: loose, owed: { ...cost, instant: false }, feeds }
}

/** MNA-16: pays the cost of a Signet that is already tapped, with what the cost behind it can
 *  spare; another Signet can pay for it, but only by being activated now. */
function payForFilter(
  cost: ParsedCost,
  sources: ManaSource[],
  context: Required<Omit<PaymentContext, 'opened'>>,
  opened: OpenedFilter,
): ManaSource | ManaFilter | undefined {
  const { reserved, opponentOpenMana, hand } = context
  const pool = sources.filter((s) => s.kind === 'pool')
  const taps = sources.filter((s) => s.kind === 'tap')
  const chain = [opened.filter, ...opened.waiting]
  const pending: PendingCost = { pips: [], generic: cost.generic }
  for (const more of filterChoices(context.filters)) {
    const plan = { chain, then: more, price: 0 }
    const spendable = pool.find((unit) =>
      leavesOpen(tableAfter(plan, taps, pool.filter((s) => s !== unit), opened.owed), { pips: [], generic: cost.generic - 1 }, []),
    )
    if (spendable) return spendable
    const table = tableAfter(plan, taps, pool, opened.owed)
    if (taps.length > 0 && leavesOpen(table, pending, [])) return tapFor(table, pending, hand, reserved, opponentOpenMana)

    for (let n = 1; n <= more.length; n++) {
      const longer = { chain: [...more.slice(0, n), { ...opened.filter, cost: cost.generic }, ...opened.waiting], then: more.slice(n), price: more[0].cost }
      if (leavesOpen(tableAfter(longer, taps, pool, opened.owed), { pips: [], generic: 0 }, [])) return more[n - 1]
    }
  }
  // The rest of the cost is the player's to finish, so any mana serves.
  return pool[0] ?? tapFor({ taps, floating: [] }, pending, [], reserved, opponentOpenMana)
}

function tapFor(table: ManaTable, pending: PendingCost, hand: HandSpell[], reserved: Set<ManaColor>, opponentOpenMana: number): ManaSource | undefined {
  const spells = affordableSpells(table, pending, hand)
  const keep = bestSpellsToKeep(table, pending, spells, opponentOpenMana > 0)
  const ranked = rankSources(table.taps, reserved, opponentOpenMana, colorDemand(spells, opponentOpenMana))
  const painless = ranked.filter((s) => !s.painful)
  const candidates =
    pending.pips.length > 0
      ? ranked.filter((s) => pending.pips.some((pip) => paysPip(s, pip)))
      : painless.length > 0
        ? painless
        : ranked
  return chooseTap(candidates, table, pending, keep, spells)
}

/** MNA-16: the Signet to activate, when the cost needs one or the hand gains by it. */
function filterToOpen(cost: ParsedCost, sources: ManaSource[], context: Required<Omit<PaymentContext, 'opened'>>): ManaFilter | undefined {
  const { filters, hand, opponentOpenMana, unknownMana } = context
  if (filters.length === 0) return undefined
  const pool = sources.filter((s) => s.kind === 'pool')
  const taps = sources.filter((s) => s.kind === 'tap')
  const nothing: PendingCost = { pips: [], generic: 0 }
  const plans = filterChoices(filters).flatMap((some) =>
    some.map((_, i): FilterPlan => ({ chain: some.slice(0, i + 1), then: some.slice(i + 1), price: some[0].cost })),
  )
  const handMana = (table: ManaTable) =>
    spent(bestSpellsToKeep(table, nothing, affordableSpells(table, nothing, hand), opponentOpenMana > 0))

  const without: ManaTable = { taps, floating: pool, owed: { ...cost, instant: false } }
  if (leavesOpen(without, nothing, [])) {
    if (hand.length === 0) return undefined
    let best: FilterPlan | undefined
    let most = handMana(without)
    for (const plan of plans) {
      const table = tableAfter(plan, taps, pool, cost)
      if (!leavesOpen(table, nothing, [])) continue
      const mana = handMana(table)
      if (mana > most) [best, most] = [plan, mana]
    }
    return best?.chain.at(-1)
  }
  const works = (unread: ManaSource[]) =>
    plans.find((plan) => leavesOpen(tableAfter(plan, taps, [...pool, ...unread], cost), nothing, []))?.chain.at(-1)
  // What the player will sacrifice pays for the spell, never for a Signet: it comes after them.
  const need = cost.generic + cost.pips.length
  const unread = Array.from({ length: Math.min(need, unknownMana) }, (_, i) => asFloating(`unread:${i}`, ALL_COLORS, Infinity))
  return works([]) ?? works(unread)
}

/** The Mana Vault this cost cannot do without, and only then: it does not come back by itself. */
function stayingTappedSource(cost: ParsedCost, sources: ManaSource[], elsewhere: number): ManaSource | undefined {
  const need = cost.generic + cost.pips.length
  const lasting = sources.filter((s) => !s.staysTapped)
  const covers = (some: ManaSource[]) => some.reduce((sum, s) => sum + s.amount, 0) + elsewhere >= need
    && matchPips(cost.pips, some).size === matchPips(cost.pips, sources).size
  if (covers(lasting)) return undefined
  const waste = (s: ManaSource) => leastWaste(lasting.map((l) => l.amount), need - s.amount)
  const useful = sources.filter((s) => s.staysTapped && (cost.generic > 0 || cost.pips.some((p) => paysPip(s, p))))
  const enough = useful.filter((s) => covers([...lasting, s]))
  return enough.length > 0
    ? enough.sort((a, b) => waste(a) - waste(b) || a.key.localeCompare(b.key))[0]
    : useful.sort((a, b) => b.amount - a.amount || a.key.localeCompare(b.key))[0]
}

export function computeNextManaAction(rawCost: ParsedCost, allSources: ManaSource[], context: PaymentContext = {}): ManaAction | null {
  const known = { reserved: new Set<ManaColor>(), opponentOpenMana: 0, unknownMana: 0, hand: [], filters: [], ...context }
  const { reserved, opponentOpenMana, unknownMana, hand, filters } = known
  if (rawCost.unresolved.length > 0) return null
  const cost = settleMonoHybrid(rawCost, allSources)
  if (cost.pips.length === 0 && cost.generic === 0) return null

  const pay = (s: ManaSource | undefined): ManaAction | null => {
    if (!s) return null
    return s.kind === 'pool' ? { kind: 'payPool', color: s.poolColor as PoolKey } : { kind: 'tapPermanent', id: s.id as string }
  }
  const lasting = allSources.filter((s) => !s.staysTapped)
  if (context.opened) {
    const { filter, waiting, owed } = context.opened
    const answer = payForFilter(cost, lasting.length > 0 ? lasting : allSources, known, context.opened)
    if (!answer || !('adds' in answer)) return pay(answer)
    return { kind: 'tapPermanent', id: answer.id, opens: { filter: answer, waiting: [filter, ...waiting], owed } }
  }

  // MNA-13: a Sol Ring counts for the two mana it makes, and a wording the solver cannot read for
  // the mana it announces, so only a cost nothing on the board could cover is left untouched.
  const filterGain = allSources.length > 0 ? filters.reduce((sum, f) => sum + f.adds.length - f.cost, 0) : 0
  const amountOf = (some: ManaSource[]) => some.reduce((total, s) => total + s.amount, 0)
  if (amountOf(allSources) + unknownMana + filterGain < cost.pips.length + cost.generic) return null
  const vault = stayingTappedSource(cost, allSources, unknownMana + filterGain)
  if (vault) return pay(vault)
  const sources = lasting

  const filter = filterToOpen(cost, sources, known)
  if (filter) return { kind: 'tapPermanent', id: filter.id, opens: { filter, waiting: [], owed: cost } }
  if (amountOf(sources) + unknownMana < cost.pips.length + cost.generic) return null

  const matched = matchPips(cost.pips, rankSources(sources, reserved, opponentOpenMana, new Map()))
  if (matched.size === 0 && cost.generic === 0) return null
  const pool = sources.filter((s) => s.kind === 'pool')
  const poolForPip = pool.find((s) => matched.has(s.key))
  if (poolForPip) return pay(poolForPip)

  const spare = pool.length
  const pending: PendingCost = { pips: [...matched.values()], generic: Math.max(0, cost.generic - spare) }
  if (pending.pips.length === 0 && spare > 0) return pay(pool[0])
  const table: ManaTable = { taps: sources.filter((s) => s.kind === 'tap'), floating: pool.slice(cost.generic) }
  return pay(tapFor(table, pending, hand, reserved, opponentOpenMana))
}

/** The spell a payment is for, or null when it is for anything else. It is found by its name,
 *  because the prompt gives the id of the card and the stack has another one. */
function spellBeingPaid(game: GameView, message: string): CardView | null {
  const plain = message.replace(/<[^>]*>/g, '')
  return Object.values(game.stack ?? {}).find((c) => c.name && plain.includes(c.name) && !c.isAbility && !c.abilityType) ?? null
}

/**
 * MNA-17: whether `card` can be paid for with something other than mana that is there to be used.
 * The engine takes no more mana once the first card is exiled or the first creature tapped, so how
 * much of the cost goes to lands is decided before the first tap, and only the player knows it.
 */
export function hasOtherWayToPay(card: CardView, me: PlayerView): boolean {
  const rules = (card.rules ?? []).map((r) => r.replace(/<[^>]*>/g, '').trim())
  const has = (keyword: string) => rules.some((r) => new RegExp(`(?:^|, )${keyword}\\b`, 'i').test(r.replace(/\(.*\)/, '')))
  const untapped = (type: string) => battlefieldEntries(me).some(([, p]) => !p.tapped && p.phasedIn !== false && hasType(p.cardTypes, type))
  return (
    has('assist') ||
    (has('delve') && Object.keys(me.graveyard ?? {}).length > 0) ||
    (has('convoke') && untapped('CREATURE')) ||
    (has('improvise') && untapped('ARTIFACT'))
  )
}

/** Everything the solver reads from the view for a payment by `me`, for `spell` if it is one. */
function paymentTable(game: GameView, me: PlayerView, pool: Record<PoolKey, number>, spell: CardView | null) {
  const records = Object.entries(game.canPlayObjects?.objects ?? {})
  const abilities = new Map(records.map(([id, o]) => [id, [...(o.basicManaAbilities ?? []), ...(o.other ?? [])].map((r) => normalize(r.value ?? ''))]))
  const saysMana = [...abilities.values()].flat().some((value) => TAP_ADD_LOOSE.test(value))
  const upToCondition = (rule: string) => normalize(rule).trim().split('.')[0].toLowerCase()
  const board: BoardManaContext = {
    ...boardManaContext(me, game),
    canUse: (id, rule) => (saysMana ? (abilities.get(id) ?? []).some((value) => upToCondition(value) === upToCondition(rule)) : undefined),
    nonartifactSpell: spell !== null && !hasType(spell.cardTypes, 'ARTIFACT'),
  }
  return {
    sources: ownManaSources(me, pool, board),
    context: {
      opponentOpenMana: opponentOpenManaCount(game),
      unknownMana: unknownManaAmount(me, board),
      filters: ownManaFilters(me, board),
    },
  }
}

/** `sourceId` is what the prompt says it comes from; `opened`, the Signet a previous answer tapped,
 *  when this prompt asks for its cost; `prepaid`, the generic mana a {2/W} has already taken without
 *  its symbol changing. */
export function nextSmartManaAction(
  game: GameView,
  message: string,
  pool: Record<PoolKey, number>,
  { sourceId, opened, prepaid = 0 }: { sourceId?: string; opened?: OpenedFilter; prepaid?: number } = {},
): ManaAction | null {
  const me = (game.players ?? []).find((p) => p.controlled)
  if (!me) return null
  const spell = spellBeingPaid(game, message)
  if (spell && hasOtherWayToPay(spell, me)) return null
  const { sources, context } = paymentTable(game, me, pool, spell)
  const cost = settleMonoHybrid(parseRemainingManaCost(message), sources)
  return computeNextManaAction({ ...cost, generic: Math.max(0, cost.generic - prepaid) }, sources, {
    ...context,
    filters: context.filters.filter((f) => ![opened?.filter, ...(opened?.waiting ?? [])].some((o) => o?.id === f.id)),
    reserved: reservedColorsForInstants(game.myHand ?? {}),
    hand: spellsStillCastable(game, me, sourceId),
    opened,
  })
}

/** What is left of `cost` once this mana is spent on it, and the mana it has no room for. The
 *  engine takes pips first and generic with the rest; between two pips that a mana can pay, this
 *  picks the one that leaves the others payable. */
function costAfter(mana: ManaColor[][], snow: true | undefined, cost: ParsedCost, others: ManaSource[]): { cost: ParsedCost; surplus: ManaColor[][] } {
  let { pips, generic } = cost
  const rest = mana.filter((produces) => {
    const payable = pips.filter((pip) => paysPip({ produces, snow }, pip))
    if (payable.length === 0) return true
    const without = (pip: ManaPip) => pips.filter((p) => p !== pip)
    pips = without(payable.find((pip) => matchPips(without(pip), others).size === pips.length - 1) ?? payable[0])
    return false
  })
  rest.sort((a, b) => GENERIC_ORDER.indexOf(a[0]) - GENERIC_ORDER.indexOf(b[0]))
  const surplus = rest.slice(generic)
  generic = Math.max(0, generic - rest.length)
  return { cost: { ...cost, pips, generic }, surplus }
}

/** Whether the server lists casting this card among what can be done with it now, and not only
 *  playing it as a land or an ability it has in hand (cycling). A half of a split card is not a
 *  basic cast; its record reads "Cast <name>". */
function canCastNow(game: GameView, id: string): boolean {
  const playable = game.canPlayObjects?.objects?.[id]
  return (playable?.basicCastAbilities ?? []).length > 0 || (playable?.other ?? []).some((r) => /^Cast\b/i.test(r.value ?? ''))
}

/**
 * MNA-15: the permanents smart payment would tap to cast a card of the hand or the command zone,
 * found by playing the whole payment out with the same steps `nextSmartManaAction` takes. It goes
 * as far as the payment itself would, so a cost it cannot finish shows the part it does pay.
 */
export function smartPaymentPreview(game: GameView, cardId: string): string[] {
  const me = (game.players ?? []).find((p) => p.controlled)
  if (!me || !canCastNow(game, cardId)) return []
  const commander = commandZoneCommanders(me).get(cardId)
  const card = game.myHand?.[cardId] ?? commander
  if (!card || hasOtherWayToPay(card, me)) return []
  const printed = parseRemainingManaCost((card.manaCostLeftStr ?? []).join(''))
  const tax = commander ? commanderTax(commanderPlaysCount(card)) : 0
  printed.generic = genericAfterChanges(printed.generic + tax, card, costChangesFor(game, me), card.leftSplitTypeLine)

  const { sources: all, context } = paymentTable(game, me, me.manaPool, card)
  const hand = Object.fromEntries(Object.entries(game.myHand ?? {}).filter(([id]) => id !== cardId))
  const known = {
    ...context,
    reserved: reservedColorsForInstants(hand),
    hand: spellsStillCastable({ ...game, myHand: hand }, me).filter((s) => s.key !== cardId),
  }
  let sources = all
  let filters = context.filters
  const tapped: string[] = []

  /** Pays as much of `left` as the solver would, and returns what it leaves. */
  const pay = (left: ParsedCost, opened?: OpenedFilter): ParsedCost => {
    const spend = (mana: ManaColor[][], snow?: true) => {
      const { cost, surplus } = costAfter(mana, snow, left, sources)
      left = cost
      sources = [...surplus.map((c, i) => ({ ...asFloating(`left:${tapped.length}:${i}`, c), poolColor: poolKeyOf(c[0]) })), ...sources]
    }
    // Every step uses a source or a Signet up, so the board itself bounds the loop.
    for (;;) {
      const action = computeNextManaAction(left, sources, { ...known, filters, opened })
      if (!action) return left
      if (action.kind === 'tapPermanent') tapped.push(action.id)
      if (action.kind === 'tapPermanent' && action.opens) {
        const { filter } = action.opens
        filters = filters.filter((f) => f.id !== filter.id)
        if (pay({ generic: filter.cost, pips: [], unresolved: [] }, action.opens).generic > 0) return left
        spend(filter.adds)
        continue
      }
      const used = sources.find((s) => (action.kind === 'payPool' ? s.poolColor === action.color : s.id === action.id))
      if (!used) return left
      if (used.kind === 'pool' && used.amount > 1) sources = sources.map((s) => (s === used ? { ...s, amount: s.amount - 1 } : s))
      else sources = sources.filter((s) => s !== used)
      spend(Array.from({ length: used.kind === 'pool' ? 1 : used.amount }, () => used.produces), used.snow)
    }
  }
  pay(settleMonoHybrid(printed, all))
  return tapped
}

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
import type { PoolKey } from './manaPayment'

export type ManaColor = 'W' | 'U' | 'B' | 'R' | 'G' | 'C'

export interface ManaPip {
  options: ManaColor[]
}

export interface ParsedCost {
  generic: number
  pips: ManaPip[]
  unresolved: string[]
}

export interface ManaSource {
  key: string
  kind: 'pool' | 'tap'
  poolColor?: PoolKey
  id?: string
  produces: ManaColor[]
  /** Mana one activation adds. A pip is still matched one per source; the engine spends the rest on
   *  the same cost at once (`ManaCostsImpl.assignPayment`), and only what the cost has no room for
   *  stays in the pool, where the next prompt sees it as a pool source. */
  amount: number
  painful: boolean
}

export type ManaAction =
  | { kind: 'payPool'; color: PoolKey }
  /** `amount` is there only for a source that adds more than one mana (MNA-7). */
  | { kind: 'tapPermanent'; id: string; amount?: number }

const COLORED: ManaColor[] = ['W', 'U', 'B', 'R', 'G']
const ALL_COLORS: ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C']

const POOL_LETTER: Record<PoolKey, ManaColor> = {
  white: 'W',
  blue: 'U',
  black: 'B',
  red: 'R',
  green: 'G',
  colorless: 'C',
}

const isColor = (s: string): s is ManaColor => (ALL_COLORS as string[]).includes(s)
const isColored = (s: string): s is ManaColor => (COLORED as string[]).includes(s)

export function parseRemainingManaCost(message: string): ParsedCost {
  const cost: ParsedCost = { generic: 0, pips: [], unresolved: [] }
  for (const match of (message ?? '').matchAll(/\{([^}]+)\}/g)) {
    const token = match[1].trim().toUpperCase()
    const hybrid = /^([WUBRG])\/([WUBRG])$/.exec(token)
    const phyrexian = /^([WUBRG])\/P$/.exec(token)
    if (/^\d+$/.test(token)) cost.generic += Number(token)
    else if (isColor(token)) cost.pips.push({ options: [token] })
    else if (hybrid) cost.pips.push({ options: [hybrid[1] as ManaColor, hybrid[2] as ManaColor] })
    else if (phyrexian) cost.pips.push({ options: [phyrexian[1] as ManaColor] })
    else cost.unresolved.push(token)
  }
  return cost
}

/** A tap-for-mana ability of any shape, extra costs included (`{T}, Sacrifice this artifact:`).
 *  What it adds may be unreadable, but the permanent announces itself as a mana source all the
 *  same: MNA-13 counts these so one wording the solver cannot read never makes a payable cost
 *  look hopeless. */
const TAP_ADD_LOOSE = /^\{T\}[^:]*:\s*Add\s/i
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
  const dot = m[1].indexOf('.')
  const clause = (dot < 0 ? m[1] : m[1].slice(0, dot)).trim()
  const pick = (colors: ManaColor[]) => (colors.length > 0 ? { colors: [...colors], amount: 1 } : null)
  if (/^one mana of any color$/i.test(clause)) return pick([...COLORED])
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
  }
}

/** What one tap of `perm` can produce, and how much of it. */
function tapManaOf(perm: PermanentView, board: BoardManaContext): { colors: ManaColor[]; amount: number } | null {
  if (!canTap(perm)) return null
  const ctx: ManaContext = { ...board, ownColors: ownColorsOf(perm) }
  const colors = new Set<ManaColor>()
  let amount = 0
  for (const rule of perm.rules ?? []) {
    const produced = producedMana(rule, ctx)
    if (!produced) continue
    for (const color of produced.colors) colors.add(color)
    amount = Math.max(amount, produced.amount)
  }
  return colors.size > 0 ? { colors: [...colors], amount } : null
}

function tapColorsOf(perm: PermanentView, board: BoardManaContext = NO_BOARD): ManaColor[] {
  return tapManaOf(perm, board)?.colors ?? []
}

const PAIN_TO_YOU_RE = /deals?\s+\d*\s*damage to you|lose[sd]?\s+(\d+\s+)?life/i

function tapPainOf(perm: PermanentView): boolean {
  const rules = perm.rules ?? []
  if (!rules.some((r) => TAP_ADD_RE.test(normalize(r).trim()))) return false
  return rules.some((r) => PAIN_TO_YOU_RE.test(r))
}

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
    const produced = tapManaOf(perm, board)
    if (!produced) continue
    sources.push({ key: `tap:${id}`, kind: 'tap', id, produces: produced.colors, amount: produced.amount, painful: tapPainOf(perm) })
  }
  return sources
}

/** MNA-13: untapped permanents that announce a tap-for-mana ability the solver could not read.
 *  They are never spent, they only keep an unreadable wording from making a payable cost look
 *  hopeless. */
export function unknownManaSourceCount(me: PlayerView, board: BoardManaContext = boardManaContext(me)): number {
  let count = 0
  for (const [, perm] of battlefieldEntries(me)) {
    if (!canTap(perm)) continue
    if (tapManaOf(perm, board)) continue
    if ((perm.rules ?? []).some((r) => TAP_ADD_LOOSE.test(normalize(r).trim()))) count++
  }
  return count
}

export function opponentOpenManaCount(game: GameView): number {
  let count = 0
  for (const player of game.players ?? []) {
    if (player.controlled) continue
    const board = boardManaContext(player, game)
    for (const [, perm] of battlefieldEntries(player)) if (tapColorsOf(perm, board).length > 0) count++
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
    const options = token.split('/').filter(isColor)
    if (token === 'X') cost.generic++
    else if (options.length > 0) cost.pips.push({ options })
    else return null
  }
  return { ...cost, unresolved: [] }
}

/** Every way of casting `card` from the hand or the command zone, tax included. */
function spellCosts(card: CardView, tax = 0): SpellCost[] {
  const flash = hasFlash(card)
  const half = (symbols: string[] | undefined, typeLine: string | undefined): SpellCost[] => {
    const cost = printedCost(symbols)
    if (!cost) return []
    // Only a half announces its own type line; the types of the card are those of its main part.
    const instant = flash || (typeLine ? /\binstant\b/i.test(typeLine) : isInstant(card))
    return [{ ...cost, generic: cost.generic + tax, instant }]
  }
  return [...half(card.manaCostLeftStr, card.leftSplitTypeLine), ...half(card.manaCostRightStr, card.rightSplitTypeLine)]
}

/** An ability of a card in hand (cycling) is paid while the card is still there, and the prompt
 *  names it: `Pay {2}<div ...>Name [1a2]</div>`. A spell being cast is on the stack already. */
function isBeingPaidFor(id: string, card: CardView, message: string): boolean {
  return message.includes(`[${(card.id ?? id).slice(0, 3)}]`) && message.includes(card.name)
}

/** MNA-14: what the player could still cast before their lands untap. On your own turn that is
 *  everything until the end step, whatever the stack or the step, since a main phase is still to
 *  come; after that, and on another player's turn, only instants and flash. */
export function spellsStillCastable(game: GameView, me: PlayerView, message = ''): HandSpell[] {
  const ownTurn = (me.isActive || game.activePlayerId === me.playerId) && game.phase !== 'END'
  const spells: HandSpell[] = []
  const add = (key: string, costs: SpellCost[]) => {
    const now = costs.filter((c) => ownTurn || c.instant)
    if (now.length > 0) spells.push({ key, costs: now })
  }
  for (const [id, card] of Object.entries(game.myHand ?? {})) {
    if (!isBeingPaidFor(id, card, message)) add(id, spellCosts(card))
  }
  for (const [id, card] of commandZoneCommanders(me)) {
    if (!isBeingPaidFor(id, card, message)) add(id, spellCosts(card, commanderTax(commanderPlaysCount(card))))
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

/** Cheapest to give up first: the old spend score, then the colour the hand asks for least, then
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
  const ranks = new Map(sources.map((s) => [s.key, [scores.get(s.key)!, wanted(s), -rarest(s)]]))
  return [...sources].sort((a, b) => {
    const [ra, rb] = [ranks.get(a.key)!, ranks.get(b.key)!]
    return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2] || a.key.localeCompare(b.key)
  })
}

/** MNA-13: a maximum matching, not a perfect one, and floating mana takes the pips it can before
 *  any permanent does. Pips no known source covers are left to the player instead of stopping the
 *  whole payment. */
function matchPips(pips: ManaPip[], ranked: ManaSource[]): Map<string, ManaPip> {
  const eligible = (pip: ManaPip) => ranked.filter((s) => s.produces.some((c) => pip.options.includes(c)))
  const order = pips
    .map((pip, index) => ({ pip, index, candidates: eligible(pip) }))
    .sort((a, b) => a.candidates.length - b.candidates.length || a.index - b.index)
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
    table: { taps, floating: table.floating },
    surplus: Array<ManaSource>(Math.max(0, -generic)).fill(source),
  })
  if (cost.pips.length === 0) return [state([], cost.generic - source.amount)]
  return cost.pips.flatMap((pip, i) =>
    source.produces.some((c) => pip.options.includes(c))
      ? [state(cost.pips.filter((_, j) => j !== i), cost.generic - (source.amount - 1))]
      : [],
  )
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
  // Two lands of the same kind are the same question, and a board has few kinds.
  const kinds = new Map<string, [grade: number, options: number]>()
  let best: ManaSource | undefined
  let bestKind: [number, number] = [Infinity, 0]
  for (const source of candidates) {
    const signature = `${source.produces.join('')}:${source.amount}:${source.painful}`
    let kind = kinds.get(signature)
    if (!kind) {
      const states = statesAfterTap(source, table, cost)
      kind = [gradeOf(states), Math.min(...states.map((s) => optionsLeft(s.table, s.cost, spells)))]
      kinds.set(signature, kind)
    }
    if (kind[0] < bestKind[0] || (kind[0] === bestKind[0] && kind[1] > bestKind[1])) {
      best = source
      bestKind = kind
    }
  }
  return best
}

export function computeNextManaAction(
  cost: ParsedCost,
  sources: ManaSource[],
  reserved: Set<ManaColor> = new Set(),
  opponentOpenMana = 0,
  unknownSources = 0,
  hand: HandSpell[] = [],
): ManaAction | null {
  if (cost.unresolved.length > 0) return null
  if (cost.pips.length === 0 && cost.generic === 0) return null
  // MNA-13: a Sol Ring counts for the two mana it makes, and a wording the solver cannot read
  // counts for one, so only a cost nothing on the board could cover is left untouched.
  const capacity = sources.reduce((total, s) => total + s.amount, 0) + unknownSources
  if (capacity < cost.pips.length + cost.generic) return null

  const pay = (s: ManaSource): ManaAction =>
    s.kind === 'pool'
      ? { kind: 'payPool', color: s.poolColor as PoolKey }
      : { kind: 'tapPermanent', id: s.id as string, ...(s.amount > 1 ? { amount: s.amount } : {}) }

  const matched = matchPips(cost.pips, rankSources(sources, reserved, opponentOpenMana, new Map()))
  if (matched.size === 0 && cost.generic === 0) return null
  const pool = sources.filter((s) => s.kind === 'pool')
  const poolForPip = pool.find((s) => matched.has(s.key))
  if (poolForPip) return pay(poolForPip)

  const spare = pool.length
  const pending: PendingCost = { pips: [...matched.values()], generic: Math.max(0, cost.generic - spare) }
  if (pending.pips.length === 0 && spare > 0) return pay(pool[0])

  const table: ManaTable = { taps: sources.filter((s) => s.kind === 'tap'), floating: pool.slice(cost.generic) }
  const spells = affordableSpells(table, pending, hand)
  const keep = bestSpellsToKeep(table, pending, spells, opponentOpenMana > 0)
  const ranked = rankSources(table.taps, reserved, opponentOpenMana, colorDemand(spells, opponentOpenMana))
  const painless = ranked.filter((s) => !s.painful)
  const candidates =
    pending.pips.length > 0
      ? ranked.filter((s) => pending.pips.some((pip) => s.produces.some((c) => pip.options.includes(c))))
      : painless.length > 0
        ? painless
        : ranked
  const chosen = chooseTap(candidates, table, pending, keep, spells)
  return chosen ? pay(chosen) : null
}

export function nextSmartManaAction(game: GameView, message: string, pool: Record<PoolKey, number>): ManaAction | null {
  const me = (game.players ?? []).find((p) => p.controlled)
  if (!me) return null
  const board = boardManaContext(me, game)
  return computeNextManaAction(
    parseRemainingManaCost(message),
    ownManaSources(me, pool, board),
    reservedColorsForInstants(game.myHand ?? {}),
    opponentOpenManaCount(game),
    unknownManaSourceCount(me, board),
    spellsStillCastable(game, me, message),
  )
}

/** What is left of `cost` once `source` has paid, spent as the engine spends it: a pip first, and
 *  generic with the rest. Between two pips it can pay, the one that leaves the others payable. */
function costAfterTap(source: ManaSource, cost: ParsedCost, others: ManaSource[]): ParsedCost {
  let pips = cost.pips
  let mana = source.amount
  while (mana > 0) {
    const payable = pips.filter((pip) => source.produces.some((c) => pip.options.includes(c)))
    if (payable.length === 0) break
    const without = (pip: ManaPip) => pips.filter((p) => p !== pip)
    pips = without(payable.find((pip) => matchPips(without(pip), others).size === pips.length - 1) ?? payable[0])
    mana--
  }
  return { ...cost, pips, generic: Math.max(0, cost.generic - mana) }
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
  if (!card) return []
  let cost = parseRemainingManaCost((card.manaCostLeftStr ?? []).join(''))
  if (commander) cost.generic += commanderTax(commanderPlaysCount(card))

  const board = boardManaContext(me, game)
  const hand = Object.fromEntries(Object.entries(game.myHand ?? {}).filter(([id]) => id !== cardId))
  const spells = spellsStillCastable({ ...game, myHand: hand }, me).filter((s) => s.key !== cardId)
  const reserved = reservedColorsForInstants(hand)
  const opponentOpenMana = opponentOpenManaCount(game)
  const unknown = unknownManaSourceCount(me, board)
  let sources = ownManaSources(me, me.manaPool, board)
  const tapped: string[] = []
  // Every step uses a source up, so the board itself bounds the loop.
  while (sources.length > 0) {
    const action = computeNextManaAction(cost, sources, reserved, opponentOpenMana, unknown, spells)
    if (!action) break
    const used = sources.find((s) => (action.kind === 'payPool' ? s.poolColor === action.color : s.id === action.id))
    if (!used) break
    sources = sources.filter((s) => s !== used)
    cost = costAfterTap(used, cost, sources)
    if (used.kind === 'tap') tapped.push(used.id as string)
  }
  return tapped
}

import { paysPip, type ManaColor, type ManaPip, type ManaSource, type ParsedCost } from './manaCost'

/** One way of casting a card. A split card, an adventure or a modal double-faced card has two. */
export interface SpellCost extends ParsedCost {
  /** Castable at instant speed, so it is still a use for the mana on another player's turn. */
  instant: boolean
}

/** A card the player could still cast with the mana the current payment leaves open. */
export interface HandSpell {
  key: string
  costs: SpellCost[]
}

/** What is left of the cost being paid: the pips some known source covers, and the generic part. */
export interface PendingCost {
  pips: ManaPip[]
  generic: number
}

export interface ManaTable {
  /** Permanents that can still be tapped, for the payment or for the hand. */
  taps: ManaSource[]
  /** Mana already floating that the payment does not need: only the hand can use it. */
  floating: ManaSource[]
  /** What the payment has to leave payable whatever the hand is: while the {1} of a Signet is being
   *  paid, the cost the Signet was tapped for. */
  owed?: SpellCost
  /** MNA-16: what each Signet still to be activated asks for, in order. Only what is on the table
   *  before its turn can pay for it: the mana of the ones before, whose `stage` is lower. */
  feeds?: number[]
}

/** The search tries every combination, so this is its limit: ten ordinary cards, fewer when some
 *  can be cast in two ways. The cheapest stay, because they are the ones that fit together in what
 *  is left. */
const MAX_COMBINATIONS = 1024

const manaOf = (cost: ParsedCost) => cost.generic + cost.pips.length

interface ManaUnit {
  produces: ManaColor[]
  snow: boolean
  stage: number
  /** The payment takes one pip per source, and never plans on mana that is already floating. */
  paysPip: boolean
  paysGeneric: boolean
}

function unitsOf({ taps, floating }: ManaTable): ManaUnit[] {
  const anyPainless = taps.some((s) => !s.painful)
  const units: ManaUnit[] = []
  for (const s of taps) {
    for (let i = 0; i < s.amount; i++) {
      units.push({ produces: s.produces, snow: s.snow === true, stage: 0, paysPip: i === 0, paysGeneric: !s.painful || !anyPainless })
    }
  }
  for (const s of floating) units.push({ produces: s.produces, snow: s.snow === true, stage: s.stage ?? 0, paysPip: false, paysGeneric: false })
  return units
}

/** A bipartite matching between units of mana and what asks for a particular one. Generic mana of
 *  the hand asks for nothing in particular, so it is only counted. */
class Allocation {
  private owner: Int16Array
  private demands: number[][]
  private used: number
  private readonly units: ManaUnit[]

  constructor(units: ManaUnit[], from?: Allocation) {
    this.units = units
    this.owner = from ? from.owner.slice() : new Int16Array(units.length).fill(-1)
    this.demands = from ? from.demands.slice() : []
    this.used = from ? from.used : 0
  }

  /** Assigns the payment itself. False when a pip has no source left. */
  payCost(cost: PendingCost): boolean {
    for (const pip of cost.pips) {
      if (!this.demand((u) => u.paysPip && paysPip(u, pip))) return false
    }
    // MNA-9: the generic part takes painless sources while there are any, so the hand cannot be
    // promised a painless land the payment is going to spend.
    let placed = 0
    while (placed < cost.generic && this.demand((u) => u.paysGeneric)) placed++
    this.used += cost.pips.length + cost.generic
    return true
  }

  /** Sets apart the mana of every Signet still to be activated. */
  feed(prices: number[]): boolean {
    return prices.every((price, i) => {
      this.used += price
      return Array.from({ length: price }).every(() => this.demand((u) => u.stage <= i))
    })
  }

  /** The same allocation with this card cast as well, or null when it does not fit. */
  withSpell(cost: SpellCost): Allocation | null {
    if (this.used + manaOf(cost) > this.units.length) return null
    const next = new Allocation(this.units, this)
    for (const pip of cost.pips) if (!next.demand((u) => paysPip(u, pip))) return null
    next.used += manaOf(cost)
    return next
  }

  private demand(accepts: (unit: ManaUnit) => boolean): boolean {
    const candidates: number[] = []
    this.units.forEach((unit, i) => {
      if (accepts(unit)) candidates.push(i)
    })
    this.demands.push(candidates)
    if (this.assign(this.demands.length - 1, new Set())) return true
    this.demands.pop()
    return false
  }

  private assign(demand: number, seen: Set<number>): boolean {
    for (const unit of this.demands[demand]) {
      if (seen.has(unit)) continue
      seen.add(unit)
      const holder = this.owner[unit]
      if (holder < 0 || this.assign(holder, seen)) {
        this.owner[unit] = demand
        return true
      }
    }
    return false
  }
}

function allocate(table: ManaTable, cost: PendingCost): Allocation | null {
  const allocation = new Allocation(unitsOf(table))
  if (!allocation.payCost(cost) || !allocation.feed(table.feeds ?? [])) return null
  return table.owed ? allocation.withSpell(table.owed) : allocation
}

/** Whether the payment can be finished and all of `spells` still be cast with the rest. */
export function leavesOpen(table: ManaTable, cost: PendingCost, spells: SpellCost[]): boolean {
  let allocation = allocate(table, cost)
  for (const spell of spells) allocation = allocation?.withSpell(spell) ?? null
  return allocation !== null
}

/** How many of `spells` could each still be cast on its own once the payment is finished. */
export function optionsLeft(table: ManaTable, cost: PendingCost, spells: HandSpell[]): number {
  const allocation = allocate(table, cost)
  if (!allocation) return 0
  return spells.filter((spell) => spell.costs.some((c) => allocation.withSpell(c) !== null)).length
}

/** The spells that fit, each on its own, in what the payment leaves; only the costs that do. */
export function affordableSpells(table: ManaTable, cost: PendingCost, spells: HandSpell[]): HandSpell[] {
  const allocation = allocate(table, cost)
  if (!allocation) return []
  return spells.flatMap((spell) => {
    const costs = spell.costs.filter((c) => manaOf(c) > 0 && allocation.withSpell(c) !== null)
    return costs.length > 0 ? [{ ...spell, costs }] : []
  })
}

interface Haul {
  mana: number
  cards: number
  instantMana: number
  pips: number
}

/** Most mana spent this turn first, because an open land nobody can use is the waste this rule is
 *  about; then more cards; then, if an opponent has mana to act with, more of it at instant speed;
 *  then the most demanding colours, which leaves the easier card castable as well. */
const compare = (a: Haul, b: Haul) =>
  a.mana - b.mana || a.cards - b.cards || a.instantMana - b.instantMana || a.pips - b.pips

/**
 * The part of the hand worth keeping mana for: the best set of spells that can all be cast
 * together with what the payment leaves open. Costs come from `affordableSpells`.
 *
 * The answer holds from one prompt to the next. A tap that keeps this set castable can only make
 * other sets impossible, and the order of the search depends on nothing but the cards, so the
 * next prompt finds the same one.
 */
export function bestSpellsToKeep(table: ManaTable, cost: PendingCost, spells: HandSpell[], opponentCanAct: boolean): SpellCost[] {
  const start = allocate(table, cost)
  if (!start) return []
  const cheapest = (s: HandSpell) => Math.min(...s.costs.map(manaOf))
  const dearest = (s: HandSpell) => Math.max(...s.costs.map(manaOf))
  const byKey = (a: HandSpell, b: HandSpell) => (a.key < b.key ? -1 : 1)
  let combinations = 1
  const order = [...spells]
    .sort((a, b) => cheapest(a) - cheapest(b) || byKey(a, b))
    .filter((s) => (combinations *= s.costs.length + 1) <= MAX_COMBINATIONS)
    .sort((a, b) => dearest(b) - dearest(a) || byKey(a, b))
  const restMana = order.map((_, i) => order.slice(i).reduce((sum, s) => sum + dearest(s), 0))

  let best: Haul = { mana: 0, cards: 0, instantMana: 0, pips: 0 }
  let kept: SpellCost[] = []
  const visit = (i: number, allocation: Allocation, haul: Haul, taken: SpellCost[]) => {
    if (compare(haul, best) > 0) {
      best = haul
      kept = taken
    }
    if (i >= order.length || haul.mana + restMana[i] < best.mana) return
    for (const c of order[i].costs) {
      const next = allocation.withSpell(c)
      if (!next) continue
      visit(
        i + 1,
        next,
        {
          mana: haul.mana + manaOf(c),
          cards: haul.cards + 1,
          instantMana: haul.instantMana + (opponentCanAct && c.instant ? manaOf(c) : 0),
          pips: haul.pips + c.pips.length,
        },
        [...taken, c],
      )
    }
    visit(i + 1, allocation, haul, taken)
  }
  visit(0, start, best, [])
  return kept
}

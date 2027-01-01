import type { PoolKey } from './manaPayment'

export type ManaColor = 'W' | 'U' | 'B' | 'R' | 'G' | 'C'

export interface ManaPip {
  options: ManaColor[]
  /** {S}: any mana, as long as a snow source made it. */
  snow?: true
  /** {2/W}: the generic mana that pays it instead of its colour. */
  orGeneric?: number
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
  /** Made by a snow permanent. The view does not say it of floating mana. */
  snow?: true
  /** It could attack or block instead. */
  creature?: true
  /** It does not untap by itself (Mana Vault, Basalt Monolith). */
  staysTapped?: true
  /** MNA-16: made by the Signet activated in this place, counting from one. */
  stage?: number
}

const ALL_COLORS: ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C']

export const isManaColor = (s: string): s is ManaColor => (ALL_COLORS as string[]).includes(s)

export function parseRemainingManaCost(message: string): ParsedCost {
  const cost: ParsedCost = { generic: 0, pips: [], unresolved: [] }
  for (const match of (message ?? '').matchAll(/\{([^}]+)\}/g)) {
    const token = match[1].trim().toUpperCase()
    const hybrid = /^([WUBRGC])\/([WUBRG])(?:\/P)?$/.exec(token)
    const phyrexian = /^([WUBRG])\/P$/.exec(token)
    const monoHybrid = /^(\d+)\/([WUBRG])$/.exec(token)
    if (/^\d+$/.test(token)) cost.generic += Number(token)
    else if (isManaColor(token)) cost.pips.push({ options: [token] })
    else if (hybrid) cost.pips.push({ options: [hybrid[1] as ManaColor, hybrid[2] as ManaColor] })
    else if (phyrexian) cost.pips.push({ options: [phyrexian[1] as ManaColor] })
    else if (monoHybrid) cost.pips.push({ options: [monoHybrid[2] as ManaColor], orGeneric: Number(monoHybrid[1]) })
    else if (token === 'S') cost.pips.push({ options: [...ALL_COLORS], snow: true })
    else cost.unresolved.push(token)
  }
  return cost
}

/** Whether one mana of `source` can pay `pip`. */
export function paysPip(source: { produces: ManaColor[]; snow?: boolean }, pip: ManaPip): boolean {
  if (pip.snow && !source.snow) return false
  return source.produces.some((c) => pip.options.includes(c))
}

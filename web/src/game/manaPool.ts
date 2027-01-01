import type { PlayerView } from '../net/types'

/** MNA-12: whether a pool holds anything worth drawing. */
export function poolHasMana(pool: PlayerView['manaPool'] | undefined): boolean {
  if (!pool) return false
  return Object.values(pool).some((v) => typeof v === 'number' && v > 0)
}

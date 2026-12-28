import type { Page } from '@playwright/test'

export interface PoolReport {
  symbols: number
  /** What shares a symbol's place, painted over it or under it. */
  shared: string[]
}

/**
 * MNA-12: every floating mana pool on screen, with whatever is drawn at the same place as one of its
 * symbols. It reads the whole pile of elements under a grid of points, so a card over the mana and
 * mana over a card both count, and what an ancestor clips away does not.
 */
export function manaPools(page: Page): Promise<PoolReport[]> {
  return page.evaluate(() => {
    const THINGS =
      '.card-slot, .hand-card, .pile-slot, .hand-zone, .player-name, .life-counter, .player-avatar, .player-counter-badge, .command-zone, .spotlight-copy-head, button'
    // `elementsFromPoint` skips what takes no pointer, and most of what could be in the way does not.
    const reveal = document.createElement('style')
    reveal.textContent = '* { pointer-events: auto !important }'
    document.head.append(reveal)
    const pools = Array.from(document.querySelectorAll('.mana-inline'))
      .filter((pool) => {
        const r = pool.getBoundingClientRect()
        const list = pool.closest('.spotlight-panel-list')?.getBoundingClientRect()
        // A copy the panel has scrolled away is not on screen.
        return r.width > 0 && r.bottom <= Math.min(innerHeight, list?.bottom ?? innerHeight)
      })
      .map((pool) => {
        const symbols = Array.from(pool.querySelectorAll('.mana-inline-pip'))
        const shared = new Set<string>()
        for (const symbol of symbols) {
          const r = symbol.getBoundingClientRect()
          for (const fx of [0.08, 0.5, 0.92]) {
            for (const fy of [0.1, 0.5, 0.9]) {
              const pile = document.elementsFromPoint(r.x + r.width * fx, r.y + r.height * fy)
              // The centre has to be the symbol: a corner can fall outside the round corner of its button.
              if (fx === 0.5 && fy === 0.5 && !pile.some((el) => symbol.contains(el))) shared.add('not drawn')
              for (const el of pile) {
                const thing = el.closest(THINGS)
                if (thing && !thing.contains(pool) && !pool.contains(thing)) shared.add(String(thing.className))
              }
            }
          }
        }
        return { symbols: symbols.length, shared: [...shared] }
      })
    reveal.remove()
    return pools
  })
}

// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./ArenaBoard.css', import.meta.url)), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')

/** Every declaration written for one selector, in source order. */
function blocks(selector: string): string[] {
  const out: string[] = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].split(',').some((part) => part.trim() === selector)) out.push(m[2])
  }
  return out
}

describe('the pool of a board drawn whole that is not the player\'s own', () => {
  it('MNA-12: the pool is laid out under the chip, which is what the creatures make room for', () => {
    const chip = blocks('.board-zone.arena-own .arena-own-chip:has(> .arena-own-pool)').join('\n')
    expect(chip).toMatch(/flex-direction:\s*column/)
    expect(blocks('.arena-own-chip > .arena-own-pool').join('\n')).not.toMatch(/position:\s*absolute/)
    expect(blocks('.arena-own-chip > .arena-own-pool .mana-inline').join('\n')).toMatch(/repeat\(3, auto\)/)
  })
})

describe("an opponent's hand in the bottom row", () => {
  it('BRD-38: the fan is drawn whole wherever that row is, panel copy included', () => {
    const fan = blocks('.arena-own-row > .arena-opp-hand .hand-back-stack.is-fan').join('\n')
    expect(fan, 'the fan has a rule of its own').not.toBe('')
    expect(fan).toMatch(/height:\s*calc\(var\(--card-w[^)]*\)\s*\*\s*1\.4\)/)
    expect(fan).toMatch(/overflow:\s*visible/)
    // No selector may tuck it back: a copy in the panel is a miniature of the main area.
    expect(css).not.toMatch(/\.arena-opp-hand[^{]*\.is-fan[^{]*\{[^}]*overflow:\s*hidden/)
  })
})

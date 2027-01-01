// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./handCommander.css', import.meta.url)), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')

/** The declaration block of one selector, as written. */
function block(selector: string): string {
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (m[1].trim() === selector) return m[2]
  }
  return ''
}

/** How far outside the card its ring and its glow reach: the largest spread plus blur, in px. */
function shadowReach(body: string): number {
  const shadow = /box-shadow:\s*([^;]+);/.exec(body)![1]
  return Math.max(...[...shadow.matchAll(/0 0 (\d+)(?:px)?(?: (\d+)px)? /g)].map((m) => Number(m[1]) + Number(m[2] ?? 0)))
}

/** The four insets of a clip that is nothing but an inset: a corner listed after them that the
 *  browser cannot read drops the whole declaration, and the card shows entire. */
function clipInsets(body: string): string[] {
  return /clip-path:\s*inset\((-?\d+(?:px|%)?) (-?\d+(?:px|%)?) (-?\d+(?:px|%)?) (-?\d+(?:px|%)?)\);/.exec(body)?.slice(1) ?? []
}

describe('the commander of a hand drawn as a zone', () => {
  it('BRD-34: a watched seat and a panel copy read it as the top half of a bigger card', () => {
    const slot = block('.hand-zone > .hand-zone-commander')
    expect(slot, 'the zone commander has a rule of its own').not.toBe('')
    expect(slot).toMatch(/--cmd-w:\s*calc\(var\(--card-w[^)]*\)[^)]*\)\s*\*\s*1\.[0-9]+\)/)
    expect(slot).toMatch(/height:\s*calc\(var\(--cmd-w\)\s*\*\s*88\s*\/\s*63\s*\*\s*0\.5\)/)
    expect(slot).toMatch(/width:\s*var\(--cmd-w\)/)
  })

  it('BRD-34: the card keeps its height in that box and hangs from its top edge', () => {
    const card = block('.hand-zone > .hand-zone-commander .hand-trailing-card')
    expect(card).toMatch(/height:\s*calc\(var\(--cmd-w\)\s*\*\s*88\s*\/\s*63\)/)
    expect(card).toMatch(/inset:\s*0 0 auto 0/)
  })

  it('BRD-34: only the top half shows, with room over it and beside it for the gold ring and its glow', () => {
    const card = block('.hand-zone > .hand-zone-commander .hand-trailing-card')
    const reach = shadowReach(block('.hand-commander .hand-trailing-card'))
    expect(reach, 'the ring and the glow are there to be kept').toBeGreaterThan(0)
    const [top, right, bottom, left] = clipInsets(card)
    expect(bottom).toBe('50%')
    for (const side of [top, right, left]) {
      expect(side).toMatch(/^-\d+px$/)
      expect(-parseFloat(side)).toBeGreaterThanOrEqual(reach)
    }
  })
})

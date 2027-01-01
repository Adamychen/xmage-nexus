// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./HandBar.css', import.meta.url)), 'utf8')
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

describe('the commander drawn with the fan', () => {
  it('BRD-34: the commander is a card wider than the hand\'s, on a box of half its height', () => {
    const slot = block('.hand-bar .hand-card-slot.hand-trailing')
    expect(slot, 'the trailing slot has a rule of its own').not.toBe('')
    // Wider than a hand card, and a box half the card's height: the piles' own shape (BRD-32).
    expect(slot).toMatch(/--cmd-w:\s*calc\(var\(--card-w[^)]*\)\s*\*\s*1\.[0-9]+\)/)
    expect(slot).toMatch(/height:\s*calc\(var\(--cmd-w\)\s*\*\s*88\s*\/\s*63\s*\*\s*0\.5\)/)
  })

  it('BRD-34: the box keeps its width in a tight row, so the card never spills out of it', () => {
    const slot = block('.hand-bar .hand-card-slot.hand-trailing')
    // The bar lays out one card per slot: without this the wider slot is the one the row shrinks.
    expect(slot).toMatch(/flex:\s*0 0 var\(--cmd-w\)/)
  })

  it('BRD-34: the commander takes no tuck of its own, because the box is already the half', () => {
    const card = block('.hand-bar .hand-card-slot.hand-trailing .hand-trailing-card')
    // The fan's pose sinks a card below the board edge; stacked on the half it left a sliver.
    expect(card).toMatch(/transform:\s*translateY\(calc\(-1 \* var\(--rise, 0px\)\)\)/)
    expect(card).not.toMatch(/var\(--sink/)
    expect(card).not.toMatch(/rotate\(/)
  })

  it('BRD-34: the card keeps its height inside that box and hangs from its top edge', () => {
    const card = block('.hand-bar .hand-card-slot.hand-trailing .hand-trailing-card')
    expect(card).toMatch(/height:\s*calc\(var\(--cmd-w\)\s*\*\s*88\s*\/\s*63\)/)
    // Anchored to the top of the box, so what shows is the top half: the name and the art.
    expect(card).toMatch(/inset:\s*0 0 auto 0/)
  })

  it('BRD-34: only the top half shows, with room over it and beside it for the gold ring and its glow', () => {
    const card = block('.hand-bar .hand-card-slot.hand-trailing .hand-trailing-card')
    const reach = shadowReach(card)
    expect(reach, 'the ring and the glow are there to be kept').toBeGreaterThan(0)
    const [top, right, bottom, left] = clipInsets(card)
    expect(bottom).toBe('50%')
    for (const side of [top, right, left]) {
      expect(side).toMatch(/^-\d+px$/)
      expect(-parseFloat(side)).toBeGreaterThanOrEqual(reach)
    }
  })
})

describe('the card pointed at', () => {
  it('HND-3: no pose of the fan hangs on the browser hover, which the grown card would keep to itself', () => {
    expect(css).not.toMatch(/hand-card-slot[\w.-]*:hover/)
    expect(css).not.toMatch(/\.hand-bar:hover/)
  })

  it('HND-3: the neighbours of the grown card stay where they are', () => {
    expect(css).not.toMatch(/--shift/)
    expect(css).not.toMatch(/\.is-grown\s*[+~]/)
  })

  it('HND-1, HND-3: a card takes the pointer beyond its picture only while the hand is pointed at', () => {
    const pads = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /hand-card-slot[^,{]*::before/.test(m[1]))
    expect(pads.length).toBeGreaterThan(0)
    for (const pad of pads) expect(pad[1].trim()).toMatch(/^\.hand-bar\.is-pointed /)
  })
})

describe('BRD-34: the commander at the end of the fan answers a hover', () => {
  const bar = readFileSync(fileURLToPath(new URL('./HandBar.css', import.meta.url)), 'utf8')

  it('BRD-34: pointing at it grows the picture and its cost together, from its own bottom edge', () => {
    const hover = /\.hand-bar \.hand-card-slot\.hand-trailing\.is-grown \.hand-trailing-card,\s*\n\.hand-bar \.hand-card-slot\.hand-trailing\.is-grown \.hand-card-cost \{([^}]*)\}/.exec(bar)
    expect(hover, 'the picture and the cost share one hover pose').not.toBeNull()
    expect(hover![1]).toMatch(/scale\(var\(--cmd-hover-scale\)\)/)
    expect(hover![1]).toMatch(/translateY\(calc\(-0\.7 \* var\(--cmd-w\)\)\)/)
  })

  it('BRD-34: the whole card shows while it is pointed at', () => {
    const grown = /\.hand-bar \.hand-card-slot\.hand-trailing\.is-grown \.hand-trailing-card \{([^}]*)\}/.exec(bar)
    expect(grown![1]).toMatch(/clip-path:\s*none/)
  })

  it('BRD-34: its cost hangs from the card it belongs to, not from the slot', () => {
    const cost = /\.hand-bar \.hand-card-slot\.hand-trailing \.hand-card-cost \{([^}]*)\}/.exec(bar)
    expect(cost, 'the commander poses its own cost').not.toBeNull()
    expect(cost![1]).toMatch(/width:\s*var\(--cmd-w\)/)
    expect(cost![1]).toMatch(/top:\s*0/)
    expect(cost![1]).toMatch(/bottom:\s*auto/)
  })
})

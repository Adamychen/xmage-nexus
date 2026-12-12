// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')
const zone = strip(readFileSync(fileURLToPath(new URL('./BoardZone.css', import.meta.url)), 'utf8'))
const arena = strip(readFileSync(fileURLToPath(new URL('./ArenaBoard.css', import.meta.url)), 'utf8'))

/** Every declaration block whose selector list mentions a band of the board. */
function bandBlocks(css: string): Array<{ selector: string; body: string }> {
  const blocks: Array<{ selector: string; body: string }> = []
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim()
    if (!/\.(bz|oz|pz)-band|\.(bz|oz|pz)-marquee/.test(selector)) continue
    blocks.push({ selector, body: m[2] })
  }
  return blocks
}

function declarations(body: string): Array<[string, string]> {
  return body
    .split(';')
    .map((line) => line.split(':'))
    .filter((parts) => parts.length >= 2)
    .map((parts) => [parts[0].trim(), parts.slice(1).join(':').trim()] as [string, string])
}

/** A declaration that puts ink on the band itself: a fill, a visible edge or a shadow. */
function paints([prop, value]: [string, string]): boolean {
  const paintable = /^(background|background-color|background-image|box-shadow|border|border-(top|right|bottom|left)(-[a-z]+)?)$/
  if (!paintable.test(prop)) return false
  if (/^(none|0|transparent)$/.test(value)) return false
  return !value.includes('transparent')
}

describe('the bands a board lays its cards in', () => {
  it('BRD-60: no band paints a box, a tint or a halo of its own', () => {
    const offenders = bandBlocks(zone)
      .filter(({ body }) => declarations(body).some(paints))
      .map(({ selector }) => selector)
    expect(offenders).toEqual([])
  })

  it('BRD-60: an empty band draws nothing at all', () => {
    const empty = [...zone.matchAll(/([^{}]*:empty[^{}]*)\{([^{}]*)\}/g)]
      .filter(([, selector]) => /-band/.test(selector))
      .filter(([, , body]) => declarations(body).some(paints))
      .map(([, selector]) => selector.trim())
    expect(empty).toEqual([])
  })
})

describe('the planeswalker zone of the own Arena board', () => {
  it('BRD-33: a zone of a single line stands in the middle of the height it was given', () => {
    const block = /\.bz-marquee-band:not\(\[data-band-lines\]\) \{([^}]*)\}/.exec(arena)?.[1] ?? ''
    expect(block, 'a one-line marquee band has a rule of its own').not.toBe('')
    expect(block).toMatch(/align-content:\s*center/)
    expect(block).toMatch(/align-items:\s*center/)
  })

  it('BRD-33: two lines or more still hang from the top', () => {
    const block = /\.board-zone\.arena-own \.bz-band\.bz-marquee-band \{([^}]*)\}/.exec(arena)?.[1] ?? ''
    expect(block).toMatch(/align-content:\s*flex-start/)
  })
})

describe('a pile of identical permanents', () => {
  it('BRD-20: from the sixth copy on the backs sit on each other, so the pile keeps five edges', () => {
    const blocks = [...zone.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .filter((m) => /\.stack-group[^{]*\.card-slot[^{]*:nth-child\(n \+ 6\)/.test(m[1]))
    expect(blocks.length, 'the pile caps the edges it shows').toBeGreaterThan(0)
    const body = blocks.map((m) => m[2]).join('\n')
    expect(body).toMatch(/margin-left:\s*calc\(-1 \* var\(--card-w\)\)/)
    // The cap must reach the variants that overlap by their own amount, tapped and compact included.
    const selectors = blocks.map((m) => m[1]).join(',')
    expect(selectors).toMatch(/token-pile/)
    expect(selectors).toMatch(/card-style-compact/)
    expect(selectors).toMatch(/tap-tilted/)
  })
})

/** The bodies of every block of the seat's sheet whose selector list contains exactly this selector. */
function rulesFor(selector: string): string[] {
  return [...zone.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').map((one) => one.trim()).includes(selector))
    .map((m) => m[2])
}

/** The same, for the blocks that sit inside the reduced-motion query. */
function reducedMotionRulesFor(selector: string): string[] {
  const queries = zone.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g) ?? []
  return queries.flatMap((block) => [...block.matchAll(/([^{}@]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').map((one) => one.trim()).includes(selector))
    .map((m) => m[2]))
}

describe('the mat of whoever is playing', () => {
  it('BRD-73: the light travels the whole edge and the hairline shows the path it runs', () => {
    const light = rulesFor('.bz-turn-sweep-light').join('\n')
    expect(light, 'the light is a dash shorter than the edge').toMatch(/stroke-dasharray:\s*\d+\s+\d+/)
    expect(light, 'and it is moved by an animation that never ends').toMatch(/animation:\s*bzTurnSweep[^;]*infinite/)
    expect(zone, 'which walks the dash round the whole path').toMatch(/@keyframes\s+bzTurnSweep\s*\{[^}]*stroke-dashoffset/)
    expect(rulesFor('.bz-turn-sweep-track').join('\n'), 'the hairline is drawn under it').toMatch(/stroke:/)
  })

  it('BRD-73: FX-3, the loop divides by the animation speed', () => {
    expect(rulesFor('.bz-turn-sweep-light').join('\n')).toMatch(/animation:\s*bzTurnSweep\s+calc\([^)]*var\(--fx-speed/)
  })

  it('BRD-73: FX-1 and FX-2, with the effects off or reduced motion nothing travels', () => {
    expect(rulesFor('html.fx-off .bz-turn-sweep-light').join('\n'), 'the effects switch stops it').toMatch(/animation:\s*none/)
    expect(reducedMotionRulesFor('.bz-turn-sweep-light').join('\n'), 'and so does reduced motion').toMatch(/animation:\s*none/)
    for (const body of [...rulesFor('html.fx-off .bz-turn-sweep-light'), ...reducedMotionRulesFor('.bz-turn-sweep-light')]) {
      expect(body, 'the still edge keeps its whole line lit').toMatch(/stroke-dasharray:\s*none/)
    }
  })

  it('BRD-73: the light is painted over the mat and catches no clicks', () => {
    const wrap = rulesFor('.bz-turn-sweep').join('\n')
    expect(wrap).toMatch(/position:\s*absolute/)
    expect(wrap).toMatch(/inset:\s*0/)
    expect(wrap).toMatch(/pointer-events:\s*none/)
  })
})

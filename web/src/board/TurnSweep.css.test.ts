// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./TurnSweep.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const seat = readFileSync(fileURLToPath(new URL('./BoardZone.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const panel = readFileSync(fileURLToPath(new URL('./SpotlightBoard.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

/** The bodies of every block whose selector list contains exactly this selector. */
function rulesFor(source: string, selector: string): string[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').map((one) => one.trim()).includes(selector))
    .map((m) => m[2])
}

/** The bodies of the blocks for this selector that sit inside the reduced-motion query. */
function reducedMotionRulesFor(selector: string): string[] {
  const queries = css.match(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g) ?? []
  return queries.flatMap((block) => [...block.matchAll(/([^{}@]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').map((one) => one.trim()).includes(selector))
    .map((m) => m[2]))
}

describe('the edge of whoever is playing', () => {
  it('BRD-74: a light travels the whole edge over a line that shows its path', () => {
    const light = rulesFor(css, '.turn-sweep-light').join('\n')
    expect(light, 'the light is a dash shorter than the edge').toMatch(/stroke-dasharray:\s*\d+\s+\d+/)
    expect(light, 'and it is moved by an animation that never ends').toMatch(/animation:\s*turnSweep[^;]*infinite/)
    expect(css, 'which walks the dash round the whole path').toMatch(/@keyframes\s+turnSweep\s*\{[^}]*stroke-dashoffset/)
    const track = rulesFor(css, '.turn-sweep-track').join('\n')
    expect(track, 'the line under it is the light\'s own gold, thinned').toMatch(/stroke:\s*color-mix\(in srgb, var\(--gold-300\)/)
    expect(light, 'which is the colour the light itself is drawn in').toMatch(/stroke:\s*var\(--gold-300\)/)
    expect(track.match(/stroke-width:\s*([^;]+)/)?.[1], 'and is as wide as the light, which stands out by brightness')
      .toBe(light.match(/stroke-width:\s*([^;]+)/)?.[1])
  })

  it('BRD-74: FX-3, the loop divides by the animation speed', () => {
    expect(rulesFor(css, '.turn-sweep-light').join('\n')).toMatch(/animation:\s*turnSweep\s+calc\([^)]*var\(--fx-speed/)
  })

  it('BRD-74: FX-1 and FX-2, with the effects off or reduced motion nothing travels', () => {
    const off = rulesFor(css, 'html.fx-off .turn-sweep-light')
    const still = reducedMotionRulesFor('.turn-sweep-light')
    expect(off.join('\n'), 'the effects switch stops it').toMatch(/animation:\s*none/)
    expect(still.join('\n'), 'and so does reduced motion').toMatch(/animation:\s*none/)
    for (const body of [...off, ...still]) {
      expect(body, 'the still edge keeps its whole line lit').toMatch(/stroke-dasharray:\s*none/)
    }
  })

  it('BRD-74: it is painted over what it frames and catches no clicks', () => {
    const wrap = rulesFor(css, '.turn-sweep').join('\n')
    expect(wrap).toMatch(/position:\s*absolute/)
    expect(wrap).toMatch(/pointer-events:\s*none/)
  })

  it('BRD-74: the line is drawn whole, not cut against the box it is painted on', () => {
    const wrap = rulesFor(css, '.turn-sweep').join('\n')
    expect(wrap, 'it sits half a stroke inside what it frames').toMatch(/inset:\s*calc\(var\(--sweep-w\)\s*\/\s*2\)/)
    expect(wrap, 'and takes that off its own size, which a drawing never gets from two insets').toMatch(/width:\s*calc\(100% - var\(--sweep-w\)\)/)
    expect(wrap, 'in both directions').toMatch(/height:\s*calc\(100% - var\(--sweep-w\)\)/)
    expect(wrap, 'and what falls outside it is shown, not clipped').toMatch(/overflow:\s*visible/)
    expect(rulesFor(css, '.turn-sweep rect').join('\n'), 'its corners stay concentric with the ones it follows').toMatch(/rx:\s*max\(0px,\s*calc\(var\(--sweep-r[^)]*\)\s*-\s*var\(--sweep-w\)\s*\/\s*2\)\)/)
  })

  it('BRD-74: in the main area the seat gives the line its own corners, with priority and without', () => {
    for (const selector of ['.board-zone[data-turn]', '.board-zone[data-priority]']) {
      const body = rulesFor(seat, selector).join('\n')
      expect(body, `${selector} sets the radius the line follows`).toMatch(/--sweep-r:\s*var\(--r-xl\)/)
      expect(body.match(/border-radius:[^;]+/g), `${selector} is rounded by that radius and no other`)
        .toEqual(['border-radius: var(--sweep-r)'])
    }
  })

  it('BRD-74: the blue line of priority is not drawn under the gold one', () => {
    const both = rulesFor(seat, '.board-zone[data-turn][data-priority]:not(.spotlight-copy-slot *)').join('\n')
    expect(both, 'a big seat with both frames draws one line').toMatch(/outline-color:\s*transparent/)
    expect(rulesFor(seat, '.board-zone[data-priority]').join('\n'), 'priority alone draws its blue line')
      .toMatch(/outline:\s*2px solid rgb\(var\(--priority-rgb\)/)
  })

  it('BRD-74: in the panel the frame is the only gold on the cell that is playing', () => {
    const head = rulesFor(panel, '.spotlight-copy-head.is-active').join('\n')
    expect(head, 'the head of that seat keeps the hairline every other head has').not.toMatch(/gold/)
  })

  it('BRD-74: in the panel the cell wears the frame and the seat inside it does not', () => {
    expect(rulesFor(panel, '.spotlight-copy-item').join('\n'), 'the cell is the box the frame is laid on').toMatch(/position:\s*relative/)
    expect(rulesFor(panel, '.spotlight-copy-slot .turn-sweep').join('\n'), 'the seat inside leaves it to the cell').toMatch(/display:\s*none/)
    const cell = rulesFor(panel, '.spotlight-copy-item > .turn-sweep').join('\n')
    expect(cell, 'a smaller cell draws a wider line').toMatch(/--sweep-w:/)
    expect(cell, 'and follows the cell corners').toMatch(/--sweep-r:/)
  })

  it('BRD-74: the cell keeps its frame to itself, so it is never painted over the own hand', () => {
    expect(rulesFor(panel, '.spotlight-copy-item').join('\n')).toMatch(/isolation:\s*isolate/)
  })
})

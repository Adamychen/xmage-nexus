// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./PhaseLadder.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
const glyph = readFileSync(fileURLToPath(new URL('./PhaseGlyph.tsx', import.meta.url)), 'utf8')

/** The bodies of every block whose selector list contains exactly this selector. */
function rulesFor(selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').map((one) => one.trim()).includes(selector))
    .map((m) => m[2])
}

/** Every block whose selector list contains a selector ending in this one. */
function rulesEndingIn(selector: string): string[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').some((one) => one.trim().endsWith(selector)))
    .map((m) => m[2])
}

describe('the rail the phase icons are strung on', () => {
  it('BRD-62: each icon is drawn over a halo of itself, so the rail runs behind it', () => {
    expect(glyph, 'the drawing carries the halo, so it is centred with the icon it hides the rail for').toMatch(/className="phase-glyph-halo"/)
    expect(glyph, 'and the mark itself is a layer of its own').toMatch(/className="phase-glyph-ink"/)
    const halo = rulesFor('.phase-glyph-halo *').join('\n')
    expect(halo, 'the halo wears the plate the step stands on').toMatch(/stroke:\s*var\(--step-plate\)/)
    expect(halo, 'filled with it too, so a tinted shape covers the line as well').toMatch(/fill:\s*var\(--step-plate\)/)
    expect(halo, 'and fatter than the drawing, or the line would show at its sides').toMatch(/stroke-width:\s*[3-9]/)
  })

  it('BRD-62: every state that paints a step names the colour its halo must wear', () => {
    for (const selector of ['.ladder-step', '.ladder-step.is-current']) {
      expect(rulesFor(selector).join('\n'), `${selector} declares the plate under it`).toMatch(/--step-plate:/)
    }
    const current = rulesFor('.ladder-step.is-current').join('\n')
    expect(current, 'the lit step paints that same plate').toMatch(/background:\s*color-mix/)
  })

  it('BRD-62: dimming a step dims its mark, never the plate that hides the rail', () => {
    for (const state of ['.ladder-step.is-past', '.ladder-step.is-static']) {
      expect(rulesFor(state).join('\n'), `${state} does not fade the whole step`).not.toMatch(/opacity:/)
    }
    const dimmed = rulesEndingIn('.phase-glyph-ink').map((body) => body).join('\n')
    expect(dimmed, 'the mark is what fades').toMatch(/opacity:\s*0\.38/)
    expect(dimmed, 'and so does the one of a step that takes no click').toMatch(/opacity:\s*0\.72/)
  })
})

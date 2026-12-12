// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const recap = read('./TurnRecapStrip.css')
const shell = read('../board/BoardShell.css')
const stack = read('../board/StackZone.css')
const arrows = read('../board/CombatArrowsOverlay.css')

/** The bodies of every block whose selector list contains exactly this selector. */
function rulesFor(source: string, selector: string): string[] {
  return [...source.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].split(',').map((one) => one.trim()).includes(selector))
    .map((m) => m[2])
}

/** The layer a selector is painted on, as a number, or null when it declares none. */
function layerOf(source: string, selector: string): number | null {
  const found = rulesFor(source, selector).join('\n').match(/z-index:\s*(\d+)/)
  return found ? Number(found[1]) : null
}

describe('the turn recap over the board', () => {
  it('BRD-75: the recap is painted over the strip it is drawn on top of', () => {
    const strip = layerOf(shell, '.board-shell-top-strip')
    expect(strip, 'the board draws its top strip on a layer of its own').toBe(30)
    expect(layerOf(recap, '.turn-recap'), 'and the recap sits over it, so it answers its own clicks').toBeGreaterThan(strip!)
  })

  it('BRD-75: and under the stack and the arrows, which are in front of the board on purpose', () => {
    const layer = layerOf(recap, '.turn-recap')!
    const tall = layerOf(stack, '.stack-zone')
    const beams = layerOf(arrows, '.combat-arrows-overlay')
    expect(tall, 'the stack is drawn over the board on purpose when it is tall').toBe(38)
    expect(beams, 'and an arrow is drawn over everything the board paints (TGT-10)').toBe(39)
    expect(layer, 'a tall stack still rises over the recap').toBeLessThan(tall!)
    expect(layer, 'and so do the combat arrows').toBeLessThan(beams!)
  })
})

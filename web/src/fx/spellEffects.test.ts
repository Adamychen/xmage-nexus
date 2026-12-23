import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setState } from '../state/state'
import { ALL_IDENTITIES } from './spellIdentity'
import { VfxEngine } from './vfxEngine'

const from = { x: 100, y: 500 }
const target = { left: 400, top: 200, width: 100, height: 140 }

/** What is on the canvas now, by shape and colour. */
function onScreen(engine: VfxEngine): string[] {
  const { vines, washes, bolts, beams, discs } = engine.spells
  return [
    ...engine.sprites.map((s) => `${s.kind}:${s.color}`),
    ...vines.map((v) => `vine:${v.colors.join('/')}`),
    ...washes.map((w) => `wash:${w.color}`),
    ...beams.map((b) => `beam:${b.color}`),
    ...bolts.map(() => 'bolt'),
    ...discs.map(() => 'disc'),
  ]
}

function run(engine: VfxEngine, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 0.016) engine.step(0.016)
}

/** What a spell draws, as a sorted list of texture and colour, watched from launch to the end. */
function signature(identity: string): string {
  const engine = new VfxEngine()
  const seen = new Set<string>()
  const watch = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.016) {
      engine.step(0.016)
      onScreen(engine).forEach((name) => seen.add(name))
    }
  }
  const flight = engine.spell(from, target, identity, 0.3)
  watch(0.3)
  flight.land()
  watch(1)
  return [...seen].sort().join(' ')
}

describe('spell effects', () => {
  let engine: VfxEngine

  beforeEach(() => {
    engine = new VfxEngine()
    setState({ settings: { effects: true, animationSpeed: 1 } as never })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it.each(ALL_IDENTITIES)('FX-18: %s draws its flight and its impact, and leaves the target clear within a second', (identity) => {
    const flight = engine.spell(from, target, identity, 0.3)
    run(engine, 0.2)
    expect(engine.activeCount(), 'in flight').toBeGreaterThan(3)
    run(engine, 0.6)
    const waiting = engine.activeCount()
    flight.land()
    run(engine, 0.05)
    expect(engine.activeCount(), 'impact').toBeGreaterThan(waiting + 5)
    run(engine, 1)
    expect(engine.hasActiveEffects(), 'gone after a second').toBe(false)
  })

  it('FX-18: no two colour identities look the same', () => {
    const byLook = new Map<string, string[]>()
    for (const identity of ALL_IDENTITIES) {
      const look = signature(identity)
      byLook.set(look, [...(byLook.get(look) ?? []), identity])
    }
    expect([...byLook.values()].filter((ids) => ids.length > 1)).toEqual([])
  })

  it('FX-6: the impact waits for the landing, however late it comes', () => {
    const flight = engine.spell(from, target, 'R', 0.3)
    run(engine, 2)
    expect(onScreen(engine)).not.toContain('wash:fire')
    flight.land()
    engine.step(0.016)
    expect(onScreen(engine)).toContain('wash:fire')
  })

  it('lands where the target is now, and where it was last seen when it has left the screen', () => {
    const moved = { left: 900, top: 50, width: 100, height: 140 }
    const washes = () => engine.spells.washes.map((w) => w.rect)
    engine.spell(from, target, 'U', 0.3).land(moved)
    expect(washes()).toEqual([moved])
    engine.clear()
    engine.spell(from, target, 'U', 0.3).land(null)
    expect(washes()).toEqual([target])
  })

  it('draws nothing when it lands after the game was left, or twice', () => {
    const flight = engine.spell(from, target, 'WUBRG', 0.3)
    run(engine, 0.1)
    engine.clear()
    flight.land()
    expect(engine.hasActiveEffects()).toBe(false)
    const again = engine.spell(from, target, 'W', 0.3)
    again.land()
    again.land()
    expect(engine.spells.washes).toHaveLength(1)
  })

  it('ten at once keep to the sprite budget and all of them hit', () => {
    const flights = Array.from({ length: 10 }, (_, i) => engine.spell(from, { ...target, left: 90 * i }, 'WUBRG', 0.3))
    let peak = 0
    const watch = () => {
      for (let t = 0; t < 0.3; t += 0.016) {
        engine.step(0.016)
        peak = Math.max(peak, engine.activeCount())
      }
    }
    watch()
    flights.forEach((flight) => flight.land())
    expect(engine.spells.washes).toHaveLength(10)
    watch()
    expect(peak).toBeLessThan(1000)
  })

  it('FX-18: a spell that crosses the whole board leaves a trail, not a line of dots', () => {
    engine.spell({ x: 1500, y: 600 }, { left: 300, top: 200, width: 100, height: 140 }, 'U', 0.48)
    run(engine, 0.3)
    const xs = engine.sprites.filter((s) => s.kind === 'glow' && s.color === 'water').map((s) => s.x).sort((a, b) => a - b)
    const gaps = xs.slice(1).map((x, i) => x - xs[i]!)
    expect(Math.max(...gaps)).toBeLessThan(16)
  })

  it('FX-18: an effect on a wide player bar stays the size of a card', () => {
    const bar = { left: 0, top: 0, width: 900, height: 60 }
    engine.spell(from, bar, 'G', 0.3).land()
    run(engine, 0.1)
    const xs = engine.spells.vines.flatMap((v) => v.points).filter((p) => p.y < 100).map((p) => p.x)
    expect(xs.length).toBeGreaterThan(0)
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(260)
  })

  it('spells cast while the tab is hidden do not pile up for the return', () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    const inFlight = engine.spell(from, target, 'R', 0.3)
    inFlight.land()
    expect(engine.hasActiveEffects()).toBe(false)
    hidden.mockReturnValue(false)
    const left = engine.spell(from, target, 'R', 0.3)
    hidden.mockReturnValue(true)
    left.land()
    expect(engine.spells.washes).toHaveLength(0)
    hidden.mockRestore()
  })

  it('FX-1, FX-2: draws nothing with effects off or reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    engine.spell(from, target, 'R', 0.3).land()
    expect(engine.hasActiveEffects()).toBe(false)
    vi.unstubAllGlobals()
    setState({ settings: { effects: false, animationSpeed: 1 } as never })
    engine.spell(from, target, 'R', 0.3).land()
    expect(engine.hasActiveEffects()).toBe(false)
  })
})

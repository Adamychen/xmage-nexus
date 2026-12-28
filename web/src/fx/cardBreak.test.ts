import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setState } from '../state/state'
import type { DeathStyle } from './cardBreak'
import { VfxEngine } from './vfxEngine'

const STYLES: DeathStyle[] = ['shatter', 'burn', 'wither', 'light']
const box = { cx: 300, cy: 300, w: 90, h: 126, rotated: false }

function run(engine: VfxEngine, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 0.016) engine.step(0.016)
}

describe('card breaks', () => {
  let engine: VfxEngine

  beforeEach(() => {
    engine = new VfxEngine()
    setState({ settings: { effects: true, animationSpeed: 1 } as never })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each(STYLES)('FX-19: %s comes apart and is gone within a second', (style) => {
    engine.breakCard(null, box, style)
    run(engine, 0.45)
    expect(engine.breaks).toHaveLength(1)
    expect(engine.sprites.length, 'it throws light or dust').toBeGreaterThan(0)
    run(engine, 0.6)
    expect(engine.breaks).toHaveLength(0)
    expect(engine.hasActiveEffects()).toBe(false)
  })

  it('FX-19: many cards dying at once break into fewer pieces each, and all of them break', () => {
    engine.breakCard(null, box, 'shatter')
    const alone = engine.breaks[0]!.pieceCount
    engine.clear()
    for (let i = 0; i < 20; i++) engine.breakCard(null, { ...box, cx: 60 * i }, 'shatter')
    expect(engine.breaks).toHaveLength(20)
    expect(engine.breaks.at(-1)!.pieceCount).toBeLessThan(alone / 2)
    expect(engine.breaks.at(-1)!.pieceCount).toBeGreaterThan(5)
  })

  it('sends a wisp of light to the pile, and nothing when it has nowhere to go', () => {
    engine.wisp({ x: 0, y: 0 }, { x: 400, y: 0 }, 'burn', 0.4)
    run(engine, 0.1)
    expect(engine.sprites, 'it waits for the card to begin to go').toHaveLength(0)
    run(engine, 0.2)
    expect(engine.sprites.some((s) => s.x > 60 && s.x < 340)).toBe(true)
    run(engine, 1)
    expect(engine.hasActiveEffects()).toBe(false)
  })

  it('FX-1, FX-2: nothing breaks with effects off, reduced motion or a hidden tab', () => {
    const all = () => {
      STYLES.forEach((style) => engine.breakCard(null, box, style))
      engine.wisp({ x: 0, y: 0 }, { x: 9, y: 9 }, 'light', 0.3)
      expect(engine.hasActiveEffects()).toBe(false)
    }
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    all()
    vi.unstubAllGlobals()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    all()
    vi.restoreAllMocks()
    setState({ settings: { effects: false, animationSpeed: 1 } as never })
    all()
  })
})

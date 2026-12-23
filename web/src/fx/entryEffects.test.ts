import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setState } from '../state/state'
import { VfxEngine } from './vfxEngine'

const look = { colors: ['curse', 'fire'] as const, legendary: true, mythic: true }
const stage = { ...look, from: { left: 900, top: 200, width: 160, height: 224 }, at: { x: 500, y: 300 }, height: 400, rise: 0.34, hold: 0.82, drop: 0.17 }
const rect = { left: 300, top: 400, width: 90, height: 126 }

function run(engine: VfxEngine, seconds: number) {
  for (let t = 0; t < seconds - 1e-9; t += 0.016) engine.step(0.016)
}

describe('entrances', () => {
  let engine: VfxEngine
  beforeEach(() => {
    engine = new VfxEngine()
    setState({ settings: { effects: true, animationSpeed: 1 } as never })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('FX-20: the darkness lasts as long as the entrance and lifts after it', () => {
    engine.entrance(stage)
    run(engine, 1.3)
    expect(engine.acts).toHaveLength(1)
    run(engine, 0.7)
    expect(engine.acts).toHaveLength(0)
  })

  it('FX-20: the light follows the card down, and the darkness leaves the landed card in view', () => {
    const entrance = engine.entrance(stage)!
    run(engine, 1.2)
    const ctx = { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), createRadialGradient: () => ({ addColorStop: vi.fn() }), beginPath: vi.fn(), moveTo: vi.fn(), arc: vi.fn(), rect: vi.fn(), fill: vi.fn() }
    entrance.follow({ x: 320, y: 410 })
    entrance.draw(ctx as never)
    expect(ctx.translate).toHaveBeenLastCalledWith(320, 410)
    expect(ctx.rect).toHaveBeenCalledTimes(1)
    entrance.land(rect)
    entrance.draw(ctx as never)
    expect(ctx.rect).toHaveBeenLastCalledWith(300, 400, 90, 126)
    expect(ctx.fill).toHaveBeenCalledWith('evenodd')
  })

  it('FX-20: it can be cut short, and then the darkness lifts at once', () => {
    const entrance = engine.entrance(stage)
    run(engine, 0.6)
    entrance!.end()
    for (let frame = 0; frame < 4; frame++) engine.step(0.001)
    expect(engine.acts).toHaveLength(0)
  })

  it('FX-20: the landing throws light and leaves nothing behind', () => {
    engine.entranceLanding(rect, look, [])
    run(engine, 0.1)
    expect(engine.sprites.length).toBeGreaterThan(30)
    run(engine, 1.4)
    expect(engine.hasActiveEffects()).toBe(false)
  })

  it('FX-1, FX-2: nothing with effects off, reduced motion or a hidden tab, and leaving the game clears it', () => {
    const none = () => {
      engine.entrance(stage)
      engine.entranceLanding(rect, look, [])
      expect(engine.hasActiveEffects()).toBe(false)
    }
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    none()
    vi.unstubAllGlobals()
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    none()
    vi.restoreAllMocks()
    engine.entrance(stage)
    engine.entranceLanding(rect, look, [])
    engine.clear()
    setState({ settings: { effects: false, animationSpeed: 1 } as never })
    none()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearProjectiles, getProjectiles, projectileFlightMs, spawnProjectile } from './projectileFx'
import { soundManager } from '../audio/soundManager'
import { vfx } from '../fx/vfxEngine'
import { setState } from '../state/state'

const rect = (left: number, top: number, width = 80, height = 112): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => {} } as DOMRect)

describe('projectileFlightMs', () => {
  it('grows with distance and stays within bounds', () => {
    expect(projectileFlightMs(0)).toBe(260)
    expect(projectileFlightMs(400)).toBeGreaterThan(projectileFlightMs(100))
    expect(projectileFlightMs(10_000)).toBe(480)
  })
})

describe('spawnProjectile', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearProjectiles()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('launches from the source centre and records the target measured at launch', () => {
    const ms = spawnProjectile(rect(0, 0), () => rect(300, 0), ['r'])
    const [p] = getProjectiles()
    expect(ms).toBe(p.duration)
    expect(p.from).toEqual({ x: 40, y: 56 })
    expect(p.to0).toEqual({ x: 340, y: 56 })
    expect(p.colors).toEqual(['r'])
  })

  it('launches nothing when the target is not on screen', () => {
    expect(spawnProjectile(rect(0, 0), () => null)).toBe(0)
    expect(getProjectiles()).toHaveLength(0)
  })

  it('does not launch a second identical projectile while the first is in flight', () => {
    const first = spawnProjectile(rect(0, 0), () => rect(300, 0))
    const second = spawnProjectile(rect(0, 0), () => rect(300, 0))
    expect(second).toBe(first)
    expect(getProjectiles()).toHaveLength(1)
  })

  it('FX-6: calls onLand exactly when the projectile arrives', () => {
    const onLand = vi.fn()
    const ms = spawnProjectile(rect(0, 0), () => rect(300, 0), [], onLand)
    vi.advanceTimersByTime(ms - 1)
    expect(onLand).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onLand).toHaveBeenCalledTimes(1)
  })

  it('plays the launch sound on launch and the impact sound on landing, not on a duplicate', () => {
    const play = vi.spyOn(soundManager, 'play').mockImplementation(() => {})
    const ms = spawnProjectile(rect(0, 0), () => rect(300, 0))
    spawnProjectile(rect(0, 0), () => rect(300, 0))
    expect(play.mock.calls).toEqual([['projectile_launch', 'game']])
    vi.advanceTimersByTime(ms)
    expect(play.mock.calls).toEqual([['projectile_launch', 'game'], ['projectile_impact', 'game']])
    play.mockRestore()
  })

  it('FX-18: throws the whole colour identity, not only the first colour', () => {
    const spell = vi.spyOn(vfx, 'spell')
    spawnProjectile(rect(0, 0), () => rect(300, 0), ['g', 'w'])
    expect(spell.mock.calls[0]![2]).toBe('WG')
    spawnProjectile(rect(0, 200), () => rect(300, 0), [])
    expect(spell.mock.calls[1]![2]).toBe('C')
    spell.mockRestore()
  })

  it('FX-3: the animation speed is applied once: the engine is given the time at normal speed', () => {
    setState({ settings: { effects: true, animationSpeed: 0.5 } as never })
    const spell = vi.spyOn(vfx, 'spell')
    const ms = spawnProjectile(rect(0, 0), () => rect(300, 0), ['r'])
    expect(ms).toBe(2 * projectileFlightMs(300))
    expect(spell.mock.calls[0]![3]).toBeCloseTo(projectileFlightMs(300) / 1000)
    spell.mockRestore()
    setState({ settings: { effects: true, animationSpeed: 1 } as never })
  })

  it('FX-6: the impact is drawn on landing, where the target is by then', () => {
    const land = vi.fn()
    const spell = vi.spyOn(vfx, 'spell').mockReturnValue({ land })
    let at: DOMRect | null = rect(300, 0)
    const ms = spawnProjectile(rect(0, 0), () => at, ['r'])
    at = rect(700, 40)
    vi.advanceTimersByTime(ms - 1)
    expect(land).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(land).toHaveBeenCalledExactlyOnceWith(at)
    spell.mockRestore()
  })

  it('removes the projectile once it has landed', () => {
    const ms = spawnProjectile(rect(0, 0), () => rect(300, 0))
    expect(getProjectiles()).toHaveLength(1)
    vi.advanceTimersByTime(ms)
    expect(getProjectiles()).toHaveLength(0)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setState } from '../state/state'
import { vfx } from '../fx/vfxEngine'
import type { CardView } from '../net/types'
import { breakBox, breakPermanent, deathStyle } from './deathFx'

const spell = (cost: string, targets: string[] = []) => ({ id: 's', name: 'Spell', manaCostLeftStr: [cost], targets }) as unknown as CardView
const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => {} }) as DOMRect

describe('deathStyle', () => {
  it('FX-19: a red spell burns what it kills and a black one withers it', () => {
    expect(deathStyle('c', [spell('{R}', ['c'])], false)).toBe('burn')
    expect(deathStyle('c', [spell('{1}{B}{B}', ['c'])], false)).toBe('wither')
    expect(deathStyle('c', [spell('{B}{R}', ['c'])], false)).toBe('burn')
    expect(deathStyle('c', [spell('{2}{W}{W}', ['c'])], false)).toBe('shatter')
  })

  it('FX-19: a spell without targets is the cause of the deaths around it, one aimed elsewhere is not', () => {
    expect(deathStyle('c', [spell('{1}{R}{R}')], false)).toBe('burn')
    expect(deathStyle('c', [spell('{R}', ['other'])], false)).toBe('shatter')
    expect(deathStyle('c', [], false)).toBe('shatter')
  })

  it('FX-19: a creature killed in combat shatters, unless the spell was aimed at it', () => {
    expect(deathStyle('c', [spell('{1}{R}{R}')], true)).toBe('shatter')
    expect(deathStyle('c', [spell('{R}', ['c'])], true)).toBe('burn')
  })
})

describe('breakBox', () => {
  it('keeps the size of an upright card, and lays a tapped one down', () => {
    expect(breakBox(rect(100, 100, 90, 126), { w: 90, h: 126 })).toEqual({ cx: 145, cy: 163, w: 90, h: 126, rotated: false })
    expect(breakBox(rect(100, 100, 126, 90), { w: 90, h: 126 })).toEqual({ cx: 163, cy: 145, w: 90, h: 126, rotated: true })
  })

  it('a compact tile is landscape when it is upright', () => {
    expect(breakBox(rect(0, 0, 120, 90), { w: 120, h: 90, compact: true }).rotated).toBe(false)
    expect(breakBox(rect(0, 0, 90, 120), { w: 120, h: 90, compact: true }).rotated).toBe(true)
  })

  it('without a known size, a wide place is a tapped card', () => {
    expect(breakBox(rect(0, 0, 126, 90), null)).toEqual({ cx: 63, cy: 45, w: 90, h: 126, rotated: true })
  })
})

describe('breakPermanent', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setState({ settings: { effects: true, animationSpeed: 1 } as never })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('FX-19: a card whose picture never arrives still breaks, as a plate with its name', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    breakPermanent({ name: 'Bear', img: 'https://example.invalid/x.jpg', rect: rect(0, 0, 90, 126), size: null, style: 'burn' })
    vi.advanceTimersByTime(200)
    expect(broken).toHaveBeenCalledTimes(1)
    expect(broken.mock.calls[0]![2]).toBe('burn')
  })

  it('plays nothing when the game was left while its picture was coming', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    breakPermanent({ name: 'Bear', img: 'https://example.invalid/x.jpg', rect: rect(0, 0, 90, 126), size: null, style: 'burn' })
    vfx.clear()
    vi.advanceTimersByTime(200)
    expect(broken).not.toHaveBeenCalled()
  })

  it('FX-1: with effects off it only lets go of the card', () => {
    setState({ settings: { effects: false, animationSpeed: 1 } as never })
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const onBreak = vi.fn()
    breakPermanent({ name: 'Bear', img: null, rect: rect(0, 0, 90, 126), size: null, style: 'burn', onBreak })
    expect(broken).not.toHaveBeenCalled()
    expect(onBreak).toHaveBeenCalledTimes(1)
  })

  it('does nothing without a place', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    breakPermanent({ name: 'Bear', img: null, rect: null, size: null, style: 'burn' })
    vi.advanceTimersByTime(200)
    expect(broken).not.toHaveBeenCalled()
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { DamageNumber, DamageNumbers, dismissDamageNumber, spawnDamageNumber, useDamageNumbers } from './DamageNumber'
import { bodySurface } from './overlayRoot'
import { getState, setSetting } from '../state/store'

describe('DamageNumber', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    setSetting('effects', true)
  })

  afterEach(() => {
    vi.useRealTimers()
    setSetting('effects', true)
  })

  it('renders the amount with a minus sign', () => {
    render(<DamageNumber amount={3} onDone={vi.fn()} />)
    expect(screen.getByText('-3').className).toContain('damage-number')
  })

  it('FX-17: the number is drawn above the particles, outside its card', () => {
    const { container } = render(<DamageNumber amount={3} onDone={vi.fn()} />)
    const number = document.querySelector('.damage-number')!
    expect(container.contains(number)).toBe(false)
    expect(number.parentElement).toBe(bodySurface())
  })

  it.each([[1, 1.09], [12, 1.9]])('FX-17: a bigger hit shows a bigger number (%s damage)', (amount, scale) => {
    render(<DamageNumber amount={amount} onDone={vi.fn()} />)
    const number = document.querySelector<HTMLElement>('.damage-number')!
    expect(Number(number.style.getPropertyValue('--dmg-scale'))).toBeCloseTo(scale)
  })

  it('FX-17: the number finishes where it started when its card moves, and leaves with its card', () => {
    let left = 100
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left, top: 200, width: 80, height: 100 }) as DOMRect)
    const view = render(<DamageNumber amount={3} onDone={vi.fn()} />)
    const number = document.querySelector<HTMLElement>('.damage-number')!
    expect([number.style.left, number.style.top]).toEqual(['140px', '234px'])
    left = 500
    view.rerender(<DamageNumber amount={3} onDone={vi.fn()} />)
    expect(number.style.left).toBe('140px')
    view.unmount()
    expect(document.querySelector('.damage-number')).toBeNull()
    vi.restoreAllMocks()
  })

  it('calls onDone when its animation ends', () => {
    const onDone = vi.fn()
    render(<DamageNumber amount={3} onDone={onDone} />)
    fireEvent.animationEnd(document.querySelector('.damage-number')!)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('calls onDone from the backstop timer when no animation end arrives', () => {
    const onDone = vi.fn()
    render(<DamageNumber amount={2} onDone={onDone} />)
    act(() => {
      vi.advanceTimersByTime(699)
    })
    expect(onDone).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onDone).toHaveBeenCalledTimes(1)
  })
})

describe('DamageNumbers (store-driven)', () => {
  const TARGET = 'card:dmg-test-1'

  beforeEach(() => {
    vi.useFakeTimers()
    setSetting('effects', true)
  })

  afterEach(() => {
    vi.useRealTimers()
    setSetting('effects', true)
  })

  it('mounts a number when damage is spawned and removes it on animationend', () => {
    const view = render(<DamageNumbers targetKey={TARGET} />)
    expect(document.querySelector('.damage-number')).toBeNull()

    act(() => {
      spawnDamageNumber(TARGET, 3)
    })
    const number = document.querySelector('.damage-number')!
    expect(number.textContent).toBe('-3')

    fireEvent.animationEnd(number)
    expect(document.querySelector('.damage-number')).toBeNull()
  })

  it('removes the number after the backstop timer when the animation never ends', () => {
    const view = render(<DamageNumbers targetKey={TARGET} />)
    act(() => {
      spawnDamageNumber(TARGET, 5)
    })
    expect(document.querySelector('.damage-number')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(700)
    })
    expect(document.querySelector('.damage-number')).toBeNull()
  })

  it('keeps each target separate', () => {
    const view = render(<DamageNumbers targetKey={TARGET} />)
    act(() => {
      spawnDamageNumber('player:someone-else', 4)
    })
    expect(document.querySelector('.damage-number')).toBeNull()
  })

  it('records nothing when effects are off', () => {
    setSetting('effects', false)
    const view = render(<DamageNumbers targetKey={TARGET} />)
    act(() => {
      spawnDamageNumber(TARGET, 3)
    })
    expect(document.querySelector('.damage-number')).toBeNull()
  })

  it('ignores a zero amount', () => {
    const view = render(<DamageNumbers targetKey={TARGET} />)
    act(() => {
      spawnDamageNumber(TARGET, 0)
    })
    expect(document.querySelector('.damage-number')).toBeNull()
  })

  it('dismissing an unknown number is a no-op', () => {
    act(() => {
      spawnDamageNumber(TARGET, 1)
    })
    const view = render(<DamageNumbers targetKey={TARGET} />)
    expect(document.querySelectorAll('.damage-number')).toHaveLength(1)
    act(() => {
      dismissDamageNumber(TARGET, -1)
    })
    expect(document.querySelectorAll('.damage-number')).toHaveLength(1)
  })

  it('exposes the live list through the hook without an effects toggle', () => {
    expect(getState().settings.effects).toBe(true)
    const view = render(<Probe targetKey="card:hook-1" />)
    expect(view.container.textContent).toBe('0')
    act(() => {
      spawnDamageNumber('card:hook-1', 2)
    })
    expect(view.container.textContent).toBe('1')
  })
})

function Probe({ targetKey }: { targetKey: string }) {
  return <span>{useDamageNumbers(targetKey).length}</span>
}

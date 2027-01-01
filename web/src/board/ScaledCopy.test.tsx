import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import ScaledCopy, { copyScale } from './ScaledCopy'
import { BOARD_PLACED_EVENT, BOARD_RELAYOUT_EVENT } from './layout/relayout'

class FakeResizeObserver {
  static instances: FakeResizeObserver[] = []
  constructor(readonly cb: ResizeObserverCallback) {
    FakeResizeObserver.instances.push(this)
  }
  observe() {}
  unobserve() {}
  disconnect() {}
  trigger(width: number, height: number) {
    this.cb([{ contentRect: { width, height } } as ResizeObserverEntry], this as unknown as ResizeObserver)
  }
}

describe('ScaledCopy', () => {
  beforeEach(() => {
    FakeResizeObserver.instances = []
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('BRD-6: a copy is scaled by the smaller of the width and height ratios, so it keeps the main area proportions', () => {
    expect(copyScale(200, 100, 400, 400)).toBeCloseTo(0.25)
    expect(copyScale(100, 300, 400, 400)).toBeCloseTo(0.25)
    expect(copyScale(0, 100, 400, 400)).toBe(0)
    expect(copyScale(100, 100, 0, 400)).toBe(0)

    const { getByTestId, container } = render(
      <ScaledCopy refWidth={400} refHeight={300} testId="copy" playerId="p2">
        <span>board</span>
      </ScaledCopy>,
    )
    const outer = getByTestId('copy')
    expect(outer.getAttribute('data-copy-player')).toBe('p2')
    expect(outer.getAttribute('data-scale')).toBeNull()
    const frame = container.querySelector<HTMLElement>('.spotlight-copy-frame')!
    expect(frame.style.visibility).toBe('hidden')
    expect(frame.textContent).toBe('board')

    act(() => FakeResizeObserver.instances[0].trigger(200, 200))
    expect(outer.getAttribute('data-scale')).toBe('0.5')
    expect(frame.style.transform).toBe('scale(0.5)')
    expect(frame.style.getPropertyValue('--copy-scale')).toBe('0.5')
    expect(frame.style.width).toBe('400px')
    expect(frame.style.height).toBe('300px')
    expect(frame.style.left).toBe('0px')
    expect(frame.style.visibility).toBe('')

    act(() => FakeResizeObserver.instances[0].trigger(400, 150))
    expect(outer.getAttribute('data-scale')).toBe('0.5')
    expect(frame.style.left).toBe('100px')
  })

  it('BRD-10: a copy says where it landed once it is drawn there, and only when that changes', () => {
    const copy = (refWidth: number) => (
      <ScaledCopy refWidth={refWidth} refHeight={300} playerId="p2">
        <span>board</span>
      </ScaledCopy>
    )
    const { container, rerender } = render(copy(400))
    const frame = container.querySelector<HTMLElement>('.spotlight-copy-frame')!
    const placed: string[] = []
    const relayout = vi.fn()
    const note = () => placed.push(`${frame.style.transform} ${frame.style.visibility}`.trim())
    window.addEventListener(BOARD_PLACED_EVENT, note)
    window.addEventListener(BOARD_RELAYOUT_EVENT, relayout)

    rerender(copy(400))
    expect(placed, 'a copy still hidden is nowhere').toEqual([])
    act(() => FakeResizeObserver.instances[0].trigger(200, 200))
    expect(placed, 'told with the copy already scaled and in view').toEqual(['scale(0.5)'])
    rerender(copy(400))
    act(() => FakeResizeObserver.instances[0].trigger(200, 200))
    expect(placed, 'a render that moves nothing is not told').toHaveLength(1)
    act(() => FakeResizeObserver.instances[0].trigger(100, 200))
    rerender(copy(200))
    expect(placed, 'the panel and the main area both move it').toEqual(['scale(0.5)', 'scale(0.25)', 'scale(0.5)'])
    expect(relayout, 'nothing inside the board has to be laid out again').not.toHaveBeenCalled()

    window.removeEventListener(BOARD_PLACED_EVENT, note)
    window.removeEventListener(BOARD_RELAYOUT_EVENT, relayout)
  })
})

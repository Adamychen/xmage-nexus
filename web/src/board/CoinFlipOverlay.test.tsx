import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup, act, screen } from '@testing-library/react'
import CoinFlipOverlay from './CoinFlipOverlay'
import { startCoinFlip, clearCoinFlipFx, COIN_FLIP_MS, COIN_LANDING } from './coinFlipFx'
import { gsap } from '../fx/fxEngine'
import { vfx } from '../fx/vfxEngine'
import { soundManager } from '../audio/soundManager'
import { getState, setState } from '../state/store'

function stubReducedMotion(matches: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matches && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  }))
}

describe('CoinFlipOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(soundManager, 'play').mockImplementation(() => {})
    stubReducedMotion(false)
  })

  afterEach(() => {
    cleanup()
    clearCoinFlipFx()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders nothing until a flip starts', () => {
    const { container } = render(<CoinFlipOverlay />)
    expect(container.querySelector('.coin-flip-coin')).toBeNull()
  })

  it('shows the first player on the front face and spins when motion is allowed', () => {
    const { container } = render(<CoinFlipOverlay />)
    act(() => {
      startCoinFlip('Bob', 'var(--seat-1)')
    })
    expect(screen.getByText('Empieza Bob')).toBeTruthy()
    const coin = container.querySelector('.coin-flip-coin')
    expect(coin?.classList.contains('is-spin')).toBe(true)
    expect(container.querySelector('.coin-flip-overlay')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('removes itself after the duration', () => {
    const { container } = render(<CoinFlipOverlay />)
    act(() => {
      startCoinFlip('Bob', 'var(--seat-1)')
    })
    act(() => {
      vi.advanceTimersByTime(COIN_FLIP_MS - 10)
    })
    expect(container.querySelector('.coin-flip-coin')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(200)
    })
    expect(container.querySelector('.coin-flip-coin')).toBeNull()
  })

  it('FX-2: does not spin under reduced motion: it only fades', () => {
    stubReducedMotion(true)
    const { container } = render(<CoinFlipOverlay />)
    act(() => {
      startCoinFlip('Alice', 'var(--seat-0)')
    })
    const coin = container.querySelector('.coin-flip-coin')
    expect(coin?.classList.contains('is-fade')).toBe(true)
    expect(coin?.classList.contains('is-spin')).toBe(false)
    expect(screen.getByText('Empieza Alice')).toBeTruthy()
  })

  it('FX-9: the coin touches the board, bursts and sounds on the same instant, at any effects speed', () => {
    const prev = getState().settings
    const wave = vi.spyOn(vfx, 'shockwave').mockImplementation(() => {})
    vi.spyOn(vfx, 'sparkBurst').mockImplementation(() => {})
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 160, 160))
    const landings = () => vi.mocked(soundManager.play).mock.calls.filter(([key]) => key === 'coin_land').length
    try {
      for (const animationSpeed of [0.5, 1, 1.5]) {
        wave.mockClear()
        vi.mocked(soundManager.play).mockClear()
        setState({ settings: { ...prev, animationSpeed } })
        const { container } = render(<CoinFlipOverlay />)
        act(() => { startCoinFlip('Bob', 'var(--seat-1)') })
        const tl = gsap.globalTimeline.getChildren(false, false, true).at(-1) as gsap.core.Timeline
        const body = container.querySelector('.coin-body')!
        // The global clock carries the speed: the timeline itself is always written at speed 1.
        const landing = (COIN_FLIP_MS / 1000) * COIN_LANDING

        tl.time(landing - 0.02)
        expect(Number(gsap.getProperty(body, 'z'))).toBeGreaterThan(5)
        expect(wave).not.toHaveBeenCalled()
        expect(landings()).toBe(0)

        tl.time(landing)
        expect(Number(gsap.getProperty(body, 'z'))).toBeCloseTo(0, 1)
        expect(Number(gsap.getProperty(body, 'rotationX'))).toBeCloseTo(0, 1)
        expect(wave).toHaveBeenCalled()
        expect(landings()).toBe(1)
        cleanup()
        clearCoinFlipFx()
      }
    } finally {
      setState({ settings: prev })
    }
  })

  it('FX-9: the whole name is read under the coin, and the viewer is told it is them', () => {
    const { container } = render(<CoinFlipOverlay />)
    act(() => { startCoinFlip('Maximiliano_XIV', 'var(--seat-1)') })
    expect(container.querySelector('.coin-caption')?.textContent).toBe('Empieza Maximiliano_XIV')
    act(() => { startCoinFlip('Alice', 'var(--seat-0)', { mine: true }) })
    expect(container.querySelector('.coin-caption')?.textContent).toBe('Empiezas tú')
  })

  it('FX-9: the back is the rival in a game of two and no player at all with more', () => {
    const { container } = render(<CoinFlipOverlay />)
    act(() => { startCoinFlip('Bob', 'var(--seat-1)', { other: { name: 'alice', color: 'var(--seat-0)' } }) })
    expect(container.querySelector('.coin-front .coin-initial')?.textContent).toBe('B')
    expect(container.querySelector('.coin-back .coin-initial')?.textContent).toBe('A')
    act(() => { startCoinFlip('Bob', 'var(--seat-1)') })
    expect(container.querySelector('.coin-back .coin-initial')).toBeNull()
    expect(container.querySelector('.coin-back .coin-star')).not.toBeNull()
  })

  it('DLG-7: steps aside for a blocking dialog and does not come back when it closes', () => {
    const { container } = render(<CoinFlipOverlay />)
    act(() => { startCoinFlip('Alice', 'var(--seat-0)') })
    expect(container.querySelector('.coin-flip-coin')).not.toBeNull()
    act(() => { setState({ inspectedCard: { id: 'c-1' } as never }) })
    expect(container.querySelector('.coin-flip-coin')).toBeNull()
    act(() => { setState({ inspectedCard: null }) })
    expect(container.querySelector('.coin-flip-coin')).toBeNull()
  })
})

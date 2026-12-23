import { beforeEach, describe, expect, it } from 'vitest'
import { setState } from '../state/state'
import { boardShakeOffset, fxImpactShake, fxRun, fxShake, fxTimeline, getFxDiagnostics, gsap, onFxReset, resetFxContext, silenceTransition, syncFxClock } from './fxEngine'

describe('fxEngine', () => {
  beforeEach(() => {
    resetFxContext()
    setState({
      settings: {
        effects: true,
        animationSpeed: 1,
      } as ReturnType<typeof import('../state/state').getState>['settings'],
    })
    syncFxClock()
  })

  it('scales globalTimeline timeScale to match animationSpeed', () => {
    setState({ settings: { effects: true, animationSpeed: 1.5 } as never })
    syncFxClock()
    expect(gsap.globalTimeline.timeScale()).toBe(1.5)

    setState({ settings: { effects: true, animationSpeed: 0.5 } as never })
    syncFxClock()
    expect(gsap.globalTimeline.timeScale()).toBe(0.5)
  })

  it('refuses to start timelines when effects are off', () => {
    setState({ settings: { effects: false, animationSpeed: 1 } as never })
    const tl = fxTimeline()
    expect(tl).toBeNull()
    expect(getFxDiagnostics().activeTimelines()).toBe(0)
  })

  it('tracks active timelines and clears them atomically on resetFxContext', () => {
    let resetCalled = 0
    const off = onFxReset(() => { resetCalled++ })
    try {
      const target = { x: 0 }
      const tl = fxTimeline()
      expect(tl).not.toBeNull()
      tl!.to(target, { x: 100, duration: 1 })
      expect(getFxDiagnostics().activeTimelines()).toBe(1)

      resetFxContext()
      expect(getFxDiagnostics().activeTimelines()).toBe(0)
      expect(resetCalled).toBe(1)
    } finally {
      off()
    }
  })

  it('fxRun executes inside context and fxShake creates a damped timeline', () => {
    const target = { x: 0, y: 0 }
    const ran = fxRun(() => 42)
    expect(ran).toBe(42)
    const shake = fxShake(target, 'heavy')
    expect(shake).not.toBeNull()
    expect(getFxDiagnostics().activeTimelines()).toBe(1)
    resetFxContext()
  })

  describe('fxImpactShake', () => {
    const mount = (className = '') => {
      const el = document.createElement('div')
      el.className = className
      document.body.appendChild(el)
      return el
    }
    const peak = (tl: gsap.core.Timeline, el: Element) => {
      let max = 0
      for (let t = 0; t <= tl.duration(); t += 0.004) {
        tl.time(t)
        max = Math.max(max, Math.abs(Number(gsap.getProperty(el, 'x'))))
      }
      return max
    }

    it('FX-17: a heavier hit shakes wider and longer, and both end at rest', () => {
      const [a, b] = [mount(), mount()]
      const light = fxImpactShake(a, 0.1)!
      const heavy = fxImpactShake(b, 1)!
      expect(heavy.duration()).toBeGreaterThan(light.duration())
      expect(peak(heavy, b)).toBeGreaterThan(3 * peak(light, a))
      for (const [tl, el] of [[light, a], [heavy, b]] as const) {
        tl.progress(1)
        expect(el.style.transform).toBe('')
      }
    })

    it('FX-17: a new shake on the same element replaces the one running', () => {
      const el = mount()
      el.style.transition = 'transform 1s'
      const first = fxImpactShake(el, 1)!
      first.time(0.03)
      const second = fxImpactShake(el, 1)!
      expect(getFxDiagnostics().activeTimelines()).toBe(1)
      second.progress(1)
      expect(el.style.transform).toBe('')
      expect(el.style.transition).toContain('transform')
      expect(getFxDiagnostics().activeTimelines()).toBe(0)
    })

    it('FX-17: leaving a game in the middle of a shake puts the board back at rest', () => {
      const el = mount()
      fxImpactShake(el, 1)!.time(0.03)
      expect(el.style.transform).not.toBe('')
      resetFxContext()
      expect(el.style.transform).toBe('')
      expect(el.style.transition).toBe('')
    })

    it('FX-16: overlapping animations give the transition back only when the last one ends', () => {
      const el = mount()
      el.style.transition = 'transform 1s'
      const releaseShake = silenceTransition(el)
      const releaseSlide = silenceTransition(el)
      expect(el.style.transition).toContain('none')
      releaseShake()
      releaseShake()
      expect(el.style.transition).toContain('none')
      releaseSlide()
      expect(el.style.transition).toContain('transform')
    })

    it('FX-1: nothing shakes with effects off', () => {
      setState({ settings: { effects: false, animationSpeed: 1 } as never })
      expect(fxImpactShake(mount(), 1)).toBeNull()
    })

    it('FX-16: reports how far the board is from rest', () => {
      expect(boardShakeOffset()).toEqual({ x: 0, y: 0 })
      const board = mount('board-shell')
      gsap.set(board, { x: 12, y: -5 })
      expect(boardShakeOffset()).toEqual({ x: 12, y: -5 })
      board.remove()
    })
  })
})

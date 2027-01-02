import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import FlyingCardOverlay from './FlyingCardOverlay'
import { clearFlights, startCardFlight, CAST_FLIGHT_MS, ENTER_FLIGHT_MS } from './flightManager'
import { soundManager } from '../audio/soundManager'
import { getFxDiagnostics, gsap, resetFxContext } from '../fx/fxEngine'
import { vfx } from '../fx/vfxEngine'
import type { CardView } from '../net/types'
import { makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import { setState } from '../state/state'
import { clearGrandEntries, primeGrandEntries } from './grandEntry'

const rect = (left: number, top: number, width = 100, height = 140) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => {} }) as DOMRect

describe('FlyingCardOverlay', () => {
  const dummyCard: CardView = {
    id: 'card-bolt',
    name: 'Lightning Bolt',
    manaValue: 1,
    expansionSetCode: 'LEA',
    cardNumber: '161',
  }

  beforeEach(() => {
    clearFlights()
    resetFxContext()
  })

  afterEach(() => {
    cleanup()
    clearFlights()
    resetFxContext()
  })

  it('renders nothing when there are no active flights', () => {
    const { container } = render(<FlyingCardOverlay />)
    expect(container.firstChild).toBeNull()
  })

  it('renders flying card overlay and starts a GSAP timeline when a flight is triggered', () => {
    startCardFlight(dummyCard, rect(50, 600), rect(500, 250), 300)

    const { getAllByText } = render(<FlyingCardOverlay />)
    expect(getAllByText(/Lightning Bolt/i).length).toBeGreaterThan(0)
    expect(getFxDiagnostics().activeTimelines()).toBeGreaterThanOrEqual(1)
  })

  it.each([
    ['a spell cast from the hand', CAST_FLIGHT_MS, { lift: true }],
    ['a card going to the graveyard', 360, undefined],
  ])('%s is where it takes off from before its first frame is painted', (_what, duration, options) => {
    startCardFlight(dummyCard, rect(50, 600), rect(500, 250), duration, undefined, options)
    render(<FlyingCardOverlay />)
    const { style } = document.querySelector<HTMLElement>('.flying-card-item')!
    const [x, y] = (/translate\(([^)]+)\)/.exec(style.transform)?.[1] ?? '').split(',').map(parseFloat)
    expect(x! + parseFloat(style.width) / 2).toBeCloseTo(100, 1)
    expect(y! + parseFloat(style.height) / 2).toBeCloseTo(670, 1)
    expect(style.opacity).toBe('0.92')
  })

  it('FX-19: a card that broke is not drawn again on its way: a wisp of light makes the trip', () => {
    const wisp = vi.spyOn(vfx, 'wisp')
    const shatter = vi.spyOn(vfx, 'shatter')
    startCardFlight(dummyCard, rect(50, 600), rect(500, 250), 300, undefined, { broken: 'burn' })
    render(<FlyingCardOverlay />)
    expect(document.querySelectorAll('.flying-card-item')).toHaveLength(1)
    expect(document.querySelector('.flying-card-item img, .flying-card-item .rc')).toBeNull()
    expect(wisp).toHaveBeenCalledWith({ x: 100, y: 670 }, { x: 550, y: 320 }, 'burn', 0.3)
    expect(shatter).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('triggers shatter VFX on sacrifice and exileVortex on exile', () => {
    startCardFlight(dummyCard, rect(50, 600), rect(500, 250), 300, undefined, { variant: 'sacrifice' })
    render(<FlyingCardOverlay />)
    expect(vfx.hasActiveEffects()).toBe(true)

    cleanup()
    clearFlights()
    resetFxContext()
    expect(vfx.hasActiveEffects()).toBe(false)

    startCardFlight(dummyCard, rect(50, 600), rect(500, 250), 300, undefined, { variant: 'exile' })
    render(<FlyingCardOverlay />)
    expect(vfx.hasActiveEffects()).toBe(true)
  })
})

describe('FlyingCardOverlay retarget', () => {
  const card: CardView = { id: 'card-retarget', name: 'Lightning Bolt', manaValue: 1, expansionSetCode: 'LEA', cardNumber: '161' }
  const fromRect = rect(50, 600)
  const restRect = rect(500, 250)

  let frames: FrameRequestCallback[]
  let target: HTMLElement
  let realGetComputedStyle: typeof window.getComputedStyle

  function mockTarget(left: number, top: number, translate: string) {
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(rect(left, top))
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) =>
      el === target ? ({ translate } as CSSStyleDeclaration) : realGetComputedStyle(el),
    )
  }

  function runFrames() {
    frames.splice(0).forEach((cb) => cb(0))
  }

  beforeEach(() => {
    clearFlights()
    resetFxContext()
    frames = []
    realGetComputedStyle = window.getComputedStyle.bind(window)
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    target = document.createElement('div')
    target.setAttribute('data-card-id', 'slot-1')
    document.body.appendChild(target)
  })

  afterEach(() => {
    cleanup()
    clearFlights()
    resetFxContext()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    target.remove()
  })

  it('ignores the slot translate when re-anchoring the landing segment', () => {
    const toSpy = vi.spyOn(gsap, 'to')
    mockTarget(700, 250, '200px 0px')
    startCardFlight(card, fromRect, restRect, 300, '[data-card-id="slot-1"]')
    render(<FlyingCardOverlay />)
    toSpy.mockClear()
    runFrames()
    expect(toSpy).not.toHaveBeenCalled()
  })

  it('re-anchors the landing segment to the resting destination when it really moved', () => {
    const toSpy = vi.spyOn(gsap, 'to')
    mockTarget(600, 250, '0px 0px')
    startCardFlight(card, fromRect, restRect, 300, '[data-card-id="slot-1"]')
    render(<FlyingCardOverlay />)
    toSpy.mockClear()
    runFrames()
    expect(toSpy).toHaveBeenCalledTimes(1)
    const clone = document.querySelector<HTMLElement>('.flying-card-item')!
    const { x, y } = toSpy.mock.calls[0]![1] as { x: number; y: number }
    expect(x + parseFloat(clone.style.width) / 2).toBeCloseTo(650)
    expect(y + parseFloat(clone.style.height) / 2).toBeCloseTo(320)
  })
})

describe('FlyingCardOverlay landing', () => {
  it('FX-20: the light of a short entry bursts where the card lands, also when its row moved meanwhile', () => {
    clearFlights()
    resetFxContext()
    const frames: FrameRequestCallback[] = []
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb))
    const slot = document.createElement('div')
    slot.dataset.cardId = 'moved'
    slot.getBoundingClientRect = () => rect(700, 250)
    document.body.appendChild(slot)
    const wave = vi.spyOn(vfx, 'shockwave')
    startCardFlight({ id: 'moved', name: 'Bear' } as CardView, rect(50, 600), rect(500, 250), ENTER_FLIGHT_MS, '[data-card-id="moved"]', { variant: 'enter' })
    render(<FlyingCardOverlay />)
    for (const frame of frames.splice(0)) frame(16)
    gsap.globalTimeline.progress(1)
    expect(wave.mock.calls.at(-1)!.slice(0, 2)).toEqual([750, 320])
    slot.remove()
    cleanup()
    clearFlights()
    vi.restoreAllMocks()
  })
})

describe('FlyingCardOverlay lift', () => {
  const card: CardView = { id: 'card-cast', name: 'Lightning Bolt', manaValue: 1, expansionSetCode: 'LEA', cardNumber: '161' }
  const fromRect = rect(50, 600)
  const restRect = rect(500, 250)

  beforeEach(() => {
    clearFlights()
    resetFxContext()
  })

  afterEach(() => {
    cleanup()
    clearFlights()
    resetFxContext()
    vi.restoreAllMocks()
  })

  it('a cast spell runs a GSAP lift timeline and makes no card_land sound', () => {
    const play = vi.spyOn(soundManager, 'play')
    startCardFlight(card, fromRect, restRect, CAST_FLIGHT_MS, undefined, { lift: true })
    render(<FlyingCardOverlay />)
    play.mockClear()
    expect(getFxDiagnostics().activeTimelines()).toBe(1)

    gsap.globalTimeline.progress(1)
    expect(play).not.toHaveBeenCalledWith('card_land', 'game')
  })

  it('a creature entering runs a GSAP enter timeline', () => {
    startCardFlight(card, fromRect, restRect, ENTER_FLIGHT_MS, undefined, { variant: 'enter' })
    render(<FlyingCardOverlay />)
    expect(getFxDiagnostics().activeTimelines()).toBe(1)
  })

  describe('a mythic or legendary entrance', () => {
    const grandCard = makePermanent({ id: 'omnath', name: 'Omnath, Locus of Creation', cardTypes: ['CREATURE'], superTypes: ['LEGENDARY'], rarity: 'MYTHIC', manaCostLeftStr: ['{R}', '{G}'], color: { red: true, green: true } } as never)
    const enter = () => {
      clearGrandEntries()
      primeGrandEntries(makeGameView({ players: [makePlayer({ playerId: 'p', name: 'P' })] }), makeGameView({ players: [makePlayer({ playerId: 'p', name: 'P', battlefield: { omnath: grandCard } })] }))
      startCardFlight(grandCard, fromRect, restRect, ENTER_FLIGHT_MS, undefined, { variant: 'enter' })
      return render(<FlyingCardOverlay />)
    }
    afterEach(() => {
      clearGrandEntries()
      setState({ userRequest: null, feedback: null })
    })

    it('FX-20: shows its short name, darkens the table and lands once', () => {
      const entrance = vi.spyOn(vfx, 'entrance')
      const landing = vi.spyOn(vfx, 'entranceLanding')
      const burst = vi.spyOn(vfx, 'mythicBurst')
      enter()
      expect(document.querySelector('.entrance-name')?.textContent).toBe('Omnath')
      expect(entrance).toHaveBeenCalledWith(expect.objectContaining({ legendary: true, mythic: true, rise: 0.34, hold: 0.82, drop: 0.17 }))
      expect(landing).not.toHaveBeenCalled()
      gsap.globalTimeline.progress(1)
      expect(landing).toHaveBeenCalledTimes(1)
      expect(landing.mock.calls[0]![0]).toMatchObject({ left: restRect.left, top: restRect.top, width: restRect.width })
      expect(landing.mock.calls[0]![2]).toContainEqual(expect.objectContaining({ left: restRect.left, top: restRect.top }))
      expect(burst).not.toHaveBeenCalled()
    })

    it('a card without a title of its own enters as always', () => {
      const entrance = vi.spyOn(vfx, 'entrance')
      startCardFlight(card, fromRect, restRect, ENTER_FLIGHT_MS, undefined, { variant: 'enter' })
      render(<FlyingCardOverlay />)
      expect(document.querySelector('.entrance-name')).toBeNull()
      expect(entrance).not.toHaveBeenCalled()
    })

    it('FX-20: the light goes with its card when that is taken away before it lands, and stays to fade after it', () => {
      const end = vi.fn()
      vi.spyOn(vfx, 'entrance').mockReturnValue({ end, follow: vi.fn(), land: vi.fn(), step: vi.fn(), draw: vi.fn() } as never)
      enter().unmount()
      expect(end).toHaveBeenCalledTimes(1)
      clearFlights()
      const view = enter()
      gsap.globalTimeline.progress(1)
      view.unmount()
      expect(end).toHaveBeenCalledTimes(1)
    })

    it('a card taken elsewhere halfway keeps its flight instead of starting it again', () => {
      const { rerender } = enter()
      const clone = document.querySelector('.flight-grand')
      expect(clone).not.toBeNull()
      startCardFlight(grandCard, fromRect, rect(900, 700), 340)
      rerender(<FlyingCardOverlay />)
      expect(document.querySelector('.entrance-name')).toBeNull()
      expect(document.querySelector('.flying-card-item')).toBe(clone)
    })

    it.each([
      ['a window', { userRequest: { title: 'x' } }],
      ['blockers to declare', { feedback: { method: 'GAME_SELECT', mode: 'combat', title: '', message: '', gameId: 'g' } }],
      ['a target on the board', { feedback: { method: 'GAME_TARGET', mode: 'target', title: '', message: '', gameId: 'g' } }],
    ])('FX-4: it gets out of the way when the game asks for %s', async (_what, asked) => {
      const end = vi.fn()
      const landing = vi.spyOn(vfx, 'entranceLanding')
      vi.spyOn(vfx, 'entrance').mockReturnValue({ end, follow: vi.fn(), land: vi.fn(), step: vi.fn(), draw: vi.fn() } as never)
      enter()
      setState(asked as never)
      await vi.waitFor(() => expect(end).toHaveBeenCalledTimes(1))
      gsap.globalTimeline.progress(1)
      expect(landing).not.toHaveBeenCalled()
    })
  })

  it('a tapped card bouncing to hand or milling to graveyard straightens to 0deg on arrival', () => {
    const tappedCard = { ...card, tapped: true }
    startCardFlight(tappedCard, fromRect, restRect, 350, '.hand-bar .hand-card-slot:last-child')
    const { container } = render(<FlyingCardOverlay />)
    const el = container.querySelector<HTMLElement>('.flying-card-item')!
    gsap.globalTimeline.progress(1)
    expect(Number(gsap.getProperty(el, 'rotation'))).toBe(0)
  })
})

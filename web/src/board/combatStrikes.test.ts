import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearCombatSnapshots,
  combatImpactRemaining,
  noteDamagePending,
  planBlockerStrikes,
  planDamageStrikes,
  primeCombatHolds,
  playDamageStrikes,
  snapshotCombatants,
  strikeKind,
  strikeTargetElement,
  strikeVector,
} from './combatStrikes'
import { detectAndAnimateTransitions } from './gameTransitionEngine'
import { soundManager } from '../audio/soundManager'
import { clearImpacts } from './impactFx'
import { clearFlights } from './flightManager'
import { clearCardPositionRegistry, recordCardPosition } from './cardPositionRegistry'
import { makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { GameView } from '../net/types'
import { act, renderHook } from '@testing-library/react'
import { useCombatHeld } from './useCombatHeld'
import { vfx } from '../fx/vfxEngine'
import { getState, setState } from '../state/state'
import { getFxDiagnostics, gsap, resetFxContext } from '../fx/fxEngine'

const rect = (left: number, top: number, width = 80, height = 112): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => {} } as DOMRect)

const view = (step: string, groups: Array<Record<string, unknown>>, extra: Partial<GameView> = {}): GameView =>
  makeGameView({ phase: 'COMBAT', step, combat: groups as GameView['combat'], ...extra })

const firstStriker = { cardIcons: [{ cardIconType: 'ABILITY_FIRST_STRIKE' }] }
const doubleStriker = { rules: ['Flying, double strike'] }

describe('strikeKind', () => {
  it('reads first and double strike from card icons or keyword lines', () => {
    expect(strikeKind(firstStriker)).toBe('first')
    expect(strikeKind(doubleStriker)).toBe('double')
    expect(strikeKind({ rules: ['Creatures you control have first strike as long as you attack.'] })).toBeNull()
    expect(strikeKind(null)).toBeNull()
  })
})

describe('planDamageStrikes', () => {
  it('FX-6: never strikes while attackers are only being declared', () => {
    const prev = view('DECLARE_ATTACKERS', [])
    const next = view('DECLARE_ATTACKERS', [{ attackers: ['a1'], blockers: [], defenderId: 'p-opp' }])
    expect(planDamageStrikes(prev, next)).toEqual([])
  })

  it('sends unblocked attackers at the defender and blocked ones at their first blocker', () => {
    const prev = view('DECLARE_BLOCKERS', [
      { attackers: { a1: {} }, blockers: {}, defenderId: 'p-opp' },
      { attackers: ['a2'], blockers: ['b1', 'b2'], defenderId: 'p-opp' },
      { attackers: ['a3'], blockers: [], isBlocked: true, defenderId: 'p-opp' },
    ])
    expect(planDamageStrikes(prev, view('COMBAT_DAMAGE', []))).toEqual([
      { attackerId: 'a1', targetId: 'p-opp' },
      { attackerId: 'a2', targetId: 'b1' },
    ])
  })

  it('splits first strike and regular damage between the two damage steps', () => {
    const groups = [{ attackers: { fs: firstStriker, ds: doubleStriker, plain: {} }, blockers: [], defenderId: 'p-opp' }]
    const first = planDamageStrikes(view('DECLARE_BLOCKERS', groups), view('FIRST_COMBAT_DAMAGE', groups))
    expect(first.map((p) => p.attackerId)).toEqual(['fs', 'ds'])
    const regular = planDamageStrikes(view('FIRST_COMBAT_DAMAGE', groups), view('COMBAT_DAMAGE', groups))
    expect(regular.map((p) => p.attackerId)).toEqual(['ds', 'plain'])
  })

  it('strikes a double striker once per damage step when both pass in one update', () => {
    const groups = [{ attackers: { ds: doubleStriker }, blockers: [], defenderId: 'p-opp' }]
    const plans = planDamageStrikes(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups))
    expect(plans).toEqual([{ attackerId: 'ds', targetId: 'p-opp' }, { attackerId: 'ds', targetId: 'p-opp' }])
  })

  it('strikes a blocked trampler whose blockers have all left combat at the defender, and no one else', () => {
    const groups = [{ attackers: { t1: { rules: ['Trample'] }, plain: {} }, blockers: [], isBlocked: true, defenderId: 'p-opp' }]
    expect(planDamageStrikes(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups))).toEqual([
      { attackerId: 't1', targetId: 'p-opp' },
    ])
  })

  it('FX-6, CMB-6: strikes when the server jumps from blockers straight past combat damage', () => {
    const groups = [{ attackers: { fs: firstStriker, plain: {} }, blockers: [], defenderId: 'p-opp' }]
    const prev = view('DECLARE_BLOCKERS', groups)
    expect(planDamageStrikes(prev, view('END_COMBAT', groups)).map((p) => p.attackerId)).toEqual(['fs', 'plain'])
    expect(planDamageStrikes(prev, makeGameView({ step: 'POSTCOMBAT_MAIN', combat: [] })).map((p) => p.attackerId)).toEqual(['fs', 'plain'])
    expect(planDamageStrikes(prev, makeGameView({ step: 'UPKEEP', turn: 2, combat: [] }))).toHaveLength(2)
  })

  it('CMB-6: does not strike once combat has already been resolved', () => {
    const groups = [{ attackers: ['a1'], defenderId: 'p-opp' }]
    expect(planDamageStrikes(view('COMBAT_DAMAGE', groups), view('COMBAT_DAMAGE', groups))).toEqual([])
    expect(planDamageStrikes(view('COMBAT_DAMAGE', groups), view('END_COMBAT', groups))).toEqual([])
    expect(planDamageStrikes(view('END_COMBAT', groups), makeGameView({ step: 'POSTCOMBAT_MAIN' }))).toEqual([])
  })
})

describe('damage still being shared out', () => {
  const attacker = makePermanent({ id: 'a1', name: 'Attacker', power: '8', toughness: '8' })
  const blocker = makePermanent({ id: 'b1', name: 'Blocker', power: '1', toughness: '1' })
  const groups = [{ attackers: ['a1'], blockers: ['b1', 'b2'], defenderId: 'p-opp' }]
  const at = (step: string, over: { attacker?: object; blocker?: object | null; life?: number; turn?: number } = {}) =>
    view(step, step.endsWith('DAMAGE') || step === 'DECLARE_BLOCKERS' ? groups : [], {
      turn: over.turn ?? 1,
      players: [
        makePlayer({ playerId: 'p-opp', name: 'Opp', life: over.life ?? 20, battlefield: over.blocker === null ? {} : { b1: { ...blocker, ...over.blocker } } }),
        makePlayer({ playerId: 'p-me', name: 'Me', battlefield: { a1: { ...attacker, ...over.attacker } } }),
      ],
    })
  /** Runs the views as the board gets them and says at which ones the attacker strikes. */
  const strikesAt = (views: Array<[GameView, boolean?]>) => {
    const out: number[] = []
    views.forEach(([next, asking], i) => {
      if (i === 0) return
      const prev = views[i - 1][0]
      noteDamagePending(prev, next, asking === true)
      if (planDamageStrikes(prev, next).length > 0) out.push(i)
      if (!out.includes(i)) expect(planBlockerStrikes(prev, next)).toEqual([])
    })
    return out
  }

  it('FX-6, CMB-6: the strikes wait for the player to share the damage out', () => {
    expect(strikesAt([[at('DECLARE_BLOCKERS')], [at('COMBAT_DAMAGE'), true], [at('COMBAT_DAMAGE', { blocker: { damage: 1 } })], [at('COMBAT_DAMAGE', { blocker: null })], [at('END_COMBAT', { blocker: null })]])).toEqual([2])
    expect(strikesAt([[at('DECLARE_BLOCKERS')], [at('COMBAT_DAMAGE'), true], [at('COMBAT_DAMAGE'), true], [at('POSTCOMBAT_MAIN', { blocker: null })]]), 'two questions').toEqual([3])
  })

  it('CMB-6: whoever is not asked does not see the strikes early either', () => {
    expect(strikesAt([[at('DECLARE_BLOCKERS')], [at('COMBAT_DAMAGE')], [at('COMBAT_DAMAGE')], [at('COMBAT_DAMAGE', { attacker: { damage: 1 } })], [at('END_COMBAT', { attacker: { damage: 1 } })]])).toEqual([3])
    expect(strikesAt([[at('DECLARE_BLOCKERS')], [at('COMBAT_DAMAGE', { life: 18 })], [at('END_COMBAT', { life: 18 })]]), 'the first view has the damage').toEqual([1])
  })

  it('CMB-6: damage that leaves no mark strikes when the step is over', () => {
    expect(strikesAt([[at('DECLARE_BLOCKERS')], [at('COMBAT_DAMAGE')], [at('END_COMBAT')], [at('POSTCOMBAT_MAIN')]])).toEqual([2])
    expect(strikesAt([[at('DECLARE_BLOCKERS')], [at('COMBAT_DAMAGE')], [at('UPKEEP', { turn: 2 })]])).toEqual([2])
  })

  it('CMB-6: one that dies of first strike does not set off the regular damage', () => {
    const double = { rules: ['Double strike'] }
    const first = at('FIRST_COMBAT_DAMAGE', { attacker: double, blocker: { damage: 1 } })
    expect(strikesAt([
      [at('DECLARE_BLOCKERS', { attacker: double })],
      [at('FIRST_COMBAT_DAMAGE', { attacker: double }), true],
      [first],
      [at('COMBAT_DAMAGE', { attacker: double, blocker: null })],
      [at('COMBAT_DAMAGE', { attacker: double, blocker: null, life: 12 })],
    ])).toEqual([2, 4])
  })
})

describe('strike weight', () => {
  const table = (life: number, extra: Record<string, unknown> = {}) => [
    makePlayer({ playerId: 'p-opp', name: 'Opp', life, ...extra }),
    makePlayer({ playerId: 'p-me', name: 'Me', life: 20 }),
  ]
  const twoAttackers = [
    { attackers: { a1: { power: '2' } }, blockers: [], defenderId: 'p-opp' },
    { attackers: { a2: { power: '3' } }, blockers: [], defenderId: 'p-opp' },
  ]
  const lethals = (groups: Array<Record<string, unknown>>, players: GameView['players']) =>
    planDamageStrikes(view('DECLARE_BLOCKERS', groups, { players: table(5) }), view('COMBAT_DAMAGE', groups, { players })).map((p) => p.lethal)

  it("FX-17: a strike carries its attacker's power, and none when it is unknown", () => {
    const groups = [{ attackers: { big: { power: '6' }, star: { power: '*' }, plain: {} }, blockers: [], defenderId: 'p-opp' }]
    expect(planDamageStrikes(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups))).toStrictEqual([
      { attackerId: 'big', targetId: 'p-opp', power: 6 },
      { attackerId: 'star', targetId: 'p-opp' },
      { attackerId: 'plain', targetId: 'p-opp' },
    ])
  })

  it('FX-17: only the last strike at a player it kills is lethal', () => {
    expect(lethals(twoAttackers, table(0))).toEqual([undefined, true])
    expect(lethals(twoAttackers, table(5, { hasLeft: true }))).toEqual([undefined, true])
    expect(lethals(twoAttackers, table(1))).toEqual([undefined, undefined])
  })

  it('FX-17: a wide attack still plays its finisher, on the last strike shown', () => {
    const swarm = Array.from({ length: 12 }, (_, i) => ({ attackers: { [`t${i}`]: { power: '1' } }, blockers: [], defenderId: 'p-opp' }))
    expect(lethals(swarm, table(0)).indexOf(true)).toBe(9)
  })

  it('FX-17: a strike at a blocker is never lethal, even while its controller dies', () => {
    const blocked = [...twoAttackers.slice(0, 1), { attackers: { a2: { power: '3' } }, blockers: ['b1'], defenderId: 'p-opp' }]
    expect(lethals(blocked, table(0))).toEqual([true, undefined])
  })
})

describe('planBlockerStrikes', () => {
  const knight = makePermanent({ id: 'b1', name: 'Knight', ...firstStriker })
  const bear = makePermanent({ id: 'b2', name: 'Bear' })
  const players = [
    makePlayer({ playerId: 'p-opp', name: 'Opp', battlefield: { b1: knight, b2: bear } }),
    makePlayer({ playerId: 'p-me', name: 'Me', battlefield: { a1: makePermanent({ id: 'a1', name: 'Attacker' }) } }),
  ]
  const groups = [{ attackers: ['a1'], blockers: ['b1', 'b2'], defenderId: 'p-opp' }]
  const declare = view('DECLARE_BLOCKERS', groups, { players })

  it('sends a first striker blocker at the attacker in the first-strike step only', () => {
    expect(planBlockerStrikes(declare, view('FIRST_COMBAT_DAMAGE', groups, { players }))).toEqual([{ attackerId: 'b1', targetId: 'a1' }])
  })

  it('sends the regular blockers at the attacker in the regular step, after the first strikers', () => {
    expect(planBlockerStrikes(declare, view('COMBAT_DAMAGE', groups, { players }))).toEqual([
      { attackerId: 'b1', targetId: 'a1' },
      { attackerId: 'b2', targetId: 'a1' },
    ])
  })

  it('plans nothing while blockers are only being declared, or for an unblocked attacker', () => {
    expect(planBlockerStrikes(declare, declare)).toEqual([])
    const unblocked = [{ attackers: ['a1'], blockers: [], defenderId: 'p-opp' }]
    expect(planBlockerStrikes(view('DECLARE_BLOCKERS', unblocked, { players }), view('COMBAT_DAMAGE', unblocked, { players }))).toEqual([])
  })
})

describe('strikeVector', () => {
  it('stops short of the target centre along the attack line', () => {
    const { dx, dy } = strikeVector(rect(100, 500), rect(100, 100))
    expect(dx).toBe(0)
    expect(dy).toBeLessThan(0)
    expect(Math.abs(dy)).toBeLessThan(400)
    expect(Math.abs(dy)).toBeGreaterThan(400 * 0.45)
  })

  it('does not move when both rects share a centre', () => {
    expect(strikeVector(rect(10, 10), rect(10, 10))).toEqual({ dx: 0, dy: 0 })
  })
})

describe('strike sequence', () => {
  let animate: ReturnType<typeof vi.fn>

  const spy = (sel: string, r: DOMRect) => {
    const el = document.querySelector(sel)
    if (el) vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(r)
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16))
    clearImpacts()
    clearFlights()
    clearCardPositionRegistry()
    clearCombatSnapshots()
    vi.spyOn(soundManager, 'play').mockImplementation(() => {})
    animate = vi.fn(() => ({ finished: new Promise<void>(() => {}) } as unknown as Animation))
    ;(HTMLElement.prototype as unknown as { animate: typeof animate }).animate = animate
    document.body.innerHTML = `
      <div class="opponent-zone" data-player-id="p-opp" data-player-name="Opp">
        <span data-player-anchor></span>
        <div class="creatures-band"><div class="card-slot" data-card-id="b1"></div></div>
        <div class="graveyard-stack"></div>
      </div>
      <div class="player-zone" data-player-id="p-me" data-player-name="Me">
        <div class="creatures-band">
          <div class="card-slot" data-card-id="a1"></div>
          <div class="card-slot" data-card-id="a2"></div>
        </div>
        <div class="graveyard-stack"></div>
      </div>`
    spy('[data-player-anchor]', rect(400, 40, 60, 60))
    spy('[data-card-id="b1"]', rect(420, 200))
    spy('[data-card-id="a1"]', rect(300, 600))
    spy('[data-card-id="a2"]', rect(420, 600))
    spy('.opponent-zone .graveyard-stack', rect(900, 40))
    spy('.player-zone .graveyard-stack', rect(900, 600))
  })

  afterEach(() => {
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  const hits = () => (soundManager.play as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(([k]) => k === 'combat_hit').length

  it('resolves a player target to its avatar anchor', () => {
    expect(strikeTargetElement('p-opp')).toBe(document.querySelector('[data-player-anchor]'))
  })

  it('strikes one attacker after another, each landing with the hit sound and sparks', () => {
    gsap.globalTimeline.pause()
    vi.spyOn(vfx, 'combatHit')
    const schedule = playDamageStrikes([
      { attackerId: 'a1', targetId: 'p-opp' },
      { attackerId: 'a2', targetId: 'p-opp' },
    ], [])
    expect(schedule.holdMs).toBe(240 + 560)
    expect(schedule.impactAt.get('p-opp')).toBe(280)
    expect(schedule.impactAt.get('a2')).toBe(520)

    vi.advanceTimersByTime(0)
    expect(document.querySelectorAll('.combat-strike-ghost')).toHaveLength(1)
    expect((document.querySelector('[data-card-id="a1"]') as HTMLElement).style.visibility).toBe('hidden')
    vi.advanceTimersByTime(290)
    expect(hits()).toBe(1)
    expect(document.querySelectorAll('.combat-strike-ghost')).toHaveLength(2)
    expect(vfx.combatHit).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2000)
    expect(hits()).toBe(2)
    expect(document.querySelectorAll('.combat-strike-ghost')).toHaveLength(0)
    expect((document.querySelector('[data-card-id="a1"]') as HTMLElement).style.visibility).toBe('')
    gsap.globalTimeline.resume()
    resetFxContext()
  })

  const strikeTimeline = (power: number) => {
    resetFxContext()
    playDamageStrikes([{ attackerId: 'a1', targetId: 'p-opp', power }], [])
    vi.advanceTimersByTime(0)
    const tl = (gsap.globalTimeline.getChildren(true, false, true) as gsap.core.Timeline[]).find((t) => 'impact' in (t.labels ?? {}))
    expect(tl, 'the strike has a timeline with an impact').toBeDefined()
    return tl!
  }

  it('FX-17: the strike hands its weight and lethality to the impact', () => {
    const combatHit = vi.spyOn(vfx, 'combatHit')
    playDamageStrikes([
      { attackerId: 'a1', targetId: 'p-opp', power: 1 },
      { attackerId: 'a2', targetId: 'p-opp', power: 3, lethal: true },
    ], [])
    vi.advanceTimersByTime(700)
    expect(combatHit.mock.calls.map(([, , , weight, lethal]) => [weight, lethal])).toEqual([[0.1, false], [1, true]])
  })

  it('FX-17: a heavy strike takes no longer than a light one, and pauses longer on contact', () => {
    const light = strikeTimeline(1)
    const [total, impact, pause] = [light.duration(), light.labels.impact, light.labels.recoil - light.labels.impact]
    clearCombatSnapshots()
    document.querySelectorAll('.combat-strike-ghost').forEach((g) => g.remove())
    const heavy = strikeTimeline(12)
    expect(heavy.duration()).toBeCloseTo(total, 3)
    expect(heavy.duration()).toBeLessThan(0.56)
    expect(heavy.labels.impact).toBeCloseTo(impact, 3)
    expect(heavy.labels.recoil - heavy.labels.impact).toBeGreaterThan(2 * pause)
    resetFxContext()
  })

  it.each([0.5, 1, 1.5])('FX-3, FX-17: at %sx the lunge arrives before the hit is forced to land', (speed) => {
    const settings = getState().settings
    setState({ settings: { ...settings, effects: true, animationSpeed: speed } })
    try {
      const tl = strikeTimeline(3)
      const arrivesAt = (tl.labels.impact * 1000) / gsap.globalTimeline.timeScale()
      expect(arrivesAt).toBeLessThan(280 / speed)
      expect(arrivesAt).toBeGreaterThan(200 / speed)
    } finally {
      setState({ settings })
      resetFxContext()
    }
  })

  it('FX-6: holds each combatant before the board re-renders, with a safety net past its own planned impact', () => {
    const groups = [
      { attackers: ['a1'], blockers: [], defenderId: 'p-opp' },
      { attackers: ['a2'], blockers: ['b1'], defenderId: 'p-opp' },
    ]
    primeCombatHolds(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups))
    expect(combatImpactRemaining('p-opp')).toBe(3280)
    expect(combatImpactRemaining('b1')).toBe(3520)
    expect(combatImpactRemaining('a2')).toBe(3520)
    vi.advanceTimersByTime(3300)
    expect(combatImpactRemaining('p-opp')).toBe(0)
    expect(combatImpactRemaining('b1')).toBe(220)
    clearCombatSnapshots()
    expect(combatImpactRemaining('b1')).toBe(0)
  })

  it('FX-6: releases each combatant when its own strike lands, not on a clock', () => {
    const groups = [
      { attackers: ['a1'], blockers: [], defenderId: 'p-opp' },
      { attackers: ['a2'], blockers: ['b1'], defenderId: 'p-opp' },
    ]
    primeCombatHolds(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups))
    playDamageStrikes(planDamageStrikes(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups)), ['a1', 'a2', 'b1'])
    vi.advanceTimersByTime(279)
    expect(combatImpactRemaining('p-opp')).toBeGreaterThan(0)
    vi.advanceTimersByTime(2)
    expect(combatImpactRemaining('p-opp')).toBe(0)
    expect(combatImpactRemaining('b1')).toBeGreaterThan(0)
    vi.advanceTimersByTime(240)
    expect(combatImpactRemaining('b1')).toBe(0)
    expect(combatImpactRemaining('a2')).toBe(0)
  })

  it('FX-6: life holds until the strike lands even when the strikes start long after the board re-rendered', () => {
    const groups = [{ attackers: ['a1'], blockers: [], defenderId: 'p-opp' }]
    const { result, rerender } = renderHook(({ life }) => useCombatHeld('p-opp', life), { initialProps: { life: 20 } })
    primeCombatHolds(view('DECLARE_BLOCKERS', groups), view('COMBAT_DAMAGE', groups))
    rerender({ life: 17 })
    act(() => { vi.advanceTimersByTime(250) })
    act(() => { playDamageStrikes([{ attackerId: 'a1', targetId: 'p-opp' }], ['a1']) })
    act(() => { vi.advanceTimersByTime(100) })
    expect(result.current).toBe(20)
    act(() => { vi.advanceTimersByTime(179) })
    expect(hits()).toBe(0)
    expect(result.current).toBe(20)
    act(() => { vi.advanceTimersByTime(2) })
    expect(hits()).toBe(1)
    expect(result.current).toBe(17)
  })

  it('FX-6: a strike whose animation ends before its impact timer still lands the hit once', async () => {
    resetFxContext()
    playDamageStrikes([{ attackerId: 'a1', targetId: 'p-opp' }], ['a1'])
    expect(combatImpactRemaining('p-opp')).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(0)
    expect(getFxDiagnostics().activeTimelines()).toBeGreaterThanOrEqual(1)
    gsap.globalTimeline.progress(1)
    expect(hits()).toBe(1)
    expect(combatImpactRemaining('p-opp')).toBe(0)
    expect(document.querySelectorAll('.combat-strike-ghost')).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2000)
    expect(hits()).toBe(1)
    resetFxContext()
  })

  it('FX-6: declaring attackers alone does not animate or sound a hit', () => {
    const me = makePlayer({ playerId: 'p-me', name: 'Me', controlled: true })
    const prev = view('DECLARE_ATTACKERS', [], { players: [me] })
    const next = view('DECLARE_ATTACKERS', [{ attackers: ['a1'], blockers: [], defenderId: 'p-opp' }], { players: [me] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(2000)
    expect(animate).not.toHaveBeenCalled()
    expect(hits()).toBe(0)
  })

  it('keeps a blocker that dies on screen until the strikes end, then burns it', () => {
    const bear = makePermanent({ id: 'b1', name: 'Grizzly Bears', cardTypes: ['CREATURE'] })
    const goblin = makePermanent({ id: 'a1', name: 'Goblin', cardTypes: ['CREATURE'] })
    const groups = [{ attackers: ['a1'], blockers: ['b1'], defenderId: 'p-opp' }]
    const opp = (battlefield: Record<string, typeof bear>, graveyard: Record<string, typeof bear> = {}) =>
      makePlayer({ playerId: 'p-opp', name: 'Opp', battlefield, graveyard })
    const me = makePlayer({ playerId: 'p-me', name: 'Me', battlefield: { a1: goblin } })
    const prev = view('DECLARE_BLOCKERS', groups, { players: [opp({ b1: bear }), me] })
    const next = view('COMBAT_DAMAGE', [{ attackers: ['a1'], blockers: [], isBlocked: true, defenderId: 'p-opp' }], {
      players: [opp({}, { b1: bear }), me],
    })

    snapshotCombatants(prev)
    recordCardPosition('b1', rect(420, 200), 'opponent-zone')
    document.querySelector('[data-card-id="b1"]')!.remove()
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    detectAndAnimateTransitions(prev, next)

    expect(document.querySelectorAll('.combat-strike-ghost')).toHaveLength(1)
    expect(broken).not.toHaveBeenCalled()
    vi.advanceTimersByTime(290)
    expect(hits()).toBe(1)
    expect(broken).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    expect(broken.mock.calls.map((c) => c[2])).toEqual(['shatter'])
    vi.advanceTimersByTime(100)
    expect(document.querySelectorAll('.combat-strike-ghost')).toHaveLength(0)
  })

  it('still lands the hit on the target when the attacker is not on screen', () => {
    playDamageStrikes([{ attackerId: 'missing', targetId: 'p-opp' }], [])
    vi.advanceTimersByTime(0)
    expect(hits()).toBe(1)
    expect(document.querySelector('[data-player-anchor]')?.classList.contains('took-damage')).toBe(true)
  })
})

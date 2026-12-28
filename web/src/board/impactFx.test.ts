import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cardManaColors, clearImpacts, getImpacts, particleVectors, slamSpell, spawnImpact, spellWeight } from './impactFx'
import { clearPendingSlams, detectAndAnimateTransitions } from './gameTransitionEngine'
import { clearGrandEntries, primeGrandEntries } from './grandEntry'
import { clearFlights, getActiveFlights, ENTER_FLIGHT_MS, ENTER_LAND_AT } from './flightManager'
import { clearCardPositionRegistry, recordCardPosition } from './cardPositionRegistry'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { CardView } from '../net/types'
import { vfx } from '../fx/vfxEngine'
import { damageNumbersFor, FALLEN } from './DamageNumber'

const rect = (left: number, top: number, width = 80, height = 112): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => {} } as DOMRect)

describe('cardManaColors', () => {
  it('reads the server colour flags in WUBRG order', () => {
    expect(cardManaColors({ color: { red: true, white: true } })).toEqual(['w', 'r'])
  })

  it('falls back to the mana cost symbols, including hybrids', () => {
    expect(cardManaColors({ color: null, manaCostLeftStr: ['{2}', '{G/U}', '{B}'] })).toEqual(['u', 'b', 'g'])
  })

  it('is empty for colourless cards', () => {
    expect(cardManaColors({ color: {}, manaCostLeftStr: ['{7}'] })).toEqual([])
    expect(cardManaColors(null)).toEqual([])
  })
})

describe('spellWeight', () => {
  it('FX-8: keeps cheap non-mythic spells light', () => {
    expect(spellWeight(makeCard({ name: 'Lightning Bolt', manaValue: 1, rarity: 'UNCOMMON' }))).toBe(0)
  })

  it('FX-8: marks five-drops and mythics as heavy', () => {
    expect(spellWeight(makeCard({ name: 'Wrath of God', manaValue: 5, rarity: 'RARE' }))).toBe(1)
    expect(spellWeight(makeCard({ name: 'Ragavan', manaValue: 1, rarity: 'MYTHIC' }))).toBe(1)
  })

  it('FX-8: marks seven-drops and expensive mythics as epic', () => {
    expect(spellWeight(makeCard({ name: 'Emrakul', manaValue: 15, rarity: 'MYTHIC' }))).toBe(2)
    expect(spellWeight(makeCard({ name: 'Craterhoof', manaValue: 8, rarity: 'RARE' }))).toBe(2)
    expect(spellWeight(makeCard({ name: 'Elspeth', manaValue: 5, rarity: 'MYTHIC' }))).toBe(2)
  })

  it('FX-8: never weighs abilities', () => {
    expect(spellWeight(makeCard({ name: 'Ability', manaValue: 9, isAbility: true, rarity: 'MYTHIC' }))).toBe(0)
  })
})

describe('particleVectors', () => {
  it('is deterministic per seed and spreads around the origin', () => {
    const a = particleVectors(42, 8, 100)
    expect(particleVectors(42, 8, 100)).toEqual(a)
    expect(a).toHaveLength(8)
    expect(a.some((p) => p.dx > 0)).toBe(true)
    expect(a.some((p) => p.dx < 0)).toBe(true)
    expect(a.every((p) => Math.hypot(p.dx, p.dy) <= 120)).toBe(true)
  })
})

describe('impact store', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    clearImpacts()
  })

  afterEach(() => {
    vi.useRealTimers()
    document.documentElement.innerHTML = '<head></head><body></body>'
  })

  it('spawns and expires an impact', () => {
    const fx = spawnImpact('sparks', rect(10, 20))
    expect(fx).not.toBeNull()
    expect(getImpacts()).toHaveLength(1)
    expect(getImpacts()[0]).toMatchObject({ kind: 'sparks', x: 50, y: 76 })
    vi.advanceTimersByTime(2000)
    expect(getImpacts()).toHaveLength(0)
  })

  it('keeps keyword impacts when generic sparks pile up past the cap', () => {
    spawnImpact('first-strike', rect(10, 20))
    spawnImpact('deathtouch', rect(10, 20))
    for (let i = 0; i < 14; i++) spawnImpact('sparks', rect(10, 20))
    expect(getImpacts().map((f) => f.kind)).toEqual(expect.arrayContaining(['first-strike', 'deathtouch']))
  })

  it('ignores positioned impacts without a usable rect', () => {
    expect(spawnImpact('sacrifice', null)).toBeNull()
    expect(spawnImpact('sacrifice', rect(0, 0, 0, 0))).toBeNull()
  })

  it('FX-8: slams a heavy spell after the landing delay and quakes the board', () => {
    document.body.innerHTML = '<div class="board-shell"></div>'
    const weight = slamSpell(makeCard({ name: 'Ulamog', manaValue: 10, color: {} }))
    expect(weight).toBe(2)
    expect(getImpacts()).toHaveLength(0)
    vi.advanceTimersByTime(400)
    expect(getImpacts()).toEqual([expect.objectContaining({ kind: 'slam', weight: 2 })])
    expect(document.querySelector('.board-shell')?.classList.contains('fx-quake-2')).toBe(true)
  })

  it('FX-8: does not slam light spells', () => {
    expect(slamSpell(makeCard({ name: 'Opt', manaValue: 1 }))).toBe(0)
    vi.advanceTimersByTime(1000)
    expect(getImpacts()).toHaveLength(0)
  })
})

describe('transition engine impacts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16))
    clearImpacts()
    clearFlights()
    clearCardPositionRegistry()
    clearPendingSlams()
    document.body.innerHTML = `
      <div class="player-zone" data-player-id="p-bob" data-player-name="Bob">
        <div class="creatures-band"><div data-card-id="c-bear"></div><div data-card-id="t-new"></div></div>
        <div class="graveyard-stack"></div>
        <div class="exile-stack"></div>
      </div>`
    const spy = (sel: string, r: DOMRect) => {
      const el = document.querySelector(sel)
      if (el) vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(r)
    }
    spy('[data-card-id="c-bear"]', rect(400, 300))
    spy('[data-card-id="t-new"]', rect(500, 300))
    spy('.creatures-band', rect(300, 300, 600, 112))
    spy('.graveyard-stack', rect(100, 100))
    spy('.exile-stack', rect(100, 250))
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const bear = makePermanent({ id: 'c-bear', name: 'Grizzly Bears', cardTypes: ['CREATURE'] })

  it('FX-19: a creature that dies breaks where it stood, and only its light flies to the graveyard', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const prev = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': bear } })] })
    const next = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: {}, graveyard: { 'c-bear': bear } })] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(40)
    expect(broken.mock.calls.map((c) => c[2])).toEqual(['shatter'])
    expect(getActiveFlights().find((f) => f.cardId === 'c-bear')?.broken).toBe('shatter')
  })

  it('sacrificed lands fly to the graveyard without the burn effect', () => {
    const land = makePermanent({ id: 'c-bear', name: 'Polluted Delta', cardTypes: ['LAND'] })
    const prev = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': land } })] })
    const next = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: {}, graveyard: { 'c-bear': land } })] })
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    detectAndAnimateTransitions(prev, next)
    expect(getImpacts()).toHaveLength(0)
    expect(broken).not.toHaveBeenCalled()
    vi.advanceTimersByTime(40)
    expect(getActiveFlights().find((f) => f.cardId === 'c-bear')?.variant).toBeUndefined()
  })

  it('FX-19: an exiled permanent dissolves into light', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const prev = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': bear } })] })
    const next = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: {}, exile: { 'c-bear': bear } })] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(40)
    expect(broken.mock.calls.map((c) => c[2])).toEqual(['light'])
    expect(getActiveFlights().find((f) => f.cardId === 'c-bear')?.broken).toBe('light')
    expect(getActiveFlights().find((f) => f.cardId === 'c-bear')?.variant).toBe('exile')
  })

  it('FX-19: a token breaks like any card, and nothing flies anywhere', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const token = makePermanent({ id: 'c-bear', name: 'Soldier', isToken: true })
    const prev = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': token } })] })
    const next = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: {} })] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(40)
    expect(broken.mock.calls.map((c) => c[2])).toEqual(['shatter'])
    expect(getImpacts()).toHaveLength(0)
    expect(getActiveFlights()).toHaveLength(0)
  })

  it.each([
    ['{R}', 'burn'],
    ['{1}{B}', 'wither'],
  ])('FX-19: a creature killed by a %s spell dies of it (%s)', (cost, style) => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const spell = makeCard({ id: 's-kill', name: 'Kill', cardTypes: ['INSTANT'], manaCostLeftStr: [cost], ...{ targets: ['c-bear'] } })
    const prev = makeGameView({ stack: { 's-kill': spell }, players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': bear } })] })
    const next = makeGameView({ stack: {}, players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: {}, graveyard: { 'c-bear': bear, 's-kill': spell } })] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(3000)
    expect(broken.mock.calls.map((c) => c[2])).toEqual([style])
  })

  it('FX-19: a red creature entering is not the cause of a death beside it', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const goblin = makeCard({ id: 's-goblin', name: 'Goblin', cardTypes: ['CREATURE'], manaCostLeftStr: ['{R}'] })
    const prev = makeGameView({ stack: { 's-goblin': goblin }, players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': bear } })] })
    const next = makeGameView({ stack: {}, players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 's-goblin': makePermanent({ id: 's-goblin', name: 'Goblin' }) }, graveyard: { 'c-bear': bear } })] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(3000)
    expect(broken.mock.calls.map((c) => c[2])).toEqual(['shatter'])
  })

  it('FX-19: the server deals the damage in one view and buries the creature in the next: the spell is still the cause, and the hit lands first', () => {
    const broken = vi.spyOn(vfx, 'breakCard').mockImplementation(() => {})
    const landings: Array<{ x: number; y: number } | null> = []
    const launched = vi.spyOn(vfx, 'spell').mockImplementation(() => ({
      land: (at) => {
        landings.push(at ? { x: at.left + at.width / 2, y: at.top + at.height / 2 } : null)
        expect(broken, 'the card stands until the hit lands').not.toHaveBeenCalled()
      },
    }) as ReturnType<typeof vfx.spell>)
    const spell = makeCard({ id: 's-kill', name: 'Bolt', cardTypes: ['INSTANT'], manaCostLeftStr: ['{R}'], ...{ targets: ['c-bear'] } })
    const player = (battlefield: object, graveyard: object) => makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: battlefield as never, graveyard: graveyard as never })
    recordCardPosition('s-kill', rect(900, 100), 'stack-zone')
    const cast = makeGameView({ stack: { 's-kill': spell }, players: [player({ 'c-bear': bear }, {})] })
    const dealt = makeGameView({ stack: {}, players: [player({ 'c-bear': { ...bear, damage: 3 } }, { 's-kill': spell })] })
    const buried = makeGameView({ stack: {}, players: [player({}, { 's-kill': spell, 'c-bear': bear })] })
    document.querySelector('[data-card-id="c-bear"]')!.classList.add('card-slot')
    detectAndAnimateTransitions(cast, dealt)
    vi.advanceTimersByTime(5)
    recordCardPosition('c-bear', rect(400, 300), 'player-zone')
    const slot = document.querySelector('[data-card-id="c-bear"]')!
    vi.spyOn(slot, 'getBoundingClientRect').mockReturnValue(rect(100, 100))
    document.querySelector('.graveyard-stack')!.appendChild(slot)
    detectAndAnimateTransitions(dealt, buried)
    recordCardPosition('c-bear', rect(100, 100), 'player-zone')
    vi.advanceTimersByTime(3000)
    expect(launched).toHaveBeenCalledTimes(1)
    const stood = rect(400, 300)
    expect(landings).toEqual([{ x: stood.left + stood.width / 2, y: stood.top + stood.height / 2 }])
    expect(broken.mock.calls.map((c) => c[2])).toEqual(['burn'])
    expect(damageNumbersFor('card:c-bear'), 'the card on the pile shows no damage').toHaveLength(0)
    expect(damageNumbersFor(FALLEN)).toEqual([expect.objectContaining({ amount: 3, at: expect.objectContaining({ left: 400, top: 300 }) })])
  })

  it('pops a token that enters the battlefield', () => {
    const token = makePermanent({ id: 't-new', name: 'Treasure', isToken: true })
    const prev = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: {} })] })
    const next = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 't-new': token } })] })
    detectAndAnimateTransitions(prev, next)
    vi.advanceTimersByTime(40)
    expect(getImpacts().map((f) => f.kind)).toContain('token-pop')
  })

  describe('heavy spell slam waits for the spell to resolve', () => {
    const titan = makeCard({ id: 's-titan', name: 'Titan', manaValue: 8, rarity: 'MYTHIC', cardTypes: ['CREATURE'], controllerName: 'Bob' })
    const wrath = makeCard({ id: 's-wrath', name: 'Wrath', manaValue: 7, rarity: 'RARE', cardTypes: ['SORCERY'], controllerName: 'Bob' })
    const view = (stack: Record<string, CardView>, bob: Partial<Parameters<typeof makePlayer>[0]> = {}, extra: Partial<Parameters<typeof makeGameView>[0]> = {}) =>
      makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', ...bob })], stack, priorityPlayerName: 'Bob', ...extra })
    const slams = () => getImpacts().filter((f) => f.kind === 'slam')

    it('FX-8: does not slam while the spell is on the stack, even once the cast is paid', () => {
      detectAndAnimateTransitions(view({}), view({ 's-titan': titan }))
      detectAndAnimateTransitions(view({ 's-titan': titan }), view({ 's-titan': titan }, {}, { priorityPlayerName: 'Alice' }))
      vi.advanceTimersByTime(1000)
      expect(slams()).toHaveLength(0)
    })

    it('FX-8: slams when a permanent spell resolves onto the battlefield', () => {
      detectAndAnimateTransitions(view({}), view({ 's-titan': titan }))
      detectAndAnimateTransitions(view({ 's-titan': titan }), view({}, { battlefield: { 's-titan': makePermanent({ id: 's-titan', name: 'Titan' }) } }))
      vi.advanceTimersByTime(400)
      expect(slams()).toHaveLength(0)
      vi.advanceTimersByTime(ENTER_FLIGHT_MS * ENTER_LAND_AT)
      expect(slams()).toEqual([expect.objectContaining({ weight: 2 })])
    })

    it('FX-8, FX-20: a card that makes an entrance hits the table once, without the slam of its spell', () => {
      const entered = view({}, { battlefield: { 's-titan': makePermanent({ id: 's-titan', name: 'Titan', cardTypes: ['CREATURE'], rarity: 'MYTHIC' }) } })
      detectAndAnimateTransitions(view({}), view({ 's-titan': titan }))
      primeGrandEntries(view({ 's-titan': titan }), entered)
      detectAndAnimateTransitions(view({ 's-titan': titan }), entered)
      vi.advanceTimersByTime(700)
      expect(slams()).toHaveLength(0)
      vi.advanceTimersByTime(500)
      expect(slams()).toHaveLength(0)
      clearGrandEntries()
    })

    it('FX-8: slams when an instant or sorcery resolves to the graveyard', () => {
      detectAndAnimateTransitions(view({}), view({ 's-wrath': wrath }))
      detectAndAnimateTransitions(view({ 's-wrath': wrath }), view({}, { graveyard: { 's-wrath': wrath } }))
      vi.advanceTimersByTime(400)
      expect(slams()).toHaveLength(1)
    })

    it('FX-8: never slams a countered creature or a cast cancelled back to hand', () => {
      detectAndAnimateTransitions(view({}), view({ 's-titan': titan }))
      detectAndAnimateTransitions(view({ 's-titan': titan }), view({}, { graveyard: { 's-titan': titan } }))
      detectAndAnimateTransitions(view({}), view({ 's-titan': titan }))
      detectAndAnimateTransitions(view({ 's-titan': titan }), view({}, {}, { myHand: { 's-titan': titan } }))
      vi.advanceTimersByTime(1000)
      expect(slams()).toHaveLength(0)
    })
  })

  it('throws sparks when a creature takes damage', () => {
    const prev = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': bear } })] })
    const hurt = { ...bear, damage: 2 }
    const next = makeGameView({ players: [makePlayer({ playerId: 'p-bob', name: 'Bob', battlefield: { 'c-bear': hurt } })] })
    detectAndAnimateTransitions(prev, next)
    expect(getImpacts().map((f) => f.kind)).toContain('sparks')
  })
})

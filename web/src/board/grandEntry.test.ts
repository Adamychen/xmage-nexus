import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { PermanentView } from '../net/types'
import { setState } from '../state/state'
import { clearFlights, getActiveFlights, startCardFlight, ENTER_FLIGHT_MS } from './flightManager'
import { clearGrandEntries, entranceMs, entranceName, grandEntryOf, grandRank, isGrandName, primeGrandEntries } from './grandEntry'

const legend = (id: string, extra: Partial<PermanentView> = {}) =>
  makePermanent({ id, name: `${id}, the Great`, cardTypes: ['CREATURE'], superTypes: ['LEGENDARY'], rarity: 'RARE', ...extra })
const view = (perms: PermanentView[], other: PermanentView[] = []) => makeGameView({
  players: [
    makePlayer({ playerId: 'me', name: 'Me', battlefield: Object.fromEntries(perms.map((p) => [p.id, p])) }),
    makePlayer({ playerId: 'opp', name: 'Opp', battlefield: Object.fromEntries(other.map((p) => [p.id, p])) }),
  ],
})
const rect = (left: number, top: number) => ({ left, top, width: 80, height: 112, right: left + 80, bottom: top + 112, x: left, y: top, toJSON: () => {} }) as DOMRect

describe('grand entries', () => {
  beforeEach(() => {
    clearGrandEntries()
    clearFlights()
    setState({ settings: { effects: true, animationSpeed: 1 } as never })
  })

  it('FX-20: legendary and mythic permanents rank, and lands, tokens and hidden cards do not', () => {
    expect(grandRank(legend('a'))).toEqual({ legendary: true, mythic: false })
    expect(grandRank(legend('a', { rarity: 'MYTHIC' }))).toEqual({ legendary: true, mythic: true })
    expect(grandRank(legend('a', { superTypes: [], rarity: 'MYTHIC' }))).toEqual({ legendary: false, mythic: true })
    expect(grandRank(legend('a', { superTypes: [] }))).toBeNull()
    expect(grandRank(legend('a', { cardTypes: ['LAND'] }))).toBeNull()
    expect(grandRank(legend('a', { isToken: true }))).toBeNull()
    expect(grandRank(legend('a', { faceDown: true }))).toBeNull()
    expect(grandRank(legend('a', { cardTypes: ['SORCERY'] }))).toBeNull()
  })

  it('FX-20: only the first entry of a card in the game is a grand one', () => {
    const empty = view([])
    primeGrandEntries(empty, view([legend('a')]))
    expect(grandEntryOf('a')).toMatchObject({ legendary: true, mythic: false })
    primeGrandEntries(view([legend('a')]), empty)
    primeGrandEntries(empty, view([legend('a')]))
    expect(grandEntryOf('a')).toBeNull()
    primeGrandEntries(empty, view([], [legend('z', { name: 'a, the Great' })]))
    expect(grandEntryOf('z')).toBeNull()
    clearGrandEntries()
    primeGrandEntries(empty, view([legend('a')]))
    expect(grandEntryOf('a')).not.toBeNull()
  })

  it('FX-8: the slam of the spell gives way only in the update its card makes the entrance', () => {
    const next = view([legend('a')])
    primeGrandEntries(view([]), next)
    expect(isGrandName('a, the Great', next)).toBe(true)
    expect(isGrandName('a, the Great', view([legend('a')]))).toBe(false)
    expect(isGrandName('Other', next)).toBe(false)
  })

  it('FX-20: a card that stays on the board does not make its entrance again', () => {
    vi.useFakeTimers()
    primeGrandEntries(view([]), view([legend('a')]))
    vi.advanceTimersByTime(2000)
    expect(grandEntryOf('a')).toBeNull()
    vi.useRealTimers()
  })

  it('FX-20: a second start of the same entrance does not shorten it, and leaving the board ends it', () => {
    primeGrandEntries(view([]), view([legend('a')]))
    const start = (to: DOMRect, variant?: 'enter') => startCardFlight(makeCard({ id: 'a', name: 'A' }), rect(900, 300), to, ENTER_FLIGHT_MS, undefined, { variant })
    start(rect(300, 400), 'enter')
    const [flight] = getActiveFlights()
    const length = flight!.duration
    start(rect(360, 400), 'enter')
    expect(flight!.duration).toBe(length)
    start(rect(600, 700))
    expect(flight!.grand).toBeUndefined()
    expect(flight!.duration).toBeLessThan(length)
  })

  it('reading the same update twice keeps the decision', () => {
    const next = view([legend('a')])
    primeGrandEntries(view([]), next)
    primeGrandEntries(view([]), next)
    expect(grandEntryOf('a')).not.toBeNull()
  })

  it('FX-20: when several enter at once only the most important one does, and the others keep theirs for later', () => {
    primeGrandEntries(view([]), view([legend('a'), legend('b', { rarity: 'MYTHIC' })], [legend('c', { superTypes: [], rarity: 'MYTHIC' })]))
    expect(['a', 'b', 'c'].filter((id) => grandEntryOf(id))).toEqual(['b'])
    primeGrandEntries(view([]), view([legend('a')]))
    expect(grandEntryOf('a')).not.toBeNull()
  })

  it('a permanent changing sides and the first view of a game are not entries', () => {
    primeGrandEntries(null, view([legend('a')]))
    expect(grandEntryOf('a')).toBeNull()
    primeGrandEntries(view([legend('a')]), view([], [legend('a')]))
    expect(grandEntryOf('a')).toBeNull()
  })

  it('shows the short name of a card, and the front face of a double one', () => {
    expect(entranceName('Sheoldred, the Apocalypse')).toBe('Sheoldred')
    expect(entranceName('Omnath, Locus of Creation // Other')).toBe('Omnath')
    expect(entranceName('Baneslayer Angel')).toBe('Baneslayer Angel')
  })

  it('FX-20: the entry flight takes the length of the entrance, whoever starts it', () => {
    primeGrandEntries(view([]), view([legend('a', { rarity: 'MYTHIC' })]))
    startCardFlight(makeCard({ id: 'a', name: 'A' }), rect(900, 300), rect(300, 400), ENTER_FLIGHT_MS, undefined, { variant: 'enter' })
    startCardFlight(makeCard({ id: 'b', name: 'B' }), rect(900, 300), rect(300, 400), ENTER_FLIGHT_MS, undefined, { variant: 'enter' })
    const [grand, plain] = getActiveFlights()
    expect(grand).toMatchObject({ grand: { mythic: true, legendary: true }, duration: entranceMs(grandEntryOf('a')!) })
    expect(plain!.grand).toBeUndefined()
    expect(plain!.duration).toBe(ENTER_FLIGHT_MS)
  })
})

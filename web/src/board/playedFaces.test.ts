import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearPlayedFaces, entryFlightPending, playedCard, primePlayedFaces } from './playedFaces'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { CardView, GameView, PlayerView } from '../net/types'

const bolt = (over: Partial<CardView> = {}): CardView =>
  makeCard({ id: 'bolt', name: 'Lightning Bolt', cardTypes: ['INSTANT'], controllerId: 'them', ...over })
const land = (over: Record<string, unknown> = {}) => makePermanent({ id: 'land', name: 'Kessig Wolf Run', cardTypes: ['LAND'], ...over } as never)

function view(over: Partial<GameView> = {}, them: Partial<PlayerView> = {}, me: Partial<PlayerView> = {}): GameView {
  return makeGameView({
    players: [makePlayer({ playerId: 'me', name: 'Me', controlled: true, ...me }), makePlayer({ playerId: 'them', name: 'Them', ...them })],
    stack: {},
    ...over,
  })
}

describe('FX-21: which cards were just played, and which of them nobody had seen', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    vi.useRealTimers()
    clearPlayedFaces()
  })

  it('FX-21: a spell or a land an opponent plays from their hand was hidden until now', () => {
    primePlayedFaces(view(), view({ stack: { bolt: bolt() } }, { battlefield: { land: land() } }))
    expect(playedCard('bolt')?.hidden).toBe(true)
    expect(playedCard('land')?.hidden).toBe(true)
  })

  it('FX-21: a card its player already saw is never turned down', () => {
    primePlayedFaces(view({ myHand: { bolt: bolt() } }), view({ stack: { bolt: bolt({ controllerId: 'me' }) } }, {}, { battlefield: { land: land() } }))
    expect(playedCard('bolt')?.hidden).toBe(false)
    expect(playedCard('land')?.hidden).toBe(false)
  })

  it.each([
    ['cast from a graveyard', { graveyard: { bolt: bolt() } }, bolt()],
    ['an ability', {}, bolt({ isAbility: true })],
  ])('FX-21: %s was not hidden', (_what, them, spell) => {
    primePlayedFaces(view({}, them as Partial<PlayerView>), view({ stack: { bolt: spell } }))
    expect(playedCard('bolt')?.hidden).toBe(false)
  })

  it('FX-21: a permanent that comes back from a graveyard was not hidden', () => {
    primePlayedFaces(view({}, { graveyard: { land: land() } }), view({}, { battlefield: { land: land() } }))
    expect(playedCard('land')?.hidden).toBe(false)
  })

  it('FX-21: a face-down card is left alone, so nothing is said about it', () => {
    primePlayedFaces(view(), view({ stack: { bolt: bolt({ faceDown: true }) } }, { battlefield: { land: land({ faceDown: true }) } }))
    expect(playedCard('bolt')).toBeNull()
    expect(playedCard('land')).toBeNull()
  })

  it('FX-21: a board seen for the first time was not played in front of anybody', () => {
    primePlayedFaces(null, view({ stack: { bolt: bolt() } }, { battlefield: { land: land() } }))
    expect(playedCard('bolt')).toBeNull()
    expect(playedCard('land')).toBeNull()
  })

  it('FX-21: the place of a permanent waits for its flight only while that can still start', () => {
    primePlayedFaces(view(), view({}, { battlefield: { land: land() } }))
    expect(entryFlightPending('land')).toBe(true)
    vi.advanceTimersByTime(500)
    expect(entryFlightPending('land')).toBe(false)
  })
})

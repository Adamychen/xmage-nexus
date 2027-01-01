import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CardSlot from './CardSlot'
import FlyingCardOverlay from './FlyingCardOverlay'
import { StackCardFace } from './StackCardFace'
import { clearFlights, startCardFlight } from './flightManager'
import { clearPlayedFaces, primePlayedFaces, READ_BY_MS } from './playedFaces'
import { resetFxContext } from '../fx/fxEngine'
import { setSetting } from '../state/store'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { CardView, GameView, PermanentView } from '../net/types'

const art = vi.hoisted(() => ({
  url: null as string | null,
  readers: new Set<() => void>(),
  arrive(url: string) {
    this.url = url
    for (const read of this.readers) read()
  },
}))
vi.mock('../cards/useCardImageUrl', async () => {
  const { useSyncExternalStore } = await import('react')
  const subscribe = (read: () => void) => {
    art.readers.add(read)
    return () => art.readers.delete(read)
  }
  return { useCardImageUrl: (card: unknown) => useSyncExternalStore(subscribe, () => (card ? art.url : null)) }
})

const PICTURE = 'https://img.test/picture.jpg'
const spell: CardView = makeCard({ id: 'spell', name: 'Shock', cardTypes: ['INSTANT'], controllerId: 'them', rules: ['Shock deals 2 damage to any target.'] })
const land = makePermanent({ id: 'land', name: 'Kessig Wolf Run', cardTypes: ['LAND'], controllerId: 'them', rules: ['{T}: Add {C}.'] } as never) as PermanentView

const rect = (left: number, top: number) =>
  ({ left, top, width: 100, height: 140, right: left + 100, bottom: top + 140, x: left, y: top, toJSON: () => ({}) }) as DOMRect

function view(over: Partial<GameView> = {}, battlefield: Record<string, PermanentView> = {}): GameView {
  return makeGameView({
    players: [makePlayer({ playerId: 'me', name: 'Me', controlled: true }), makePlayer({ playerId: 'them', name: 'Them', battlefield })],
    stack: {},
    ...over,
  })
}

const PLACES = [
  { where: 'on the stack', name: 'Shock', draw: (rendered = false) => <StackCardFace id="spell" card={spell} rendered={rendered} /> },
  { where: 'on the battlefield', name: 'Kessig Wolf Run', draw: () => <CardSlot card={land} /> },
  { where: 'in the air', name: 'Shock', draw: () => <FlyingCardOverlay /> },
]

const back = () => document.querySelector('[data-played-back]:not(.face-turn-out, .face-fade-out)')
const text = () => document.querySelector('.rc:not(.played-under)')
const picture = () => document.querySelector(`img[src="${PICTURE}"]`)

describe('FX-21: a card just played never shows a plate with its name while its picture arrives', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    art.url = null
    clearFlights()
    resetFxContext()
    primePlayedFaces(view(), view({ stack: { spell } }, { land }))
    startCardFlight(spell, rect(50, 0), rect(500, 250), 2000)
  })

  afterEach(() => {
    cleanup()
    clearFlights()
    clearPlayedFaces()
    resetFxContext()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setSetting('cardRender', 'image')
  })

  describe.each(PLACES)('$where', ({ name, draw }) => {
    it('FX-21: it is its back until its picture is ready, and then its picture', () => {
      render(draw())
      expect(back()).not.toBeNull()
      expect(text()).toBeNull()

      act(() => art.arrive(PICTURE))
      expect(picture()).not.toBeNull()
      expect(back()).toBeNull()
      expect(text()).toBeNull()
    })

    it('FX-21: with no picture in time it is read as its text', () => {
      render(draw())
      act(() => vi.advanceTimersByTime(READ_BY_MS + 20))
      expect(back()).toBeNull()
      expect(text()?.getAttribute('aria-label')).toContain(name)

      act(() => art.arrive(PICTURE))
      expect(picture()).not.toBeNull()
    })

    it('FX-21: a picture that was ready is there from the first frame', () => {
      art.url = PICTURE
      render(draw())
      expect(picture()).not.toBeNull()
      expect(document.querySelector('[data-played-back]')).toBeNull()
    })

    it('FX-21: in the text look there is nothing to wait for', () => {
      setSetting('cardRender', 'rendered')
      render(draw(true))
      expect(back()).toBeNull()
      expect(text()).not.toBeNull()
    })
  })

  it('FX-21: a card its player already knew is its text at once, never its back', () => {
    clearPlayedFaces()
    primePlayedFaces(view({ myHand: { spell } }), view({ stack: { spell: { ...spell, controllerId: 'me' } } }))
    render(<StackCardFace id="spell" card={spell} rendered={false} />)
    expect(back()).toBeNull()
    expect(text()).not.toBeNull()
  })

  it('FX-21: with reduced motion the back fades off the picture instead of turning', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {} }))
    render(PLACES[0]!.draw())
    act(() => art.arrive(PICTURE))
    expect(document.querySelector('.face-turn-out, .face-turn-in')).toBeNull()
    expect(document.querySelector('[data-played-back].face-fade-out')).not.toBeNull()
    act(() => vi.advanceTimersByTime(200))
    expect(document.querySelector('[data-played-back]')).toBeNull()
  })

  it('FX-21: a compact tile without art is a field of its mana, never the empty plate', () => {
    render(<CardSlot card={land} compact />)
    expect(back()).not.toBeNull()
    act(() => vi.advanceTimersByTime(READ_BY_MS + 20))
    expect(back()).toBeNull()
    expect(document.querySelector('[data-played-tile]')).not.toBeNull()
    expect(document.querySelector('.card-placeholder')).toBeNull()

    act(() => art.arrive(PICTURE))
    expect(picture()).not.toBeNull()
    expect(document.querySelector('[data-played-tile].played-under')).not.toBeNull()
    act(() => vi.advanceTimersByTime(200))
    expect(document.querySelector('[data-played-tile]')).toBeNull()
  })

  it('FX-21: a face-down card is a back in the air for the whole of its trip, with no name on it', () => {
    clearFlights()
    startCardFlight({ ...spell, id: 'morph', name: 'Den Protector', faceDown: true }, rect(50, 0), rect(500, 250), 2000)
    render(<FlyingCardOverlay />)
    act(() => vi.advanceTimersByTime(READ_BY_MS + 20))
    expect(document.querySelector('.flying-card-item')).not.toBeNull()
    expect(text()).toBeNull()
    expect(document.body.textContent).not.toContain('Den Protector')
  })
})

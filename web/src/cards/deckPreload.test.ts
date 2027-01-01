import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardView, DeckJson, GameView } from '../net/types'
import { answerPrintingSearch } from '../__fixtures__/scryfallSearch'
import { setCardLanguage } from '../i18n'
import { setState } from '../state/store'
import { resetCardArtPreferences, setCardArtPreference } from './artPreferences'
import { awaitImageUrl, peekImageUrl, resetCardImageCache } from './cardImages'
import { resetCustomCardArtCache, setCustomCardArtDataUrl } from './customCardArt'
import { deckIsInPlay, imageAllowance, preloadDeckArt, useDeckPreload } from './deckPreload'
import { setScryfallPacing } from './scryfallClient'

const COLLECTION = 'https://api.scryfall.com/cards/collection'
const IMAGE_MS = 200
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let asked: string[] = []
let batches: string[][] = []
/** Cards with no Spanish printing. */
let untranslated: string[] = []
let images: { url: string; priority: string }[] = []

const entry = (i: number, over: Partial<DeckJson['cards'][number]> = {}) => ({ cardName: `Card ${i}`, setCode: 'MKM', cardNumber: String(i), amount: 1, ...over })
const deckOf = (n: number): DeckJson => ({ name: 'Mine', cards: Array.from({ length: n }, (_, i) => entry(i + 1)), sideboard: [] })
const view = (i: number, set = 'MKM') => ({ id: `c${set}${i}`, name: `Card ${i}`, expansionSetCode: set, cardNumber: String(i) }) as CardView
const gameWith = (hand: CardView[]) => ({ players: [{ playerId: 'me', controlled: true }], myHand: Object.fromEntries(hand.map((c) => [c.id, c])) }) as unknown as GameView

function stubConnection(connection: object | undefined) {
  Object.defineProperty(navigator, 'connection', { value: connection, configurable: true })
}

function stubPointer(pointer: 'coarse' | 'fine') {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === `(pointer: ${pointer})` }))
}

async function loadAsDrawn(card: CardView) {
  void awaitImageUrl(card)
  await vi.advanceTimersByTimeAsync(1000)
}

describe('CRD-13 preloading the art of the player\'s own deck', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    resetCardImageCache()
    resetCustomCardArtCache()
    resetCardArtPreferences()
    setScryfallPacing({ spacingMs: 150, limitedSpacingMs: 500, maxConcurrent: 3 })
    asked = []
    batches = []
    untranslated = []
    images = []
    vi.stubGlobal('Image', class {
      fetchPriority = 'auto'
      decoding = 'auto'
      onload: (() => void) | null = null
      private url = ''
      get src() { return this.url }
      set src(url: string) {
        this.url = url
        if (!url) return
        images.push({ url, priority: this.fetchPriority })
        setTimeout(() => this.onload?.(), IMAGE_MS)
      }
      async decode() { await wait(IMAGE_MS) }
    })
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      asked.push(url)
      await wait(200)
      const answer = (body: object) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body })
      const cardOf = (set: string, n: string, lang = 'en') => ({ object: 'card', name: `Card ${n}`, set, collector_number: n, image_uris: { normal: `https://img.test/${set}/${n}/${lang}` } })
      if (url === COLLECTION) {
        const { identifiers } = JSON.parse(String(init.body)) as { identifiers: { set: string; collector_number: string }[] }
        batches.push(identifiers.map((id) => `${id.set}/${id.collector_number}`))
        return answer({ data: identifiers.map((id) => cardOf(id.set, id.collector_number)) })
      }
      if (url.includes('/cards/search?')) {
        const { asked: cards, body, status } = answerPrintingSearch(url, (_set, n, lang) => lang === 'en' || !untranslated.includes(n))
        batches.push(cards)
        return { ...answer(body), ok: status === 200, status }
      }
      const [, set, n, lang] = /cards\/([^/]+)\/([^/?]+)(?:\/(\w+))?\?/.exec(url) ?? []
      return answer(cardOf(set, n, lang))
    }))
  })
  afterEach(() => {
    stubConnection(undefined)
    setState({ gameId: null, game: null, myDeck: null })
    setCardLanguage('en')
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('CRD-13: brings a 100-card deck in two batches, its images at low priority, and a draw shows it at once', async () => {
    void preloadDeckArt(deckOf(100))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(batches.map((b) => b.length)).toEqual([75, 25])
    expect(asked).toHaveLength(2)
    expect(images).toHaveLength(100)
    expect(new Set(images.map((i) => i.priority))).toEqual(new Set(['low']))
    expect(peekImageUrl('MKM/42')).toBe('https://img.test/mkm/42/en')
  })

  it('CRD-13: no image of the deck starts while a card on screen has work going', async () => {
    void preloadDeckArt(deckOf(30))
    await vi.advanceTimersByTimeAsync(500)
    const before = images.length
    void awaitImageUrl(view(1, 'BLB'))
    await vi.advanceTimersByTimeAsync(300)
    const started = images.slice(before)
    expect(started.filter((i) => i.priority === 'low').length).toBeLessThanOrEqual(3)
    expect(started.at(-1)).toEqual({ url: 'https://img.test/blb/1/en', priority: 'high' })
    await vi.advanceTimersByTimeAsync(10_000)
    expect(peekImageUrl('MKM/30')).not.toBeNull()
  })

  it('CRD-13: follows the art preference and leaves out cards with an uploaded image or no printing', async () => {
    setCardArtPreference('Card 1', 'SLD', '7')
    setCustomCardArtDataUrl('Card 2', 'data:image/jpeg;base64,MINE')
    const deck = deckOf(3)
    deck.cards.push(entry(4, { setCode: '', cardNumber: '' }))
    void preloadDeckArt(deck)
    await vi.advanceTimersByTimeAsync(5000)
    expect(batches).toEqual([['sld/7', 'mkm/3']])
  })

  it('CRD-13: in another language the deck is brought in batches too', async () => {
    setCardLanguage('es')
    untranslated = ['3']
    void preloadDeckArt(deckOf(100))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(batches.map((b) => b.length)).toEqual([45, 45, 10])
    expect(asked).toHaveLength(3)
    expect(images).toHaveLength(100)
    expect(peekImageUrl('MKM/2')).toBe('https://img.test/mkm/2/es')
    expect(peekImageUrl('MKM/3')).toBe('https://img.test/mkm/3/en')
  })

  it('CRD-13: on mobile data only the addresses are brought, and a draw asks Scryfall for nothing', async () => {
    stubConnection({ type: 'cellular' })
    void preloadDeckArt(deckOf(100))
    await vi.advanceTimersByTimeAsync(30_000)
    expect(asked).toEqual([COLLECTION, COLLECTION])
    expect(images).toEqual([])
    void awaitImageUrl(view(42))
    await vi.advanceTimersByTimeAsync(IMAGE_MS + 50)
    expect(asked).toHaveLength(2)
    expect(images).toEqual([{ url: 'https://img.test/mkm/42/en', priority: 'high' }])
  })

  it('CRD-13: a phone that does not say how it is connected gets the ten cards with most copies', async () => {
    stubPointer('coarse')
    const deck = deckOf(60)
    for (const n of [31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41]) deck.cards[n - 1].amount = 4
    await loadAsDrawn(view(31))
    images = []
    void preloadDeckArt(deck)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(images.map((i) => i.url)).toEqual([32, 33, 34, 35, 36, 37, 38, 39, 40, 41].map((n) => `https://img.test/mkm/${n}/en`))
  })

  it.each([
    ['a phone on Wi-Fi', { type: 'wifi' }, 'coarse', Infinity],
    ['a phone on mobile data', { type: 'cellular' }, 'coarse', 0],
    ['a phone set to save data, on Wi-Fi', { type: 'wifi', saveData: true }, 'coarse', 0],
    ['a phone with a connection it does not name', { type: 'unknown' }, 'coarse', 10],
    ['an iPhone', undefined, 'coarse', 10],
    ['a computer', undefined, 'fine', Infinity],
    ['a computer in Chrome, which says how fast and not which', { effectiveType: '4g' }, 'fine', Infinity],
  ] as const)('CRD-13: images allowed on %s', (_name, connection, pointer, allowed) => {
    stubConnection(connection)
    stubPointer(pointer)
    expect(imageAllowance()).toBe(allowed)
  })

  it('CRD-13: leaving Wi-Fi in the middle of the preload stops the images', async () => {
    const connection = { type: 'wifi' }
    stubConnection(connection)
    void preloadDeckArt(deckOf(60))
    await vi.advanceTimersByTimeAsync(1000)
    connection.type = 'cellular'
    const before = images.length
    expect(before).toBeGreaterThan(0)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(images.length).toBe(before)
  })

  it('CRD-13: brings nothing when the browser saves data', async () => {
    stubConnection({ saveData: true })
    void preloadDeckArt(deckOf(10))
    await vi.advanceTimersByTimeAsync(5000)
    expect(asked).toEqual([])
    expect(images).toEqual([])
  })

  it('CRD-13: only the deck being played counts, not the one a draft left in the store', () => {
    const deck = deckOf(10)
    expect(deckIsInPlay(deck, gameWith([view(1), view(2)]))).toBe(true)
    expect(deckIsInPlay(deck, gameWith([view(50), view(51), view(1)]))).toBe(false)
    expect(deckIsInPlay(deck, gameWith([]))).toBe(false)
    expect(deckIsInPlay(null, gameWith([view(1)]))).toBe(false)
    const split = { ...deck, cards: [entry(1, { cardName: 'Fire // Ice' })] }
    expect(deckIsInPlay(split, gameWith([{ ...view(1), name: 'Fire' }]))).toBe(true)
  })

  it('CRD-13: starts with the opening hand in view and stops when the game is left', async () => {
    const { unmount } = renderHook(() => useDeckPreload())
    setState({ gameId: 'g1', myDeck: deckOf(60), game: gameWith([]) })
    await vi.advanceTimersByTimeAsync(3000)
    expect(asked).toEqual([])
    setState({ game: gameWith([view(1), view(2)]) })
    await vi.advanceTimersByTimeAsync(1800)
    expect(asked).toEqual([COLLECTION])
    const before = images.length
    expect(before).toBeGreaterThan(0)
    unmount()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(images.length).toBe(before)
  })
})

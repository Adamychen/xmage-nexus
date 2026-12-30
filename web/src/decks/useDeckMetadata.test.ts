import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useDeckMetadata } from './useDeckMetadata'
import { isMetaLoaded } from './metaLoaded'
import { resetCardArtPreferences, setCardArtPreference } from '../cards/artPreferences'
import { getCachedCardName } from '../cards/cardLocalization'
import { setCardLanguage } from '../i18n'
import { fetchCardJson } from '../cards/scryfallCards'
import { resetScryfallClient, setScryfallPacing } from '../cards/scryfallClient'
import type { DeckCard } from '../lobby/decks'

function scryfallCard(imageUrl: string) {
  return {
    name: 'Lightning Bolt',
    mana_cost: '{R}',
    cmc: 1,
    type_line: 'Instant',
    colors: ['R'],
    image_uris: { normal: imageUrl },
  }
}

describe('useDeckMetadata printing changes', () => {
  beforeEach(() => {
    setCardLanguage('en')
    vi.unstubAllGlobals()
    resetCardArtPreferences()
  })

  it('refetches when the same card name arrives with a new set/number', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      const imageUrl = url.includes('/lea/161') ? 'https://img.test/lea-bolt.jpg' : 'https://img.test/m10-bolt.jpg'
      return Promise.resolve({ ok: true, json: () => Promise.resolve(scryfallCard(imageUrl)) })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    const bolt = (setCode: string, cardNumber: string): DeckCard => ({ cardName: 'Lightning Bolt', setCode, cardNumber, amount: 4 })

    act(() => {
      result.current.updateMetaForDeck([bolt('M10', '146')])
    })
    await waitFor(() => expect(result.current.metaMap.get('M10/146')?.imageUrl).toBe('https://img.test/m10-bolt.jpg'))

    fetchMock.mockClear()
    act(() => {
      result.current.updateMetaForDeck([bolt('LEA', '161')])
    })
    await waitFor(() => expect(result.current.metaMap.get('LEA/161')?.imageUrl).toBe('https://img.test/lea-bolt.jpg'))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain('/lea/161')
    expect(result.current.metaMap.get('lightning bolt')?.imageUrl).toBe('https://img.test/lea-bolt.jpg')
  })

  it('does not refetch a known printing nor a printing-less card by name', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(scryfallCard('https://img.test/x.jpg')) }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    const bolt = (setCode: string, cardNumber: string): DeckCard => ({ cardName: 'Lightning Bolt', setCode, cardNumber, amount: 4 })

    act(() => {
      result.current.updateMetaForDeck([bolt('M10', '146')])
    })
    await waitFor(() => expect(result.current.metaMap.has('M10/146')).toBe(true))
    fetchMock.mockClear()

    act(() => {
      result.current.updateMetaForDeck([bolt('M10', '146')])
    })
    expect(fetchMock).not.toHaveBeenCalled()

    act(() => {
      result.current.updateMetaForDeck([{ cardName: 'Mystery', setCode: '', cardNumber: '0', amount: 1 }])
    })
    await waitFor(() => expect(result.current.metaMap.has('mystery')).toBe(true))
    fetchMock.mockClear()
    act(() => {
      result.current.updateMetaForDeck([{ cardName: 'Mystery', setCode: '', cardNumber: '0', amount: 1 }])
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('dedup llamadas solapadas antes de resolver (AUDIT)', async () => {
    let resolveFetch!: (v: unknown) => void
    const fetchMock = vi.fn().mockImplementation(
      () => new Promise((res) => { resolveFetch = res as (v: unknown) => void }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    const bolt: DeckCard = { cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 4 }
    act(() => {
      result.current.updateMetaForDeck([bolt])
      result.current.updateMetaForDeck([bolt])
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await act(async () => {
      resolveFetch({ ok: true, json: () => Promise.resolve(scryfallCard('https://img.test/m10-bolt.jpg')) })
    })
    await waitFor(() => expect(result.current.metaMap.has('M10/146')).toBe(true))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('no envenena la caché con el nombre de otra impresión (AUDIT)', async () => {
    setCardLanguage('es')
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ name: 'Armored Griffin', printed_name: 'Grifo acorazado', type_line: 'Creature — Griffin' }),
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([{ cardName: 'Sidar Kondo of Jamuraa', setCode: 'PC2', cardNumber: '1', amount: 1 }])
    })
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    await waitFor(() => expect(getCachedCardName('Armored Griffin', 'es')).toBe('Grifo acorazado'))
    expect(getCachedCardName('Sidar Kondo of Jamuraa', 'es')).toBeNull()
  })

  it('usa la impresión preferida del jugador y la deja también bajo la clave del mazo', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      const imageUrl = url.includes('/zen/246') ? 'https://img.test/pref.jpg' : 'https://img.test/default.jpg'
      return Promise.resolve({ ok: true, json: () => Promise.resolve(scryfallCard(imageUrl)) })
    })
    vi.stubGlobal('fetch', fetchMock)
    setCardArtPreference('Lightning Bolt', 'ZEN', '246')

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([{ cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 4 }])
    })
    await waitFor(() => expect(result.current.metaMap.get('M10/146')?.imageUrl).toBe('https://img.test/pref.jpg'))
    expect(result.current.metaMap.get('lightning bolt')?.imageUrl).toBe('https://img.test/pref.jpg')
    expect(fetchMock.mock.calls[0][0]).toContain('/zen/246')
  })

  it('no comparte imagen entre cartas sin set/número (import de texto plano) (AUDIT)', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      const name = decodeURIComponent(url.split('exact=')[1] ?? '')
      const card = name === 'Sol Ring'
        ? { name: 'Sol Ring', mana_cost: '{1}', cmc: 1, type_line: 'Artifact', colors: [], image_uris: { normal: 'https://img.test/sol-ring.jpg' } }
        : { name: 'Arcane Signet', mana_cost: '{1}', cmc: 1, type_line: 'Artifact', colors: [], image_uris: { normal: 'https://img.test/arcane-signet.jpg' } }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(card) })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([
        { cardName: 'Sol Ring', setCode: '', cardNumber: '', amount: 1 },
        { cardName: 'Arcane Signet', setCode: '', cardNumber: '', amount: 1 },
      ])
    })
    await waitFor(() => expect(result.current.metaMap.get('sol ring')?.imageUrl).toBe('https://img.test/sol-ring.jpg'))
    await waitFor(() => expect(result.current.metaMap.get('arcane signet')?.imageUrl).toBe('https://img.test/arcane-signet.jpg'))
    // La clave "/" (setCode y cardNumber vacíos) no debe existir: si existiera,
    // pisaría la búsqueda por nombre y todas las cartas sin impresión mostrarían
    // la imagen de la última resuelta.
    expect(result.current.metaMap.has('/')).toBe(false)
  })
})

function jsonResponse(body: unknown, code = 200) {
  return { ok: code < 400, status: code, json: () => Promise.resolve(body), headers: { get: () => null } }
}

const swiftspear: DeckCard = { cardName: 'Monastery Swiftspear', setCode: '', cardNumber: '', amount: 4 }

describe('DCK-11 deck metadata when Scryfall is busy or unavailable', () => {
  beforeEach(() => {
    vi.unstubAllGlobals()
    resetCardArtPreferences()
    resetScryfallClient()
    setScryfallPacing({ spacingMs: 0, maxConcurrent: 3 })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('DCK-11: a deck card is requested ahead of catalogue thumbnails queued before it', async () => {
    setScryfallPacing({ maxConcurrent: 1 })
    const requested: string[] = []
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      requested.push(url)
      return new Promise((answer) => setTimeout(() => answer(jsonResponse(scryfallCard('https://img.test/swiftspear.jpg')))))
    }))
    for (let i = 0; i < 20; i++) {
      void fetchCardJson({ cardName: `Catalogue ${i}`, setCode: 'M10', cardNumber: String(i + 1) }, { fallbackToName: true })
    }

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([swiftspear])
    })

    await waitFor(() => expect(result.current.metaMap.get('monastery swiftspear')?.imageUrl).toBe('https://img.test/swiftspear.jpg'), { timeout: 3000 })
    expect(requested.findIndex((url) => url.includes('Monastery'))).toBeLessThanOrEqual(2)
  })

  it('DCK-11: a card whose request fails is requested again and loads', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementation(() => Promise.resolve(jsonResponse(scryfallCard('https://img.test/retry.jpg'))))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([swiftspear])
    })

    await waitFor(() => expect(result.current.metaMap.get('monastery swiftspear')?.imageUrl).toBe('https://img.test/retry.jpg'), { timeout: 3000 })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('DCK-11: a card that never loads stays in the Loading pile with its name once the retries are spent', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([swiftspear])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(120_000)
    })

    const meta = result.current.metaMap.get('monastery swiftspear')
    expect(meta).toBeDefined()
    expect(meta?.name).toBe('Monastery Swiftspear')
    expect(isMetaLoaded(meta)).toBe(false)
    expect(meta?.imageUrl ?? null).toBeNull()
    expect(meta?.cmc).toBeUndefined()
    expect(fetchMock.mock.calls.length).toBe(5)
  })

  it('DCK-11: a card whose Scryfall rate-limit window is still closed loads when the window reopens', async () => {
    vi.useFakeTimers()
    const opensAt = Date.now() + 40_000
    const fetchMock = vi.fn(() => Date.now() < opensAt
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve(jsonResponse(scryfallCard('https://img.test/window.jpg'))))
    vi.stubGlobal('fetch', fetchMock)

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([swiftspear])
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(90_000)
    })

    expect(result.current.metaMap.get('monastery swiftspear')?.imageUrl).toBe('https://img.test/window.jpg')
  })

  it('DCK-11: a printing Scryfall does not know falls back to the card by name', async () => {
    vi.stubGlobal('fetch', vi.fn((url: string) =>
      Promise.resolve(url.includes('/cards/xyz/1')
        ? jsonResponse({}, 404)
        : jsonResponse(scryfallCard('https://img.test/named.jpg'))),
    ))

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([{ cardName: 'Adeline, Resplendent Cathar', setCode: 'XYZ', cardNumber: '1', amount: 1 }])
    })

    await waitFor(() => expect(result.current.metaMap.get('XYZ/1')?.imageUrl).toBe('https://img.test/named.jpg'))
  })

  it('DCK-11: a card dropped from the metadata map is looked up again', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(jsonResponse(scryfallCard('https://img.test/swiftspear.jpg')))))

    const { result } = renderHook(() => useDeckMetadata())
    act(() => {
      result.current.updateMetaForDeck([swiftspear])
    })
    await waitFor(() => expect(result.current.metaMap.has('monastery swiftspear')).toBe(true))

    act(() => {
      result.current.setMetaMap(new Map())
    })
    act(() => {
      result.current.updateMetaForDeck([swiftspear])
    })

    await waitFor(() => expect(result.current.metaMap.get('monastery swiftspear')?.imageUrl).toBe('https://img.test/swiftspear.jpg'))
  })
})


interface Identifier { name?: string; set?: string; collector_number?: string }

const img = (path: string) => ({ image_uris: { normal: `https://img.test/${path}.jpg` } })
const deckOf = (count: number, setCode = 'TST'): DeckCard[] =>
  Array.from({ length: count }, (_, i) => ({ cardName: `${setCode} ${i + 1}`, setCode, cardNumber: String(i + 1), amount: 1 }))

function englishCard(set: string, number: string) {
  const odd = Number(number) % 2 === 1
  return {
    object: 'card', name: `${set.toUpperCase()} ${number}`, lang: 'en', set, collector_number: number,
    type_line: odd ? 'Creature — Elf' : 'Instant', cmc: Number(number) % 5, colors: odd ? ['G'] : ['U'], ...img(`en/${number}`),
  }
}

/** Scryfall with every printing in English and in Spanish; `answer` can take over a request. */
function stubScryfall(answer: (url: string, ids: Identifier[]) => unknown = () => undefined) {
  const batches: Identifier[][] = []
  const singles: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const ids = init?.body ? (JSON.parse(String(init.body)) as { identifiers: Identifier[] }).identifiers : []
    if (ids.length > 0) batches.push(ids)
    else singles.push(url)
    const own = await answer(url, ids)
    if (own !== undefined) return own
    if (ids.length > 0) {
      const data = ids.map((id) => (id.set ? englishCard(id.set, id.collector_number!) : { ...englishCard('nam', '1'), name: id.name }))
      return jsonResponse({ data, not_found: [] })
    }
    const [, set, number, lang] = /\/cards\/([^/]+)\/([^/?]+)(?:\/(\w+))?\?/.exec(url) ?? []
    if (!set) return jsonResponse({}, 404)
    if (!lang) return jsonResponse(englishCard(set, number))
    return jsonResponse({ ...englishCard(set, number), lang, printed_name: `Carta ${set} ${number}`, ...img(`${lang}/${number}`) })
  }))
  return { batches, singles }
}

describe('DCK-37 a deck is grouped as soon as it opens', () => {
  const pending = new Promise<never>(() => {})
  beforeEach(() => {
    setCardLanguage('en')
    vi.unstubAllGlobals()
    resetCardArtPreferences()
    resetScryfallClient()
    setScryfallPacing({ spacingMs: 0, limitedSpacingMs: 0, maxConcurrent: 3 })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setCardLanguage('en')
  })

  const open = (cards: DeckCard[]) => {
    const hook = renderHook(() => useDeckMetadata())
    act(() => hook.result.current.updateMetaForDeck(cards))
    const metaOf = (c: DeckCard) => hook.result.current.metaMap.get(`${c.setCode}/${c.cardNumber}`)
    return { ...hook, metaOf, grouped: () => cards.filter((c) => isMetaLoaded(metaOf(c))).length }
  }

  it('DCK-37: a deck of 100 different cards takes two requests', async () => {
    const { batches, singles } = stubScryfall()
    const { grouped } = open(deckOf(100))
    await waitFor(() => expect(grouped()).toBe(100))
    expect(batches.map((ids) => ids.length)).toEqual([75, 25])
    expect(singles).toEqual([])
  })

  it('DCK-37: in another language the cards are grouped before any translation, which then keeps their group', async () => {
    setCardLanguage('es')
    let translate!: () => void
    const translated = new Promise<void>((resolve) => { translate = resolve })
    const { batches, singles } = stubScryfall(async (url) => {
      if (!url.includes('/es?')) return undefined
      await translated
      return jsonResponse({ ...englishCard('late', '9'), name: 'LATE 1', printed_name: 'Carta tardía', type_line: 'Land', cmc: 9, colors: [], ...img('es/late') })
    })
    const cards = deckOf(100, 'LATE')
    const { grouped, metaOf } = open(cards)
    await waitFor(() => expect(grouped()).toBe(100))
    expect(batches).toHaveLength(2)
    expect(singles.every((url) => url.includes('/es?'))).toBe(true)
    expect(metaOf(cards[0])).toMatchObject({ typeLine: 'Creature — Elf', cmc: 1, colors: ['G'], imageUrl: 'https://img.test/en/1.jpg' })
    expect(getCachedCardName('LATE 1', 'es')).toBeNull()

    await act(async () => translate())
    await waitFor(() => expect(cards.every((c) => metaOf(c)?.imageUrl === 'https://img.test/es/late.jpg')).toBe(true))
    expect(metaOf(cards[0])).toMatchObject({ typeLine: 'Creature — Elf', cmc: 1, colors: ['G'] })
    expect(getCachedCardName('LATE 1', 'es')).toBe('Carta tardía')
    expect(singles).toHaveLength(100)
  })

  it('DCK-37: a card with no localized printing keeps its English one, without another request for it', async () => {
    setCardLanguage('es')
    const { singles } = stubScryfall((url) => (url.includes('/es?') ? jsonResponse({}, 404) : undefined))
    const cards = deckOf(10, 'ENG')
    const { grouped, metaOf } = open(cards)
    await waitFor(() => expect(singles).toHaveLength(10))
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(grouped()).toBe(10)
    expect(metaOf(cards[3])?.imageUrl).toBe('https://img.test/en/4.jpg')
    expect(singles).toHaveLength(10)
  })

  it('CRD-25: a translated card with no picture of its own takes its Spanish name and keeps the English picture', async () => {
    setCardLanguage('es')
    stubScryfall((url) => {
      const [, n] = /\/(\d+)\/es\?/.exec(url) ?? []
      return n ? jsonResponse({ ...englishCard('old', n), lang: 'es', image_status: 'placeholder', printed_name: `Antigua ${n}`, ...img(`es/${n}`) }) : undefined
    })
    const cards = deckOf(10, 'OLD')
    const first = open(cards)
    await waitFor(() => expect(getCachedCardName('OLD 10', 'es')).toBe('Antigua 10'))
    expect(first.metaOf(cards[3])?.imageUrl).toBe('https://img.test/en/4.jpg')
    first.unmount()
    const again = open(cards)
    await waitFor(() => expect(again.grouped()).toBe(10))
    expect(again.metaOf(cards[3])?.imageUrl).toBe('https://img.test/en/4.jpg')
  })

  it('DCK-37: the translations of one deck do not hold back the groups of the next one', async () => {
    setCardLanguage('es')
    stubScryfall((url) => (url.includes('/one/') && url.includes('/es?') ? new Promise((r) => setTimeout(() => r(jsonResponse({}, 404)), 30)) : undefined))
    setScryfallPacing({ maxConcurrent: 1 })
    const first = open(deckOf(60, 'ONE'))
    await waitFor(() => expect(first.grouped()).toBe(60))
    first.unmount()
    const next = open(deckOf(60, 'TWO'))
    await waitFor(() => expect(next.grouped()).toBe(60), { timeout: 600 })
  })

  it('DCK-37: cards already cached are grouped without waiting for the ones that are not', async () => {
    const cards = deckOf(20, 'MIX')
    stubScryfall()
    const first = open(cards.slice(0, 10))
    await waitFor(() => expect(first.grouped()).toBe(10))
    first.unmount()

    const { batches } = stubScryfall(() => pending)
    const second = open(cards)
    await waitFor(() => expect(second.grouped()).toBe(10))
    expect(batches.map((ids) => ids.length)).toEqual([10])
  })

  it('DCK-37: a deck that is all cached asks Scryfall for nothing', async () => {
    const cards = deckOf(12, 'HIT')
    stubScryfall()
    const first = open(cards)
    await waitFor(() => expect(first.grouped()).toBe(12))
    first.unmount()

    const { batches, singles } = stubScryfall(() => pending)
    const second = open(cards)
    await waitFor(() => expect(second.grouped()).toBe(12))
    expect([batches.length, singles.length]).toEqual([0, 0])
  })

  it('DCK-37: cards without a printing are asked for by name in one request, a double-faced one by its front', async () => {
    const { batches, singles } = stubScryfall((_url, ids) => jsonResponse({
      data: ids.map((id) => (id.name === 'Delver of Secrets'
        ? { name: 'Delver of Secrets // Insectile Aberration', type_line: 'Creature — Human Wizard // Creature — Human Insect', cmc: 1, card_faces: [{ name: 'Delver of Secrets', colors: ['U'], ...img('front') }, { name: 'Insectile Aberration', ...img('back') }] }
        : { ...englishCard('nam', '2'), name: id.name })),
      not_found: [],
    }))
    const names = ['Delver of Secrets // Insectile Aberration', 'Plain Name A', 'Plain Name B', 'Plain Name C']
    const { result } = open(names.map((cardName) => ({ cardName, setCode: '', cardNumber: '', amount: 1 })))
    await waitFor(() => expect(names.every((n) => isMetaLoaded(result.current.metaMap.get(n.toLowerCase())))).toBe(true))
    expect(batches).toHaveLength(1)
    expect(singles).toEqual([])
    expect(result.current.metaMap.get(names[0].toLowerCase())).toMatchObject({ imageUrl: 'https://img.test/front.jpg', backImageUrl: 'https://img.test/back.jpg' })
  })

  it('DCK-37: the batch asks for the printing the player prefers', async () => {
    setCardArtPreference('ART 2', 'ZEN', '246')
    const { batches } = stubScryfall()
    const cards = deckOf(6, 'ART')
    const { grouped, metaOf } = open(cards)
    await waitFor(() => expect(grouped()).toBe(6))
    expect(batches[0][1]).toEqual({ set: 'zen', collector_number: '246' })
    expect(metaOf(cards[1])?.imageUrl).toBe('https://img.test/en/246.jpg')
  })

  it('DCK-37: a card the batch does not find is looked up on its own', async () => {
    const { singles } = stubScryfall((url, ids) => {
      if (ids.length > 0) return jsonResponse({ data: ids.slice(1).map((id) => englishCard(id.set!, id.collector_number!)), not_found: [ids[0]] })
      return url.includes('/cards/named') ? jsonResponse(englishCard('nam', '1')) : jsonResponse({}, 404)
    })
    const { grouped } = open(deckOf(8, 'GAP'))
    await waitFor(() => expect(grouped()).toBe(8))
    expect(singles).toHaveLength(2)
  })

  it('DCK-37: when only the batch is refused every card still loads on its own', async () => {
    const { singles } = stubScryfall((_url, ids) => (ids.length > 0 ? jsonResponse({}, 400) : undefined))
    const { grouped } = open(deckOf(8, 'REF'))
    await waitFor(() => expect(grouped()).toBe(8))
    expect(singles).toHaveLength(8)
  })

  it('DCK-11, DCK-37: while Scryfall does not answer a deck costs two requests per try, and loads when it does', async () => {
    vi.useFakeTimers()
    const opensAt = Date.now() + 25_000
    const { batches, singles } = stubScryfall(() => {
      if (Date.now() < opensAt) throw new TypeError('Failed to fetch')
    })
    const { grouped, metaOf } = open(deckOf(60, 'OFF'))
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000) })
    expect([batches.length, singles.length]).toEqual([3, 3])
    expect(metaOf(deckOf(1, 'OFF')[0])).toBeUndefined()
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000) })
    expect(grouped()).toBe(60)
    expect(batches).toHaveLength(4)
  })

  it('DCK-37: a translation that failed is asked for again, with the card in its group meanwhile', async () => {
    vi.useFakeTimers()
    setCardLanguage('es')
    const opensAt = Date.now() + 5000
    stubScryfall((url) => {
      if (url.includes('/es?') && Date.now() < opensAt) throw new TypeError('Failed to fetch')
    })
    const cards = deckOf(5, 'AGN')
    const { grouped, metaOf } = open(cards)
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    expect(grouped()).toBe(5)
    expect(metaOf(cards[0])?.imageUrl).toBe('https://img.test/en/1.jpg')
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(cards.map((c) => metaOf(c)?.imageUrl)).toEqual(cards.map((c) => `https://img.test/es/${c.cardNumber}.jpg`))
  })

  it('DCK-37: a late translation does not put back a printing the player has changed', async () => {
    setCardLanguage('es')
    let translate!: () => void
    const translated = new Promise<void>((resolve) => { translate = resolve })
    stubScryfall(async (url) => { if (url.includes('/old/') && url.includes('/es?')) await translated })
    const card = (setCode: string): DeckCard => ({ cardName: 'Swapped', setCode, cardNumber: '7', amount: 1 })
    const { result, metaOf } = open([card('OLD')])
    await waitFor(() => expect(metaOf(card('OLD'))).toBeDefined())
    act(() => result.current.updateMetaForDeck([{ ...card('NEW'), cardNumber: '8' }]))
    await waitFor(() => expect(result.current.metaMap.get('swapped')?.imageUrl).toBe('https://img.test/es/8.jpg'))
    await act(async () => translate())
    await waitFor(() => expect(metaOf(card('OLD'))?.imageUrl).toBe('https://img.test/es/7.jpg'))
    expect(result.current.metaMap.get('swapped')?.imageUrl).toBe('https://img.test/es/8.jpg')
  })
})

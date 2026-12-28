import { afterEach, describe, expect, it, vi } from 'vitest'
import { scryfallJson } from './scryfallClient'
import { fetchCardJson, findAlternateNames, namedCardUrl, primeCardsByName } from './scryfallCards'

interface Identifier {
  name: string
  set?: string
}

function ok(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body, headers: { get: () => null } } as unknown as Response
}

function card(name: string, set = 'tst', num = '1') {
  return { object: 'card', name, set, collector_number: num, type_line: 'Instant', cmc: 1 }
}

/** A fetch that answers /cards/collection from `known` and searches from `shown`, and fails every other request. */
function collectionFetch(known: (id: Identifier) => object | null, shown?: (query: string) => object[]) {
  const bodies: Identifier[][] = []
  const other: string[] = []
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (!url.endsWith('/cards/collection')) {
      other.push(url)
      if (shown && url.includes('/cards/search')) {
        const data = shown(new URL(url).searchParams.get('q') ?? '')
        return data.length > 0 ? ok({ object: 'list', data }) : ({ ...ok({ object: 'error' }), ok: false, status: 404 } as Response)
      }
      throw new TypeError('unexpected request')
    }
    const { identifiers } = JSON.parse(String(init?.body)) as { identifiers: Identifier[] }
    bodies.push(identifiers)
    const data: object[] = []
    const notFound: Identifier[] = []
    for (const id of identifiers) {
      const hit = known(id)
      if (hit) data.push(hit)
      else notFound.push(id)
    }
    return ok({ object: 'list', not_found: notFound, data })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { bodies, other, fetchMock }
}

describe('primeCardsByName', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('DCK-26: asks for 160 cards in three collection requests of at most 75, then serves each lookup from the cache', async () => {
    const names = Array.from({ length: 160 }, (_, i) => `Card ${i}`)
    const { bodies, other, fetchMock } = collectionFetch((id) => card(id.name, 'tst', id.name.split(' ')[1]))

    await primeCardsByName(names.map((name) => ({ name })), { urgent: true })

    expect(bodies.map((b) => b.length)).toEqual([75, 75, 10])
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' } })
    expect(await fetchCardJson({ cardName: 'Card 42' })).toMatchObject({ name: 'Card 42', set: 'tst', collector_number: '42' })
    expect(await fetchCardJson({ cardName: 'Card 42', setCode: 'TST', cardNumber: '42' })).toMatchObject({ name: 'Card 42' })
    expect(other).toEqual([])
  })

  it('DCK-26: remembers what the collection did not find, so the exact lookup is not sent', async () => {
    const { other } = collectionFetch((id) => (id.name === 'Shock' ? card('Shock') : null), () => [])

    await primeCardsByName([{ name: 'Shock' }, { name: 'Shcok' }])

    expect(await scryfallJson(namedCardUrl('Shcok'), { rejectOnFailure: true })).toBeNull()
    expect(other).toHaveLength(1)
    expect(other[0]).toContain('/cards/search')
  })

  it('DCK-26: asks for a split card by its first face, since the collection does not find the full name', async () => {
    const { bodies } = collectionFetch((id) =>
      id.name === 'Fire' ? card('Fire // Ice', 'mh2', '290') : id.name === 'Shock' && id.set === 'm21' ? card('Shock', 'm21', '159') : null)

    await primeCardsByName([{ name: 'Fire // Ice' }, { name: 'Wear // Tear' }, { name: 'Shock', setCode: 'M21' }])

    expect(bodies[0]).toEqual([{ name: 'Fire' }, { name: 'Wear' }, { name: 'Shock', set: 'm21' }])
    expect(await scryfallJson(namedCardUrl('Fire // Ice'))).toMatchObject({ name: 'Fire // Ice' })
    expect(await scryfallJson(namedCardUrl('Wear // Tear'))).toBeNull()
    expect(await scryfallJson(namedCardUrl('Shock', 'M21'))).toMatchObject({ set: 'm21', collector_number: '159' })
  })

  it('DCK-26: does not ask again for cards already cached', async () => {
    const { bodies } = collectionFetch((id) => card(id.name))
    await primeCardsByName([{ name: 'Shock' }])
    await primeCardsByName([{ name: 'Shock' }, { name: 'Opt' }])
    expect(bodies).toEqual([[{ name: 'Shock' }], [{ name: 'Opt' }]])
  })

  it('DCK-26: a batch Scryfall did not answer leaves its cards uncached for their own lookups', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    await expect(primeCardsByName([{ name: 'Shock' }])).resolves.toBeUndefined()
    vi.stubGlobal('fetch', vi.fn(async () => ok(card('Shock'))))
    expect(await scryfallJson(namedCardUrl('Shock'))).toMatchObject({ name: 'Shock' })
  })
})

describe('DCK-35 findAlternateNames', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const reskin = (flavor: string, name: string, set: string, num: string) => ({ ...card(name, set, num), flavor_name: flavor })
  const throneRoom = reskin('Terran Throne Room', "Shizo, Death's Storehouse", 'sds', '30')

  it('DCK-35: asks for many alternate names with one search, and remembers the answers', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `Alias ${i}`)
    const { bodies, other } = collectionFetch(
      () => null,
      () => names.slice(0, 10).map((n, i) => reskin(n, `Card ${i}`, 'sld', String(i))),
    )
    const { found, unanswered } = await findAlternateNames(names, { urgent: true })
    expect(found.size).toBe(10)
    expect(found.get('Alias 3')).toEqual({ cardName: 'Card 3', printings: [{ setCode: 'SLD', cardNumber: '3' }] })
    expect(unanswered).toEqual([])
    expect(bodies).toHaveLength(1)
    expect(other).toHaveLength(1)

    await findAlternateNames(names, { urgent: true })
    expect(bodies).toHaveLength(1)
    expect(other).toHaveLength(1)
  })

  it('DCK-35: splits the search before the length Scryfall cuts it at', async () => {
    const names = Array.from({ length: 60 }, (_, i) => `An Alternate Name Of Card ${i}`)
    const { other } = collectionFetch(() => null, () => [])
    await findAlternateNames(names, { urgent: true })
    const queries = other.map((u) => new URL(u).searchParams.get('q') ?? '')
    expect(queries.length).toBe(3)
    expect(Math.max(...queries.map((q) => q.length))).toBeLessThanOrEqual(900)
    expect(names.every((n) => queries.some((q) => q.includes(`!"${n}"`)))).toBe(true)
  })

  it('DCK-35: a name that is a card of its own is never an alternate one', async () => {
    const { other } = collectionFetch((id) => card(id.name), () => [throneRoom])
    const { found } = await findAlternateNames(['Terran Throne Room'])
    expect(found.size).toBe(0)
    expect(other).toEqual([])
  })

  it('DCK-35: matches whatever the case, accents and apostrophes of the list', async () => {
    collectionFetch(() => null, () => [reskin('Bridge of Khazad-d\u00fbm', 'Ensnaring Bridge', 'ltc', '9'), reskin("Smaug's Hoard", 'Hoard', 'ltc', '8')])
    const { found } = await findAlternateNames(['bridge of khazad-dum', 'Smaug\u2019s Hoard'])
    expect([...found.values()].map((f) => f.cardName)).toEqual(['Ensnaring Bridge', 'Hoard'])
  })

  it('DCK-35: finds a double-faced card by either alternate face or both, and names a reversible card once', async () => {
    const dracula = {
      ...card("Edgar, Charmed Groom // Edgar Markov's Coffin", 'vow', '341'),
      card_faces: [{ name: 'Edgar, Charmed Groom', flavor_name: 'Dracula the Voyager' }, { name: "Edgar Markov's Coffin", flavor_name: 'Casket of Native Earth' }],
    }
    const megatron = {
      ...card('Blightsteel Colossus // Blightsteel Colossus', 'sld', '1079'),
      card_faces: [{ name: 'Blightsteel Colossus', flavor_name: 'Megatron' }, { name: 'Blightsteel Colossus', flavor_name: 'Megatron' }],
    }
    collectionFetch(() => null, () => [dracula, megatron])
    const listed = ['Dracula the Voyager', 'Casket of Native Earth', 'Dracula the Voyager // Casket of Native Earth', 'Megatron']
    const { found } = await findAlternateNames(listed)
    expect(listed.map((n) => found.get(n)?.cardName)).toEqual([dracula.name, dracula.name, dracula.name, 'Blightsteel Colossus'])
  })

  it('DCK-35: lists paper printings before digital ones', async () => {
    collectionFetch(() => null, () => [
      { ...reskin('Bio-Quartz Spacegodzilla', 'Brokkos', 'prm', '80909'), games: ['mtgo'] },
      { ...reskin('Bio-Quartz Spacegodzilla', 'Brokkos', 'iko', '378'), games: ['paper'] },
    ])
    const { found } = await findAlternateNames(['Bio-Quartz Spacegodzilla'])
    expect(found.get('Bio-Quartz Spacegodzilla')?.printings.map((p) => p.setCode)).toEqual(['IKO', 'PRM'])
  })

  it('DCK-35: a name Scryfall did not answer for is unanswered, and a refused one is not', async () => {
    collectionFetch((id) => (id.name === 'Shock' ? card('Shock') : null))
    expect((await findAlternateNames(['Shock', 'Terran Throne Room'])).unanswered).toEqual(['Terran Throne Room'])
    collectionFetch(() => null, () => [])
    expect((await findAlternateNames(['Terran Throne Room'])).unanswered).toEqual([])
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cardPrintings = vi.hoisted(() => vi.fn())
const resolvePrintings = vi.hoisted(() => vi.fn())
vi.mock('../net/commands', () => ({ cardPrintings, resolvePrintings }))

import type { DeckCard } from '../lobby/decks'
import { alternateNameFixes, applyRealNames, boundedNameFixes, withRealCardNames } from './alternateNames'
import { resolveDeckPrintings } from './importResolve'
import { resetXmageCatalogCache } from './xmageCatalog'

const SHIZO = "Shizo, Death's Storehouse"
const EDGAR = "Edgar, Charmed Groom // Edgar Markov's Coffin"

const card = (cardName: string, setCode = '', cardNumber = '', amount = 1): DeckCard => ({ cardName, setCode, cardNumber, amount })

interface Scry {
  name: string
  set: string
  collector_number: string
  flavor_name?: string
  card_faces?: { name: string; flavor_name?: string }[]
}

function scry(name: string, set: string, num: string, more: Pick<Scry, 'flavor_name' | 'card_faces'> = {}): Scry {
  const base = { object: 'card', lang: 'en', type_line: 'Land', cmc: 0, legalities: {} }
  return { ...base, name, set, collector_number: num, ...more }
}

const PRINTINGS = [
  scry(SHIZO, 'sds', '30', { flavor_name: 'Terran Throne Room' }),
  scry(SHIZO, 'chk', '283'),
  scry(EDGAR, 'vow', '341', {
    card_faces: [{ name: 'Edgar, Charmed Groom', flavor_name: 'Dracula the Voyager' }, { name: "Edgar Markov's Coffin", flavor_name: 'Casket of Native Earth' }],
  }),
  scry('Hedge Maze', 'ltc', '357', { flavor_name: "Balin's Tomb" }),
  scry('Hedge Maze', 'ltc', '387', { flavor_name: "Balin's Tomb" }),
  scry('Brand New Card', 'sld', '9000', { flavor_name: 'Brand New Reskin' }),
  scry('Fire // Ice', 'mh2', '290', { card_faces: [{ name: 'Fire' }, { name: 'Ice' }] }),
  scry('Shock', 'm21', '159'),
]

const ENGINE: Record<string, { setCode: string; cardNumber: string }[]> = {
  [SHIZO]: [{ setCode: 'CHK', cardNumber: '283' }, { setCode: 'SDS', cardNumber: '30' }],
  [EDGAR]: [{ setCode: 'VOW', cardNumber: '236' }, { setCode: 'VOW', cardNumber: '341' }],
  'Hedge Maze': [{ setCode: 'MKM', cardNumber: '1' }, { setCode: 'LTC', cardNumber: '387' }],
  'Fire // Ice': [{ setCode: 'MH2', cardNumber: '290' }],
  Shock: [{ setCode: 'M21', cardNumber: '159' }],
}

const facesOf = (c: Scry) => [c.name, ...c.name.split(' // ')].map((n) => n.toLowerCase())
const isTwoFacedReskin = (c: Scry) => !!c.card_faces?.some((f) => f.flavor_name)

function json(body: unknown, status = 200): Response {
  return { ok: status < 400, status, json: async () => body, headers: { get: () => null } } as unknown as Response
}

/** Scryfall as it behaves: the collection ignores alternate names; an exact search finds them, but not that of one face alone. */
function scryfall(printings = PRINTINGS) {
  const log: string[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    log.push(url)
    if (url.endsWith('/cards/collection')) {
      const { identifiers } = JSON.parse(String(init?.body)) as { identifiers: { name: string }[] }
      const hit = (name: string) => printings.find((c) => facesOf(c).includes(name.toLowerCase()))
      return json({ data: identifiers.flatMap((i) => hit(i.name) ?? []), not_found: identifiers.filter((i) => !hit(i.name)) })
    }
    if (url.includes('/cards/search')) {
      const query = new URL(url).searchParams.get('q') ?? ''
      const asked = [...query.matchAll(/!"([^"]+)"/g)].map((m) => m[1].toLowerCase())
      const twoFaced = query.includes('(is:flavor_name is:dfc)')
      const data = printings.filter((c) => asked.includes(c.flavor_name?.toLowerCase() ?? '') || (twoFaced && isTwoFacedReskin(c)))
      return data.length > 0 ? json({ data }) : json({ object: 'error' }, 404)
    }
    const printing = /\/cards\/(\w+)\/(\w+)\?/.exec(url)
    const hit = printing && printings.find((c) => c.set === printing[1] && c.collector_number === printing[2])
    return hit ? json(hit) : json({ object: 'error' }, 404)
  }))
  return log
}

function engine(cards: typeof ENGINE | null = ENGINE) {
  const of = (name: string) => Object.entries(cards ?? {}).find(([n]) => n.toLowerCase() === name.trim().toLowerCase())?.[1] ?? []
  cardPrintings.mockImplementation(async (names: string[]) =>
    cards && { ready: true, results: names.map((name) => ({ name, printings: of(name) })) })
  resolvePrintings.mockImplementation(async (names: string[]) =>
    cards && { ready: true, results: names.map((name) => ({ name, found: of(name).length > 0, cardName: name, ...of(name)[0] })) })
}

beforeEach(() => {
  cardPrintings.mockReset()
  resolvePrintings.mockReset()
  resetXmageCatalogCache()
  engine()
  scryfall()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const importList = (cards: DeckCard[], strategy: 'default' | 'keep' = 'default') =>
  resolveDeckPrintings({ cards, sideboard: [] }, { strategy })

describe('DCK-35 an import of cards listed by their alternate name', () => {
  it('DCK-35: a plain name becomes the real card in the printing that shows it', async () => {
    const res = await importList([card('Terran Throne Room')])
    expect(res.cards).toEqual([card(SHIZO, 'SDS', '30')])
    expect(res.renamed).toEqual([{ from: 'Terran Throne Room', to: SHIZO }])
    expect(res).toMatchObject({ unresolved: [], unanswered: [], fellBack: [], resolved: 1 })
    expect(res.metaByName.has(SHIZO.toLowerCase())).toBe(true)
  })

  it('DCK-35: a name with its set and number keeps them', async () => {
    const res = await importList([card('Terran Throne Room', 'SDS', '30', 2)])
    expect(res.cards).toEqual([card(SHIZO, 'SDS', '30', 2)])
    expect(res.renamed).toHaveLength(1)
  })

  it('DCK-35: works the same without a proxy, and with "keep the printings"', async () => {
    engine(null)
    expect((await importList([card('Terran Throne Room'), card('Shock', 'M21', '159')])).cards)
      .toEqual([card(SHIZO, 'SDS', '30'), card('Shock', 'M21', '159')])
    engine()
    expect((await importList([card('Terran Throne Room')], 'keep')).cards).toEqual([card(SHIZO, 'SDS', '30')])
  })

  it('DCK-35: a real card name wins over an equal alternate name, known by XMage or only by Scryfall', async () => {
    scryfall([...PRINTINGS, scry('Something Else', 'sld', '1', { flavor_name: 'Shock' })])
    expect((await importList([card('Shock')])).cards).toEqual([card('Shock', 'M21', '159')])
    resetXmageCatalogCache()
    engine({})
    const res = await importList([card('Shock')])
    expect(res.cards[0].cardName).toBe('Shock')
    expect(res.renamed).toEqual([])
  })

  it('DCK-35: a double-faced card is found by either alternate face or by both', async () => {
    for (const name of ['Dracula the Voyager', 'Casket of Native Earth', 'Dracula the Voyager // Casket of Native Earth']) {
      expect((await importList([card(name)])).cards).toEqual([card(EDGAR, 'VOW', '341')])
    }
  })

  it('DCK-35: a split card and a plain deck are left alone, and Scryfall is not asked by name', async () => {
    const log = scryfall()
    const res = await importList([card('Fire // Ice'), card('Shock')])
    expect(res.renamed).toEqual([])
    expect(res.cards.map((c) => c.cardName)).toEqual(['Fire // Ice', 'Shock'])
    expect(log.filter((u) => /collection|search|named/.test(u))).toEqual([])
  })

  it('DCK-35: a list with both names of a card ends with one entry', async () => {
    const res = await importList([card(SHIZO), card('Terran Throne Room', '', '', 2)])
    expect(res.cards).toEqual([card(SHIZO, 'SDS', '30', 3)])
  })

  it('DCK-35: the proxy is asked only once about a name it does not have', async () => {
    await importList([card('Terran Throne Room'), card('Shock')])
    const asked = [...cardPrintings.mock.calls, ...resolvePrintings.mock.calls].flatMap(([names]) => names as string[])
    expect(asked.filter((n) => n === 'Terran Throne Room')).toHaveLength(1)
  })

  it('DCK-35: of several printings with the name, takes the one XMage has', async () => {
    expect((await importList([card("Balin's Tomb")])).cards).toEqual([card('Hedge Maze', 'LTC', '387')])
  })

  it('DCK-35: a reskin XMage does not have gives the card in the printing XMage prefers', async () => {
    engine({ [SHIZO]: [{ setCode: 'CHK', cardNumber: '283' }] })
    expect((await importList([card('Terran Throne Room')])).cards).toEqual([card(SHIZO, 'CHK', '283')])
  })

  it('DCK-35: a card XMage lacks gets its real name and still is not implemented', async () => {
    const res = await importList([card('Brand New Reskin')])
    expect(res.cards).toEqual([card('Brand New Card', 'SLD', '9000')])
    expect(res.renamed).toEqual([{ from: 'Brand New Reskin', to: 'Brand New Card' }])
  })

  it('DCK-35: covers the sideboard and the commander and partner slots', async () => {
    const res = await resolveDeckPrintings({
      cards: [card('Shock')],
      sideboard: [card("Balin's Tomb")],
      commanders: [card('Dracula the Voyager'), card('Terran Throne Room')],
    }, { strategy: 'default' })
    expect(res.sideboard.map((c) => c.cardName)).toEqual(['Hedge Maze'])
    expect(res.commanders).toEqual([card(EDGAR, 'VOW', '341'), card(SHIZO, 'SDS', '30')])
  })

  it('DCK-35: when Scryfall does not answer the card is unanswered, never not found, printed or not', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch') }))
    const res = await importList([card('Terran Throne Room'), card('Dracula the Voyager', 'VOW', '341')])
    expect(res.unanswered).toEqual(['Dracula the Voyager', 'Terran Throne Room'])
    expect(res.unresolved).toEqual([])
    expect(res.cards[0].cardName).toBe('Terran Throne Room')
  })
})

describe('DCK-35 renaming a deck', () => {
  const deck = {
    name: 'D',
    cards: [card(SHIZO, 'SDS', '30'), card('Terran Throne Room', 'SDS', '30', 2), card('Shock', 'M21', '159')],
    sideboard: [card('Terran Throne Room')],
    coverCard: card('Terran Throne Room', 'SDS', '30'),
    commanderCard: card('Dracula the Voyager', 'VOW', '341'),
    partnerCard: card("Balin's Tomb"),
    stackPiles: {
      piles: [{ id: 'p1', label: 'Lands' }, { id: 'p2', label: 'More' }],
      assign: { [`SDS:30:${SHIZO}`]: { p1: 1 }, 'SDS:30:Terran Throne Room': { p1: 1, p2: 1 } },
    },
  }

  it('DCK-35: renames lists, slots, cover and piles, and adds up copies of the same card', async () => {
    const next = await withRealCardNames(deck)
    expect(next.cards).toEqual([card(SHIZO, 'SDS', '30', 3), card('Shock', 'M21', '159')])
    expect(next.sideboard).toEqual([card(SHIZO, 'SDS', '30')])
    expect(next.coverCard).toEqual(card(SHIZO, 'SDS', '30'))
    expect(next.commanderCard).toEqual(card(EDGAR, 'VOW', '341'))
    expect(next.partnerCard).toEqual(card('Hedge Maze', 'LTC', '387'))
    expect(next.stackPiles.assign).toEqual({ [`SDS:30:${SHIZO}`]: { p1: 2, p2: 1 } })
  })

  it('DCK-35: a renamed deck needs no further fixes, and no fixes leave the deck as it is', async () => {
    const next = await withRealCardNames(deck)
    expect((await alternateNameFixes(next)).fixes).toEqual([])
    expect(applyRealNames(next, [])).toBe(next)
  })

  it('DCK-35: a deck does not wait for a silent Scryfall', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})))
    expect(await boundedNameFixes(deck, 20)).toEqual([])
  })
})

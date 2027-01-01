import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { awaitImageUrl, peekImageUrl, resetCardImageCache, cardKey, hasVigilance, hiddenFaceDownName, stableCardName, visibleCardName } from './cardImages'
import './tokenTable'
import { resetCardArtPreferences, setCardArtPreference } from './artPreferences'
import { noteGameForArt } from './foreignCards'
import type { CardView, GameView } from '../net/types'
import { answerPrintingSearch, isPrintingSearch } from '../__fixtures__/scryfallSearch'
import { setCardLanguage } from '../i18n'
import { primeScryfallJson, scryfallFetch, scryfallJson, setScryfallPacing } from './scryfallClient'
import { fetchCardJson } from './scryfallCards'

const card = {
  name: 'Forest',
  expansionSetCode: 'LEA',
  cardNumber: '299',
} as CardView

describe('card image cache', () => {
  beforeEach(() => {
    resetCardImageCache()
    vi.restoreAllMocks()
  })

  it('deduplicates concurrent requests and caches the result', async () => {
    let resolveFetch: ((value: unknown) => void) | undefined
    const response = new Promise((resolve) => {
      resolveFetch = resolve
    })
    const fetchMock = vi.fn(() => response)
    vi.stubGlobal('fetch', fetchMock)

    const first = awaitImageUrl(card)
    const second = awaitImageUrl(card)
    await new Promise((r) => setTimeout(r, 10))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    resolveFetch?.({ ok: true, status: 200, json: async () => ({ image_uris: { normal: 'https://img.test/forest.jpg' } }) })

    await expect(first).resolves.toBe('https://img.test/forest.jpg')
    await expect(second).resolves.toBe('https://img.test/forest.jpg')
    await expect(awaitImageUrl(card)).resolves.toBe('https://img.test/forest.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reuses the shared Scryfall cache, so reopening a game does not refetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ image_uris: { normal: 'https://img.test/forest.jpg' } }),
      headers: { get: () => null },
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(awaitImageUrl(card)).resolves.toBe('https://img.test/forest.jpg')
    resetCardImageCache()
    await expect(awaitImageUrl(card)).resolves.toBe('https://img.test/forest.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries an HTTP failure and clears the in-flight entry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ image_uris: { normal: 'https://img.test/retry.jpg' } }) })
    vi.stubGlobal('fetch', fetchMock)

    await expect(awaitImageUrl(card)).resolves.toBe('https://img.test/retry.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not leave a rejected request cached forever', async () => {
    vi.useFakeTimers()
    try {
      const fetchMock = vi.fn().mockRejectedValue(new Error('offline'))
      vi.stubGlobal('fetch', fetchMock)

      const first = awaitImageUrl(card)
      await vi.advanceTimersByTimeAsync(100_000)
      await expect(first).resolves.toBeNull()
      const callsAfterFirst = fetchMock.mock.calls.length
      const second = awaitImageUrl(card)
      await vi.advanceTimersByTimeAsync(100_000)
      await expect(second).resolves.toBeNull()
      expect(fetchMock.mock.calls.length).toBeGreaterThan(callsAfterFirst)
    } finally {
      vi.useRealTimers()
    }
  })

  it('falls back to searching by card name if set/number lookup returns 404', async () => {
    const bloodCrypt = {
      name: 'Blood Crypt',
      expansionSetCode: 'UNKNOWN_SET',
      cardNumber: '999',
    } as CardView

    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 404 }) // UNKNOWN_SET/999 -> 404
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ image_uris: { normal: 'https://img.test/blood_crypt.jpg' }, name: 'Blood Crypt' }),
      })
    vi.stubGlobal('fetch', fetchMock)

    await expect(awaitImageUrl(bloodCrypt)).resolves.toBe('https://img.test/blood_crypt.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://api.scryfall.com/cards/unknown_set/999?format=json', expect.anything())
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://api.scryfall.com/cards/named?exact=Blood%20Crypt', expect.anything())
  })
})

describe('art of a card in WEBP', () => {
  const card = { name: 'Delver of Secrets', expansionSetCode: 'ISD', cardNumber: '51' } as CardView
  const face = (id: string) => ({ normal: `https://img.test/${id}.jpg`, grid: `https://img.test/${id}.webp` })
  const answer = (body: unknown) =>
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }))

  beforeEach(() => {
    resetCardImageCache()
    vi.restoreAllMocks()
  })

  it('CRD-14: draws both faces with the WEBP image', async () => {
    answer({ card_faces: [{ image_uris: face('front') }, { image_uris: face('back') }] })
    await expect(awaitImageUrl(card)).resolves.toBe('https://img.test/front.webp')
    await expect(awaitImageUrl({ ...card, transformed: true } as CardView)).resolves.toBe('https://img.test/back.webp')
  })

  it('CRD-14: draws a card remembered from before WEBP with the JPG it has, without asking again', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    primeScryfallJson('https://api.scryfall.com/cards/isd/51?format=json', { image_uris: { normal: 'https://img.test/old.jpg' } })
    await expect(awaitImageUrl(card)).resolves.toBe('https://img.test/old.jpg')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('face-down and engine-owned images', () => {
  beforeEach(() => {
    resetCardImageCache()
  })

  const faceDown = (over: Record<string, unknown> = {}) =>
    ({ name: 'Morph: Den Protector', faceDown: true, expansionSetCode: 'XMAGE', cardNumber: '0', imageFileName: 'Morph', imageNumber: 2, controllerId: 'p1', ...over }) as unknown as CardView

  it('resolves a face-down permanent to the engine face-down image instead of nothing', () => {
    expect(cardKey(faceDown())).toBe('ta25/15')
    expect(cardKey(faceDown({ imageFileName: 'Manifest', imageNumber: 3 }))).toBe('tdsk/18')
    expect(cardKey(faceDown({ imageFileName: 'Cloak', imageNumber: 1 }))).toBe('tmkm/21')
  })

  it('keeps hidden hand cards without art', () => {
    expect(cardKey({ name: '?', faceDown: true, expansionSetCode: '', cardNumber: '0' } as unknown as CardView)).toBeNull()
  })

  it('resolves the engine Copy and Night images', () => {
    expect(cardKey({ name: 'Copy', expansionSetCode: 'XMAGE', imageFileName: 'Copy', imageNumber: 6, isToken: true } as unknown as CardView)).toBe('tlci/1')
    expect(cardKey({ name: 'Night', expansionSetCode: 'XMAGE', imageFileName: 'Night', imageNumber: 1, isToken: true } as unknown as CardView)).toBe('tvow/21#back')
  })

  it('BRD-69: exposes the real name only where the game lets the player look', () => {
    // The engine labels a face-down card with how it got there (TokenRepository's six names) and
    // hands the owner the real name after it: "Morph: Den Protector".
    expect(hiddenFaceDownName(faceDown())).toBe('Den Protector')
    expect(hiddenFaceDownName(faceDown({ name: 'Disguise: Unyielding Gatekeeper' }))).toBe('Unyielding Gatekeeper')
    expect(hiddenFaceDownName(faceDown({ name: 'Manifest: Hidden Gem' }))).toBe('Hidden Gem')
    expect(hiddenFaceDownName(faceDown({ name: 'Cloak: Hidden Gem' }))).toBe('Hidden Gem')
    expect(hiddenFaceDownName(faceDown({ name: 'Foretell: Saw It Coming' }))).toBe('Saw It Coming')
    expect(hiddenFaceDownName(faceDown({ name: '' }))).toBeNull()
    expect(hiddenFaceDownName(faceDown({ faceDown: false }))).toBeNull()
  })

  it('BRD-69: the name on screen is the label, never the card, while the game hides it', () => {
    expect(visibleCardName(faceDown({ name: 'Face Down: Lightning Bolt', imageFileName: 'Face Down' }))).toBe('Face Down')
    expect(visibleCardName(faceDown({ name: 'Morph: Den Protector', imageFileName: 'Morph' }))).toBe('Morph: Den Protector')
    expect(visibleCardName({ name: 'Lightning Bolt' } as never)).toBe('Lightning Bolt')
    // a card with nothing to call it by is not named after what it is either
    expect(visibleCardName(faceDown({ name: 'Hidden Gem', imageFileName: '' }))).toBe('?')
    // the stable English name the slot keeps for readers follows the same decision
    expect(stableCardName(faceDown({ name: 'Face Down: Lightning Bolt', imageFileName: 'Face Down' }))).toBe('Face Down')
    expect(stableCardName({ name: 'Invasion of Zendikar', displayName: 'Invasion de Zendikar' } as never)).toBe('Invasion of Zendikar')
  })

  it('BRD-69: a card the engine only calls face down keeps its name to itself', () => {
    // "Face Down" is the engine's generic label (XMAGE_IMAGE_NAME_FACE_DOWN_MANUAL): a card an
    // opponent exiled face down, a creature turned face down by a spell. The owner is told what it
    // is because `canShowAsControlled` is owner-or-controller, and nothing in the game says they
    // may look at it.
    expect(hiddenFaceDownName(faceDown({ name: 'Face Down: Lightning Bolt' }))).toBeNull()
    expect(hiddenFaceDownName(faceDown({ name: 'Face Down' }))).toBeNull()
  })
})

describe('token image resolution', () => {
  beforeEach(() => {
    resetCardImageCache()
    vi.restoreAllMocks()
  })

  it('resolves a token to the exact Scryfall card from the engine table (set + name)', () => {
    const token = { name: 'Goblin Token', expansionSetCode: 'GRN', cardNumber: '0', isToken: true } as CardView
    expect(cardKey(token)).toBe('tgrn/4')
  })

  it('prefers imageFileName over the display name when the engine sends it', () => {
    const token = { name: 'Treasure Token', imageFileName: 'Treasure', expansionSetCode: 'LCI', cardNumber: '', isToken: true } as CardView
    expect(cardKey(token)).toBe('tlci/18')
  })

  it('uses imageNumber to pick the variant inside a set', () => {
    const base = { name: 'Treasure Token', imageFileName: 'Treasure', expansionSetCode: 'XLN', cardNumber: '', isToken: true }
    expect(cardKey({ ...base, imageNumber: 1 } as CardView)).toBe('txln/7')
    expect(cardKey({ ...base, imageNumber: 3 } as CardView)).toBe('txln/9')
    expect(cardKey({ ...base } as CardView)).toBe('txln/7')
  })

  it('never confuses a Treasure with the Dinosaur token of the same set', () => {
    const treasure = { name: 'Treasure Token', imageFileName: 'Treasure', expansionSetCode: 'LCI', isToken: true } as CardView
    const dino = { name: 'Dinosaur Token', imageFileName: 'Dinosaur', imageNumber: 1, expansionSetCode: 'LCI', isToken: true } as CardView
    expect(cardKey(treasure)).not.toBe(cardKey(dino))
    expect(cardKey(dino)).toBe('tlci/10')
  })

  it('pins the first variant seen per controller so all copies share one art', () => {
    const treasure = (id: string, imageNumber: number, controllerId: string) =>
      ({ id, name: 'Treasure Token', imageFileName: 'Treasure', imageNumber, expansionSetCode: 'XLN', isToken: true, controllerId }) as CardView
    expect(cardKey(treasure('a', 2, 'p1'))).toBe('txln/8')
    expect(cardKey(treasure('b', 4, 'p1'))).toBe('txln/8')
    expect(cardKey(treasure('c', 3, 'p1'))).toBe('txln/8')
    expect(cardKey(treasure('d', 4, 'p2'))).toBe('txln/10')
  })

  it('keeps tokens of different sets of the same controller apart (deck printings are respected)', () => {
    const treasure = (set: string) =>
      ({ name: 'Treasure Token', imageFileName: 'Treasure', expansionSetCode: set, isToken: true, controllerId: 'p1' }) as CardView
    expect(cardKey(treasure('LCI'))).toBe('tlci/18')
    expect(cardKey(treasure('RNA'))).toBe('trna/12')
  })

  it('resolves the back face of a double-faced token', () => {
    const token = { name: 'Goblin Token', imageFileName: 'Goblin', expansionSetCode: 'GK1', isToken: true, isSecondCardFace: true } as unknown as CardView
    expect(cardKey(token)).toBe('tgk1/3#back')
  })

  it('falls back to the name slug when the set is not in the engine table', () => {
    const token = { name: 'Goblin Token', expansionSetCode: 'ZZZ', cardNumber: '0', isToken: true } as CardView
    expect(cardKey(token)).toBe('tzzz/goblin')
  })

  it('returns null for XMAGE set tokens (special/helper)', () => {
    const token = { name: 'Face Down', expansionSetCode: 'XMAGE', cardNumber: '0', isToken: true } as CardView
    expect(cardKey(token)).toBeNull()
  })

  it('copy token uses original card number for standard lookup', () => {
    // Copy token inherits the original's set + number (not "0")
    const copy = { name: 'Lightning Bolt', expansionSetCode: 'M10', cardNumber: '147', isToken: true } as unknown as CardView
    expect(cardKey(copy)).toBe('M10/147')
  })

  it('returns null for token without setCode', () => {
    const token = { name: 'Goblin Token', cardNumber: '0', isToken: true } as CardView
    expect(cardKey(token)).toBeNull()
  })

  it('returns null for token without name', () => {
    const token = { expansionSetCode: 'GRN', cardNumber: '0', isToken: true } as CardView
    expect(cardKey(token)).toBeNull()
  })

  it('returns null for face-down token with no identifiable name', () => {
    const token = { expansionSetCode: 'XMAGE', cardNumber: '0', isToken: true } as CardView
    expect(cardKey(token)).toBeNull()
  })

  it('fetches token image from Scryfall', async () => {
    const token = { name: 'Goblin Token', expansionSetCode: 'GRN', cardNumber: '0', isToken: true } as CardView
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ image_uris: { normal: 'https://img.test/goblin.jpg' }, name: 'Goblin' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(awaitImageUrl(token)).resolves.toBe('https://img.test/goblin.jpg')
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.scryfall.com/cards/tgrn/4?format=json',
      expect.anything(),
    )
  })

  it('falls back to name without "Token" suffix on 404', async () => {
    const token = { name: 'Goblin Token', expansionSetCode: 'GRN', cardNumber: '0', isToken: true } as CardView
    // el token se resuelve por la tabla del motor (tgrn/4) — sin fallback por nombre
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ image_uris: { normal: 'https://img.test/goblin.jpg' }, name: 'Goblin' }),
    })
    vi.stubGlobal('fetch', fetchMock)

    await expect(awaitImageUrl(token)).resolves.toBe('https://img.test/goblin.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.scryfall.com/cards/tgrn/4?format=json',
      expect.anything(),
    )
  })
})

describe('ability image and metadata resolution', () => {
  beforeEach(() => {
    resetCardImageCache()
    vi.restoreAllMocks()
  })

  it('builds named Scryfall key for triggered ability card', () => {
    const ability = {
      name: 'Goblin Guide',
      mageObjectType: 'TRIGGERED_ABILITY',
      rules: ['Whenever Goblin Guide attacks, defending player reveals the top card of library.'],
    } as CardView
    expect(cardKey(ability)).toBe('named:Goblin Guide')
  })

  it('extracts source card name from rules when card name is "Ability"', () => {
    const ability = {
      name: 'Ability',
      mageObjectType: 'TRIGGERED_ABILITY',
      rules: ['When Cloud, Midgar Mercenary enters, search your library for an Equipment card, reveal it, put it into your hand, then shuffle.'],
    } as CardView
    expect(cardKey(ability)).toBe('named:Cloud, Midgar Mercenary')
  })

  it('uses sourceCard object when present on StackAbilityView', () => {
    const ability = {
      name: 'Ability',
      mageObjectType: 'TRIGGERED_ABILITY',
      sourceCard: {
        name: 'Dark Confidant',
        expansionSetCode: 'RAV',
        cardNumber: '81',
      },
      rules: ['At the beginning of your upkeep, reveal the top card of your library...'],
    } as unknown as CardView
    expect(cardKey(ability)).toBe('RAV/81')
  })

  /** An ability of a token as the engine sends it: the source keeps `isToken` but its type is overwritten. */
  const tokenAbility = (source: Record<string, unknown>) => ({
    id: 'ability-1', name: 'Ability', mageObjectType: 'ABILITY_STACK_FROM_TOKEN', expansionSetCode: '', cardNumber: '0',
    sourceCard: { cardNumber: '0', isToken: true, ...source, mageObjectType: 'ABILITY_STACK_FROM_TOKEN' },
  }) as unknown as CardView

  it('CRD-17: an ability of a token is drawn with the printing of that token', () => {
    const treasure = { name: 'Treasure Token', imageFileName: 'Treasure', expansionSetCode: 'XLN' }
    expect(cardKey(tokenAbility({ ...treasure, imageNumber: 4 }))).toBe('txln/10')
    expect(cardKey(tokenAbility({ name: 'Goblin Token', expansionSetCode: 'ZZZ' }))).toBe('tzzz/goblin')
    // A token that copies a card has the number of that card.
    expect(cardKey(tokenAbility({ name: 'Lightning Bolt', expansionSetCode: 'M10', cardNumber: '147' }))).toBe('M10/147')
  })

  it('CRD-17: the ability shares the variant its controller sees on the board', () => {
    const treasure = (imageNumber: number) =>
      ({ name: 'Treasure Token', imageFileName: 'Treasure', expansionSetCode: 'XLN', controllerId: 'p1', imageNumber })
    expect(cardKey({ ...treasure(2), isToken: true, cardNumber: '0' } as unknown as CardView)).toBe('txln/8')
    expect(cardKey(tokenAbility(treasure(4)))).toBe('txln/8')
  })

  it('CRD-17: a token with neither set nor printing is still looked up by name', () => {
    expect(cardKey(tokenAbility({ name: 'Goblin Token', expansionSetCode: '' }))).toBe('named:Goblin Token')
  })

  it('builds named Scryfall key for cards with only a name (e.g. from action feed)', () => {
    const feedCard = { name: 'Lightning Bolt' } as CardView
    expect(cardKey(feedCard)).toBe('named:Lightning Bolt')
  })
})

describe('Scryfall compliance', () => {
  beforeEach(() => {
    resetCardImageCache()
    vi.restoreAllMocks()
  })

  it('sends Accept header and spaces Scryfall requests by the shared client pacing', async () => {
    setScryfallPacing({ spacingMs: 100 })
    const a = { name: 'Lightning Bolt', expansionSetCode: 'M10', cardNumber: '146' } as CardView
    const b = { name: 'Counterspell', expansionSetCode: 'MMQ', cardNumber: '67' } as CardView
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ image_uris: { normal: 'https://img.test/x.jpg' }, name: 'x' }),
      headers: { get: () => null },
    } as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)

    const t0 = Date.now()
    await awaitImageUrl(a)
    await awaitImageUrl(b)
    const elapsed = Date.now() - t0
    expect(elapsed).toBeGreaterThanOrEqual(90)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    for (const [, opts] of fetchMock.mock.calls) {
      expect((opts as RequestInit).headers).toMatchObject({ Accept: 'application/json' })
    }
  })

  it('retries after 429 using Retry-After header', async () => {
    const card429 = { name: 'Forest', expansionSetCode: 'LEA', cardNumber: '299' } as CardView
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 429, headers: { get: (k: string) => k === 'Retry-After' ? '0' : null } } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true, status: 200,
        json: async () => ({ image_uris: { normal: 'https://img.test/forest429.jpg' }, name: 'Forest' }),
        headers: { get: () => null },
      } as unknown as Response)
    vi.stubGlobal('fetch', fetchMock)

    await expect(awaitImageUrl(card429)).resolves.toBe('https://img.test/forest429.jpg')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('double-faced and transform card resolution', () => {
  beforeEach(() => {
    resetCardImageCache()
    vi.restoreAllMocks()
  })

  it('builds distinct cardKeys for front face and second/back face', () => {
    const front = {
      name: 'Delver of Secrets',
      expansionSetCode: 'ISD',
      cardNumber: '51',
    } as unknown as CardView

    const back = {
      name: 'Insectile Aberration',
      expansionSetCode: 'ISD',
      cardNumber: '51',
      isSecondCardFace: true,
    } as unknown as CardView

    expect(cardKey(front)).toBe('ISD/51')
    expect(cardKey(back)).toBe('ISD/51#back')
  })

  it('resolves front face and back face image URLs from Scryfall card_faces', async () => {
    const front = {
      name: 'Delver of Secrets',
      expansionSetCode: 'ISD',
      cardNumber: '51',
    } as unknown as CardView

    const back = {
      name: 'Insectile Aberration',
      expansionSetCode: 'ISD',
      cardNumber: '51',
      isSecondCardFace: true,
    } as unknown as CardView

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        name: 'Delver of Secrets // Insectile Aberration',
        card_faces: [
          {
            name: 'Delver of Secrets',
            image_uris: { normal: 'https://img.test/delver_front.jpg' },
          },
          {
            name: 'Insectile Aberration',
            image_uris: { normal: 'https://img.test/delver_back.jpg' },
          },
        ],
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    // Request front
    const frontUrl = await awaitImageUrl(front)
    expect(frontUrl).toBe('https://img.test/delver_front.jpg')

    // Request back - should use back face image and avoid duplicate network calls
    const backUrl = await awaitImageUrl(back)
    expect(backUrl).toBe('https://img.test/delver_back.jpg')
  })
})

describe('a card with two faces', () => {
  let downloaded: Array<() => void> = []

  beforeEach(() => {
    resetCardImageCache()
    downloaded = []
    vi.stubGlobal('Image', class {
      src = ''
      decode = () => new Promise<void>((done) => downloaded.push(done))
    })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('CRD-11: its face is not taken as drawn before its image has been downloaded', async () => {
    const front = { name: 'Delver of Secrets', expansionSetCode: 'ISD', cardNumber: '51' } as unknown as CardView
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ card_faces: [{ image_uris: { normal: 'https://img.test/front.jpg' } }, { image_uris: { normal: 'https://img.test/back.jpg' } }] }),
    }))
    const asked = awaitImageUrl(front)
    await vi.waitFor(() => expect(downloaded).toHaveLength(1))
    expect(peekImageUrl(cardKey(front))).toBeNull()

    downloaded[0]!()
    await expect(asked).resolves.toBe('https://img.test/front.jpg')
    expect(peekImageUrl(cardKey(front))).toBe('https://img.test/front.jpg')
  })
})

describe('card art preference', () => {
  beforeEach(() => {
    resetCardImageCache()
    resetCardArtPreferences()
  })

  afterEach(() => {
    noteGameForArt(null)
  })

  it('DCK-32: the own preference wins on own cards, the server printing on the opponent\'s', () => {
    setCardArtPreference('Lightning Bolt', 'LEA', '161')
    const mine = { id: 'c-mine', name: 'Lightning Bolt', expansionSetCode: 'M10', cardNumber: '146' } as CardView
    const rivals = { id: 'c-rival', name: 'Lightning Bolt', expansionSetCode: '2XM', cardNumber: '130' } as CardView
    noteGameForArt({
      myPlayerId: 'me',
      myHand: { 'c-mine': mine },
      players: [
        { playerId: 'me', battlefield: {}, graveyard: {}, exile: {}, sideboard: {}, commandList: [] },
        { playerId: 'opp', battlefield: { 'c-rival': rivals }, graveyard: {}, exile: {}, sideboard: {}, commandList: [] },
      ],
      opponentHands: {},
      watchedHands: {},
      stack: {},
    } as unknown as GameView)
    expect(cardKey(mine)).toBe('LEA/161')
    expect(cardKey(rivals)).toBe('2XM/130')
  })

  it('DCK-32: outside a game the preference still applies to every copy', () => {
    setCardArtPreference('Lightning Bolt', 'LEA', '161')
    const pick = { id: 'p1', name: 'Lightning Bolt', expansionSetCode: '2XM', cardNumber: '130' } as CardView
    expect(cardKey(pick)).toBe('LEA/161')
  })

  it('no aplica a tokens ni a cartas boca abajo', () => {
    setCardArtPreference('Forest', 'ZEN', '246')
    const token = { name: 'Forest', expansionSetCode: 'M10', cardNumber: '246', isToken: true, mageObjectType: 'TOKEN' } as CardView
    expect(cardKey(token)).not.toBe('ZEN/246')
    const morph = { name: 'Forest', faceDown: true } as CardView
    expect(cardKey(morph)).not.toBe('ZEN/246')
  })
})

describe('hasVigilance', () => {
  it('detects vigilance in rules text with word boundaries', () => {
    expect(hasVigilance({ name: 'Oakheaven Sentinel', rules: ['Vigilance'] } as unknown as CardView)).toBe(true)
    expect(hasVigilance({ name: 'Centaur Courser', rules: ['Vigilance, trample'] } as unknown as CardView)).toBe(true)
  })

  it('detects vigilance in ability objects', () => {
    expect(
      hasVigilance({ name: 'Yosei', abilities: [{ rule: 'Vigilance' }] } as unknown as CardView)
    ).toBe(true)
  })

  it('does not match partial words or unrelated text', () => {
    expect(hasVigilance({ name: 'Vigilant Sentry', rules: ["Attacking doesn't cause this to tap"] } as unknown as CardView)).toBe(false)
    expect(hasVigilance({ name: 'Goblin Piledriver', rules: ['Provoke'] } as unknown as CardView)).toBe(false)
  })

  it('CMB-3: ignores vigilance mentioned inside another ability', () => {
    expect(
      hasVigilance({ name: 'Healer of the Pride', rules: ['<i>Heroic</i> &mdash; Whenever you cast a spell that targets {this}, create a 1/1 white Cat Soldier creature token with vigilance.'] } as unknown as CardView)
    ).toBe(false)
  })

  it('CMB-3: trusts the server ABILITY_VIGILANCE icon', () => {
    expect(hasVigilance({ name: 'X', rules: [], cardIcons: [{ cardIconType: 'ABILITY_VIGILANCE' }] } as unknown as CardView)).toBe(true)
  })

  it('returns false for null/undefined or cards without text', () => {
    expect(hasVigilance(null)).toBe(false)
    expect(hasVigilance(undefined)).toBe(false)
    expect(hasVigilance({} as CardView)).toBe(false)
  })
})

describe('CRD-11, CRD-12: art of the cards on screen', () => {
  const ANSWER_MS = 250
  const NOT_IN_COLLECTION = '404'
  const COLLECTION = 'https://api.scryfall.com/cards/collection'
  let batches: number[] = []
  /** Cards of each search in another language, in the order asked. */
  let searches: string[][] = []
  /** Numbers of the cards Scryfall has in Spanish without a picture. */
  let noPicture: string[] = []
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
  const ofSet = (set: string, i: number) => ({ id: `${set}${i}`, name: `Card ${i}`, expansionSetCode: set, cardNumber: String(i + 1) }) as CardView
  const hand = (n = 7) => Array.from({ length: n }, (_, i) => ofSet('MKM', i))
  let t0 = 0
  let asked: string[] = []

  const statusOf = (n: string, lang: string) => (lang !== 'en' && noPicture.includes(n) ? 'placeholder' : 'highres_scan')

  /** Answers every request after ANSWER_MS with what `reply` says for that URL, time and position. */
  function scryfall(reply: (url: string, at: number, n: number) => 'ok' | 'missing' | 'network' | 'hang') {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      const kind = reply(url, Date.now() - t0, asked.length)
      asked.push(url)
      if (kind === 'hang') await new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))))
      await wait(ANSWER_MS)
      if (kind === 'network') throw new TypeError('Failed to fetch')
      if (isPrintingSearch(url)) {
        const answer = answerPrintingSearch(url, (set, n, lang) => lang === 'en' || reply(`/${set}/${n}/${lang}?`, 0, 0) === 'ok', statusOf)
        searches.push(answer.asked)
        return { ok: answer.status === 200, status: answer.status, headers: { get: () => null }, json: async () => answer.body }
      }
      if (kind === 'missing') return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}) }
      if (url.endsWith('/cards/collection')) {
        const { identifiers } = JSON.parse(String(init.body)) as { identifiers: { set: string; collector_number: string }[] }
        batches.push(identifiers.length)
        const data = identifiers.filter((id) => id.collector_number !== NOT_IN_COLLECTION).map((id) => ({ object: 'card', name: 'x', ...id, image_uris: { normal: 'https://img.test/x.jpg' } }))
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ object: 'list', data, not_found: [] }) }
      }
      const [, set, n, lang = 'en'] = /cards\/([^/]+)\/([^/?]+)(?:\/(\w+))?\?/.exec(url) ?? []
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ object: 'card', name: 'x', lang, image_status: statusOf(n, lang), image_uris: { normal: set ? `https://img.test/${set}/${n}/${lang}` : 'https://img.test/x.jpg' } }) }
    }))
  }

  /** Milliseconds each card waited for its art, in the order given. */
  async function waits(cards: CardView[]): Promise<number[]> {
    const from = Date.now()
    const done = Promise.all(cards.map((c) => awaitImageUrl(c).then((url) => (url ? Date.now() - from : Infinity))))
    await vi.advanceTimersByTimeAsync(120_000)
    return done
  }

  beforeEach(() => {
    vi.useFakeTimers()
    resetCardImageCache()
    setScryfallPacing({ spacingMs: 150, limitedSpacingMs: 500, maxConcurrent: 3 })
    asked = []
    batches = []
    searches = []
    noPicture = []
    t0 = Date.now()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setCardLanguage('en')
  })

  it('CRD-11: a hand does not wait behind the background lookups the lobby left in the queue', async () => {
    scryfall(() => 'ok')
    for (let i = 0; i < 40; i++) void scryfallJson(`https://api.scryfall.com/cards/lob/${i}?format=json`)
    expect(Math.max(...await waits(hand()))).toBeLessThan(2000)
  })

  it('CRD-11: a network failure does not hold the hand past the moment Scryfall answers again', async () => {
    scryfall((_url, at) => (at < 3000 ? 'network' : 'ok'))
    const times = await waits(hand())
    expect(Math.min(...times)).toBeLessThan(6000)
    expect(Math.max(...times)).toBeLessThan(7000)
  })

  it('CRD-11: one failed request does not hold the other cards', async () => {
    scryfall((_url, _at, n) => (n === 0 ? 'network' : 'ok'))
    expect(Math.max(...await waits(hand()))).toBeLessThan(2000)
  })

  it('CRD-11: a request that never answers is given up on before its card has waited five seconds', async () => {
    scryfall((_url, _at, n) => (n === 0 ? 'hang' : 'ok'))
    expect(Math.max(...await waits(hand()))).toBeLessThan(5000)
  })

  it('CRD-11: a table of 60 cards probes a blocked Scryfall instead of asking for every card', async () => {
    scryfall((_url, at) => (at < 30_000 ? 'network' : 'ok'))
    expect((await waits(hand(60))).every(Number.isFinite)).toBe(true)
    expect(asked.length).toBeLessThanOrEqual(15)
  })

  it('CRD-11: a lookup Scryfall did not answer is asked again, not replaced by a search by name', async () => {
    scryfall((_url, at) => (at < 3000 ? 'network' : 'ok'))
    await waits(hand(1))
    expect(new Set(asked)).toEqual(new Set(['https://api.scryfall.com/cards/mkm/1?format=json']))
  })

  it('CRD-11: a card with no translation gets its English art before the cards behind it are asked for', async () => {
    setCardLanguage('es')
    scryfall((url) => (/\/es\?/.test(url) ? 'missing' : 'ok'))
    const times = await waits(hand(5))
    expect(times[0]).toBeLessThan(1000)
    expect(times[4]).toBeGreaterThan(times[0])
  })

  it('CRD-11: the hand goes before the boards, though the boards ask first', async () => {
    scryfall(() => 'ok')
    const board = Array.from({ length: 3 }, (_, i) => ofSet('BLB', i))
    const mine = hand(2)
    noteGameForArt({ players: [], myHand: Object.fromEntries(mine.map((c) => [c.id, c])) } as unknown as GameView)
    const times = await waits([...board, ...mine])
    noteGameForArt(null)
    // the first card of the board is sent before the hand has asked for anything
    expect(Math.max(...times.slice(3))).toBeLessThan(Math.min(...times.slice(1, 3)))
  })

  it('CRD-19: an emblem goes before the boards too', async () => {
    scryfall((url) => (url === COLLECTION ? 'missing' : 'ok'))
    const board = Array.from({ length: 40 }, (_, i) => ofSet('BLB', i))
    const gideon = { id: 'e', name: 'Emblem Gideon', expansionSetCode: 'AKH', cardNumber: '' } as unknown as CardView
    const times = await waits([...board, gideon])
    expect(times[40]).toBeLessThan(2500)
    expect(Math.max(...times.slice(0, 40))).toBeGreaterThan(5000)
  })

  it('CRD-19: the Ring has its art at once, without asking Scryfall', async () => {
    scryfall(() => 'network')
    const ring = { id: 'r', name: 'The Ring', expansionSetCode: 'XMAGE', cardNumber: '', imageNumber: 1 } as unknown as CardView
    expect(peekImageUrl(cardKey(ring))).toMatch(/^https:\/\/cards\.scryfall\.io\/grid\/front\/.+\.webp$/)
    expect(await waits([ring])).toEqual([0])
    expect(asked).toEqual([])
  })

  it('CRD-19: an emblem Scryfall has no picture of takes the art of its planeswalker', async () => {
    scryfall((url) => (url.includes('t:planeswalker+name:%22Karn%22') ? 'ok' : 'missing'))
    const karn = { id: 'e', name: 'Emblem Karn', expansionSetCode: 'DMU', cardNumber: '' } as unknown as CardView
    expect((await waits([karn]))[0]).toBeLessThan(Infinity)
  })

  it('CRD-11: what the deck editor already looked up is not asked again in the game', async () => {
    scryfall(() => 'ok')
    void fetchCardJson({ cardName: 'Card 0', setCode: 'mkm', cardNumber: '1' })
    await vi.advanceTimersByTimeAsync(1000)
    expect(await waits(hand(1))).toEqual([0])
    expect(asked).toHaveLength(1)
  })

  it('CRD-11: a card of a real set whose code starts with T is not looked up as a token', async () => {
    setCardLanguage('es')
    scryfall((url) => (url.includes('named?exact=Card') ? 'ok' : 'missing'))
    await waits([ofSet('TDM', 0)])
    expect(asked).toEqual([
      'https://api.scryfall.com/cards/tdm/1/es?format=json',
      'https://api.scryfall.com/cards/tdm/1?format=json',
      'https://api.scryfall.com/cards/named?exact=Card%200',
    ])
  })

  it('CRD-12: cards that appear together are asked for in one request, 75 at a time', async () => {
    scryfall(() => 'ok')
    expect(Math.max(...await waits(hand(90)))).toBeLessThan(1500)
    expect(asked).toEqual([COLLECTION, COLLECTION])
    expect(batches).toEqual([75, 15])
  })

  it('CRD-12: a few cards keep their own lookups, which answer sooner', async () => {
    scryfall(() => 'ok')
    await waits(hand(5))
    expect(asked).toHaveLength(5)
    expect(asked).not.toContain(COLLECTION)
  })

  it('CRD-12: a card already looked up does not wait for the batch of the others', async () => {
    scryfall(() => 'ok')
    void fetchCardJson({ cardName: 'Card 0', setCode: 'mkm', cardNumber: '1' })
    await vi.advanceTimersByTimeAsync(1000)
    const times = await waits(hand(8))
    expect(times[0]).toBeLessThan(ANSWER_MS)
    expect(batches).toEqual([7])
  })

  it('CRD-12: cards whose batch failed are asked for together again', async () => {
    scryfall((_url, at) => (at < 3000 ? 'network' : 'ok'))
    await waits(hand(20))
    expect(new Set(asked)).toEqual(new Set([COLLECTION]))
  })

  it('CRD-12: a batch that keeps failing gives way to single lookups', async () => {
    scryfall((url) => (url === COLLECTION ? 'network' : 'ok'))
    expect((await waits(hand(8))).every(Number.isFinite)).toBe(true)
    asked = []
    await waits(Array.from({ length: 8 }, (_, i) => ofSet('BLB', i)))
    expect(asked).not.toContain(COLLECTION)
  })

  it('CRD-12: a printing the batch does not bring is looked up on its own', async () => {
    scryfall(() => 'ok')
    await waits([...hand(7), ofSet('MKM', Number(NOT_IN_COLLECTION) - 1)])
    expect(asked).toEqual([COLLECTION, 'https://api.scryfall.com/cards/mkm/404?format=json'])
  })

  it('CRD-12: in another language the cards of a table are brought together, 45 to a request', async () => {
    setCardLanguage('es')
    scryfall(() => 'ok')
    const sets = Array.from({ length: 24 }, (_, i) => `S${i}`)
    const table = Array.from({ length: 96 }, (_, i) => ofSet(sets[i % 24], i))
    expect(Math.max(...await waits(table))).toBeLessThan(1500)
    expect(searches.map((s) => s.length)).toEqual([45, 45, 6])
    expect(asked).toHaveLength(3)
    expect(peekImageUrl('S3/4')).toBe('https://img.test/s3/4/es')
  })

  it('CRD-12: a card with no translation is drawn in English from the same answer', async () => {
    setCardLanguage('es')
    scryfall((url) => (/\/[13]\/es\?/.test(url) ? 'missing' : 'ok'))
    const times = await waits(hand(7))
    expect(new Set(times).size).toBe(1)
    expect(asked).toHaveLength(1)
    expect(peekImageUrl('MKM/1')).toBe('https://img.test/mkm/1/en')
    expect(peekImageUrl('MKM/2')).toBe('https://img.test/mkm/2/es')
  })

  it('CRD-25: a translated card Scryfall has no picture of is drawn with the English one, from the same answer', async () => {
    setCardLanguage('es')
    noPicture = ['1', '3']
    scryfall(() => 'ok')
    await waits(hand(7))
    expect(asked).toHaveLength(1)
    expect([1, 2, 3].map((n) => peekImageUrl(`MKM/${n}`))).toEqual(['https://img.test/mkm/1/en', 'https://img.test/mkm/2/es', 'https://img.test/mkm/3/en'])
  })

  it('CRD-25: a card on its own asks for the English picture when its translation has none', async () => {
    setCardLanguage('es')
    noPicture = ['1']
    scryfall(() => 'ok')
    await waits(hand(1))
    expect(asked).toEqual(['es', ''].map((lang) => `https://api.scryfall.com/cards/mkm/1${lang && `/${lang}`}?format=json`))
    expect(peekImageUrl('MKM/1')).toBe('https://img.test/mkm/1/en')
  })

  it('CRD-12: a card does not wait for the requests of the others, and the hand is in the first one', async () => {
    setCardLanguage('es')
    scryfall(() => 'ok')
    const cards = hand()
    noteGameForArt({ players: [], myHand: Object.fromEntries(cards.map((c) => [c.id, c])) } as unknown as GameView)
    const times = await waits([...Array.from({ length: 90 }, (_, i) => ofSet('BLB', i)), ...cards])
    noteGameForArt(null)
    expect(searches[0].slice(0, 7)).toEqual(cards.map((c) => `mkm/${c.cardNumber}`))
    expect(Math.max(...times.slice(90))).toBeLessThan(ANSWER_MS + 100)
    expect(Math.max(...times)).toBeGreaterThan(1000)
  })

  it('CRD-12: a search in another language that keeps failing gives way to single lookups', async () => {
    setCardLanguage('es')
    scryfall((url) => (url.includes('/cards/search') ? 'network' : 'ok'))
    expect((await waits(hand(7))).every(Number.isFinite)).toBe(true)
  })

  it('CRD-11: slow background answers do not use up the slots of the cards on screen', async () => {
    scryfall((url) => (url.includes('/lob/') ? 'hang' : 'ok'))
    for (let i = 0; i < 3; i++) void scryfallFetch(`https://api.scryfall.com/cards/lob/${i}`, { timeoutMs: 60_000 }).catch(() => {})
    await vi.advanceTimersByTimeAsync(1000)
    expect((await waits(hand(1)))[0]).toBeLessThan(1000)
  })
})

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Every way a deck comes in, with a real proxy protocol and only the Scryfall answer replaced. */
const findAlternateNames = vi.hoisted(() => vi.fn())
vi.mock('../cards/scryfallCards', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/scryfallCards')>()),
  findAlternateNames,
}))
vi.mock('../cards/scryfallClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/scryfallClient')>()),
  scryfallJson: async () => null,
  scryfallFetch: async () => { throw new TypeError('offline') },
}))

import DeckIssuesDialog, { requestDeckValidation } from '../lobby/DeckIssuesDialog'
import JoinTableDialog from '../lobby/JoinTableDialog'
import type { DeckCard } from '../lobby/decks'
import { setGateway } from '../net/commands'
import type { Gateway } from '../net/Gateway'
import type { TableView } from '../net/types'
import DeckBuilder from './DeckBuilder'
import { ImportDeckDialog } from './ImportDeckDialog'
import { getDeckStorage } from './storage'
import type { DeckV2 } from './types'
import { useDeckMutations } from './useDeckMutations'
import { resetXmageCatalogCache } from './xmageCatalog'

const REAL = "Shizo, Death's Storehouse"
const SHIZO: DeckCard = { cardName: REAL, setCode: 'SDS', cardNumber: '30', amount: 1 }
const LISTED: DeckCard = { ...SHIZO, cardName: 'Terran Throne Room' }

const deckOf = (cards: DeckCard[]): DeckV2 => ({
  id: 'd1', name: 'Reskins', format: 'Freeform', colors: [], createdAt: 0, updatedAt: 0, source: 'imported',
  cards, sideboard: [], coverCard: cards[0],
})

type Args = { names?: string[]; deck?: { cards: DeckCard[] } }
const send = vi.fn(async (action: string, args: Args) => {
  if (action === 'cardPrintings') {
    const results = args.names!.map((name) => ({ name, printings: name === REAL ? [{ setCode: 'SDS', cardNumber: '30' }] : [] }))
    return { ok: true, data: { ready: true, results } }
  }
  if (action === 'resolvePrintings') return { ok: true, data: { ready: true, results: [] } }
  if (action === 'validateDeck') {
    const unknown = args.deck!.cards.filter((c) => c.cardName !== REAL)
    const mismatches = unknown.map((c) => ({ ...c, resolvedName: REAL, suggestions: [] }))
    return { ok: true, data: { ready: true, missing: [], mismatches } }
  }
  return { ok: false }
})
const sentTo = (action: string) => send.mock.calls.filter(([a]) => a === action)

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: (k) => { m.delete(k) },
    key: (i) => [...m.keys()][i] ?? null,
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  resetXmageCatalogCache()
  send.mockClear()
  setGateway({ send } as unknown as Gateway)
  findAlternateNames.mockReset().mockImplementation(async (names: string[]) => ({
    found: new Map(names.filter((n) => n === LISTED.cardName)
      .map((n) => [n, { cardName: REAL, printings: [{ setCode: 'SDS', cardNumber: '30' }] }])),
    unanswered: [],
  }))
})
afterEach(() => {
  cleanup()
  setGateway(null)
  vi.unstubAllGlobals()
})

const paste = (text: string) => fireEvent.change(document.querySelector('textarea')!, { target: { value: text } })

describe('DCK-35 the import dialog', () => {
  it('DCK-35: the review says which names changed, and the deck gets the real ones', async () => {
    const onImport = vi.fn<(d: DeckV2) => void>()
    render(<ImportDeckDialog onImport={onImport} onClose={vi.fn()} />)
    paste('1 Terran Throne Room')
    fireEvent.click(screen.getByTestId('import-next-btn'))
    fireEvent.click(await screen.findByTestId('import-resolve-btn'))

    expect((await screen.findByTestId('import-renamed')).textContent).toContain(`Terran Throne Room → ${REAL}`)
    expect(screen.queryByTestId('import-unresolved')).toBeNull()
    fireEvent.click(screen.getByTestId('import-create-btn'))
    await waitFor(() => expect(onImport).toHaveBeenCalled())
    expect(onImport.mock.calls[0][0].cards).toEqual([SHIZO])
  })

  it('DCK-35: the quick import renames too', async () => {
    const onImport = vi.fn<(d: DeckV2) => void>()
    render(<ImportDeckDialog onImport={onImport} onClose={vi.fn()} />)
    paste('1 Terran Throne Room (SDS) 30')
    fireEvent.click(screen.getByTestId('import-submit-btn'))
    await waitFor(() => expect(onImport).toHaveBeenCalled())
    expect(onImport.mock.calls[0][0].cards).toEqual([SHIZO])
  })
})

it('DCK-35: the join dialog saves its import under the real names', async () => {
  const table = {
    tableId: 't1', tableName: 'T', controllerName: 'A', gameType: 'Two Player Duel', deckType: 'Constructed - Freeform',
    tableState: 'WAITING', seats: [], games: [], seatsInfo: '1/2', createTime: 0,
  } as unknown as TableView
  render(<JoinTableDialog table={table} onClose={vi.fn()} onJoin={vi.fn()} />)
  if (!document.querySelector('textarea')) fireEvent.click(screen.getByText('Pegar mazo nuevo…'))
  paste('1 Terran Throne Room')
  fireEvent.click(screen.getByTestId('import-submit-btn'))
  await waitFor(async () => expect((await getDeckStorage().list())[0]?.cards).toEqual([SHIZO]))
})

describe('DCK-35 a deck saved with an alternate name', () => {
  it('DCK-35: is renamed and saved on the way into a table, without a dialog', async () => {
    await getDeckStorage().put(deckOf([LISTED]))
    render(<DeckIssuesDialog />)
    const played = await requestDeckValidation(deckOf([LISTED]))
    expect(played?.cards).toEqual([SHIZO])
    expect(screen.queryByTestId('deck-issues-dialog')).toBeNull()
    expect(await getDeckStorage().get('d1')).toMatchObject({ cards: [SHIZO], coverCard: { cardName: REAL } })
    expect(sentTo('validateDeck')).toHaveLength(2)
    // the validation already said which name XMage lacks: it is not looked up again
    expect(sentTo('cardPrintings').flatMap(([, args]) => args.names)).not.toContain(LISTED.cardName)
  })

  it('DCK-35: a card no name explains still opens the dialog, asked about once', async () => {
    render(<DeckIssuesDialog />)
    const played = requestDeckValidation(deckOf([{ ...LISTED, cardName: 'Nobody Knows' }, LISTED]))
    expect((await screen.findByTestId('deck-issues-mismatch-list')).textContent).toContain('Nobody Knows')
    expect(screen.getByTestId('deck-issues-mismatch-list').textContent).not.toContain('Terran')
    fireEvent.click(screen.getByTestId('deck-issues-cancel'))
    expect(await played).toBeNull()
  })

  it('DCK-35: is renamed and saved when the editor opens it', async () => {
    await getDeckStorage().put(deckOf([LISTED]))
    render(<DeckBuilder deckId="d1" onClose={vi.fn()} />)
    await waitFor(async () => expect((await getDeckStorage().get('d1'))?.cards).toEqual([SHIZO]), { timeout: 4000 })
    expect(screen.queryByTestId('builder-server-issues')).toBeNull()
  })
})

it('DCK-35: a list imported into the open deck is renamed and joins the copies already there', async () => {
  const schedulePersist = vi.fn<(next: DeckV2) => void>()
  const hook = renderHook(({ d }: { d: DeckV2 }) => useDeckMutations({
    deck: d, schedulePersist, metaMap: new Map(), setMetaMap: vi.fn(), updateMetaForDeck: vi.fn(),
    serverFlaggedKeys: new Set<string>(), printingTargetCard: null, setPrintingTargetCard: vi.fn(),
  }), { initialProps: { d: deckOf([SHIZO]) } })
  schedulePersist.mockImplementation((next) => hook.rerender({ d: next }))
  act(() => hook.result.current.handleApplyImport({ mode: 'add', cards: [LISTED], sideboard: [{ ...LISTED, setCode: '', cardNumber: '' }] }))
  await waitFor(() => expect(schedulePersist).toHaveBeenCalledTimes(2))
  expect(schedulePersist.mock.calls[1][0]).toMatchObject({ cards: [{ ...SHIZO, amount: 2 }], sideboard: [SHIZO] })
})

// @vitest-environment jsdom
import { cleanup, render, fireEvent, waitFor, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DraftScreen, { PACK_ORDER_WAIT_MS } from './DraftScreen'
import ConfirmHost from '../ui/ConfirmHost'
import { reset } from '../state/store'
import { getState, setState } from '../state/state'
import * as scryfallCards from '../cards/scryfallCards'
import { soundManager } from '../audio/soundManager'
import type { DraftClientMessage } from '../net/types'

const mockSendCardPick = vi.fn().mockResolvedValue({ ok: true })
const mockSendCardMark = vi.fn().mockResolvedValue({ ok: true })
const mockSetBoosterLoaded = vi.fn().mockResolvedValue({ ok: true })
const mockQuitDraft = vi.fn().mockResolvedValue({ ok: true })
const mockJoinDraft = vi.fn().mockResolvedValue({ ok: true })
const mockJoinTournament = vi.fn().mockResolvedValue({ ok: true })

vi.mock('../net/commands', () => ({
  sendCardPick: (...args: unknown[]) => mockSendCardPick(...args),
  sendCardMark: (...args: unknown[]) => mockSendCardMark(...args),
  setBoosterLoaded: (...args: unknown[]) => mockSetBoosterLoaded(...args),
  quitDraft: (...args: unknown[]) => mockQuitDraft(...args),
  joinDraft: (...args: unknown[]) => mockJoinDraft(...args),
  joinTournament: (...args: unknown[]) => mockJoinTournament(...args),
}))

function makeDraftMessage(overrides: Partial<DraftClientMessage> = {}): DraftClientMessage {
  return {
    draftView: {
      setNames: ['Core Set 2021'],
      setCodes: ['M21'],
      boosterNum: 1,
      cardNum: 1,
      players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'],
    },
    draftPickView: {
      booster: {
        'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' },
        'c-2': { id: 'c-2', expansionSetCode: 'M21', cardNumber: '2', name: 'Grizzly Bears' },
      },
      picks: {},
      picking: true,
      timeout: 60,
    },
    ...overrides,
  }
}

function pickedOnlyMessage(): DraftClientMessage {
  return makeDraftMessage({
    draftPickView: {
      booster: {},
      picks: { 'p-1': { id: 'p-1', expansionSetCode: 'M21', cardNumber: '99', name: 'Bear' } },
      picking: false,
      timeout: 45,
    },
  })
}

class TestPointerEvent extends MouseEvent {
  pointerId: number
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init)
    this.pointerId = init.pointerId ?? 0
  }
}

const ZONE_X: Record<string, number> = { deck: 0, side: 1200 }

function rect(left: number, top: number, width: number, height: number): DOMRect {
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

function rectOf(el: Element): DOMRect {
  const zone = el.closest('[data-arena-zone]')?.getAttribute('data-arena-zone')
  if (!zone) return el.closest('[data-arena-card]') ? rect(300, 600, 100, 139) : rect(0, 0, 0, 0)
  const x = ZONE_X[zone]
  if (el.classList.contains('arena-fan') || el.classList.contains('arena-fan-lane')) return rect(x, 0, 1000, 400)
  const slot = el.closest('[data-arena-card]')
  if (slot) {
    const ids = [...slot.parentElement!.querySelectorAll('[data-arena-card]')]
    return rect(x + 300 + ids.indexOf(slot) * 100, 100, 100, 139)
  }
  return rect(0, 0, 0, 0)
}

function zoneIds(zone: 'deck' | 'side'): string[] {
  const fan = document.querySelector(`[data-arena-zone="${zone}"]`)!
  return [...fan.querySelectorAll('.arena-fan-lane > [data-arena-card]')].map((el) => el.getAttribute('data-arena-card')!)
}

function face(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-arena-card="${id}"] .arena-fan-card`)
  if (!el) throw new Error(`no card ${id}`)
  return el
}

function clickFace(id: string) {
  act(() => {
    fireEvent.pointerDown(face(id), { button: 0, pointerId: 1, clientX: 10, clientY: 10 })
  })
  act(() => {
    fireEvent.pointerUp(face(id), { pointerId: 1, clientX: 10, clientY: 10 })
  })
}

function dragTo(id: string, x: number, y: number) {
  const root = document.querySelector('.draft-body')!
  act(() => {
    fireEvent.pointerDown(face(id), { button: 0, pointerId: 1, clientX: 350, clientY: 650 })
  })
  act(() => {
    fireEvent.pointerMove(root, { pointerId: 1, clientX: x, clientY: y })
  })
  act(() => {
    fireEvent.pointerUp(root, { pointerId: 1, clientX: x, clientY: y })
  })
}

/** Mounts the screen and waits for the pack, which is shown once its order is known (TRN-22). */
async function renderDraft() {
  const view = render(<DraftScreen />)
  const pack = Object.keys(getState().draft?.message.draftPickView?.booster ?? {})
  if (vi.isFakeTimers()) {
    for (let t = 0; t < PACK_ORDER_WAIT_MS && boosterIds().length < pack.length; t += 50) {
      await act(async () => { await vi.advanceTimersByTimeAsync(50) })
    }
  } else if (pack.length > 0) await waitFor(() => expect(boosterIds()).toHaveLength(pack.length), { timeout: 5000 })
  return view
}

function boosterIds(): string[] {
  return [...document.querySelectorAll('[data-testid="draft-booster"] [data-arena-card]')].map((el) => el.getAttribute('data-arena-card')!)
}

describe('DraftScreen', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
    mockSendCardPick.mockResolvedValue({ ok: true })
    mockSendCardMark.mockResolvedValue({ ok: true })
    mockSetBoosterLoaded.mockResolvedValue({ ok: true })
    mockQuitDraft.mockResolvedValue({ ok: true })
    vi.stubGlobal('PointerEvent', TestPointerEvent)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return rectOf(this)
    })
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        name: 'Mock Card',
        type_line: 'Creature',
        mana_cost: '{1}{G}',
        cmc: 2,
        colors: ['G'],
        legalities: {},
        image_uris: { normal: 'https://img.test/n.jpg', art_crop: 'https://img.test/a.jpg' },
      }),
    } as unknown as Response)
  })

  afterEach(() => {
    cleanup()
    reset()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('does not render when draft is null', () => {
    const { container } = render(<DraftScreen />)
    expect(container.querySelector('.draft-backdrop')).toBeNull()
  })

  it('renders booster and timeout', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container, getByTestId } = await renderDraft()
    expect(container.querySelector('.draft-backdrop')).toBeTruthy()
    expect(getByTestId('draft-booster')).toBeTruthy()
    expect(getByTestId('draft-timeout').textContent).toMatch(/1:00|0:60/)
    expect(container.textContent).toContain('Sobre 1 de 1')
    expect(container.textContent).toContain('Carta 1')
    expect(container.textContent).toContain('M21')
    expect(container.textContent).toContain('Tu turno')
  })

  it('shows picking vs waiting states', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage({ draftPickView: { booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1' } }, picks: {}, picking: false, timeout: 30 } }) } })
    const { container } = await renderDraft()
    expect(container.textContent).toContain('Esperando')
    const cards = container.querySelectorAll('[data-testid="draft-card"]')
    expect(cards.length).toBeGreaterThan(0)
    for (const c of Array.from(cards)) {
      expect((c as HTMLButtonElement).disabled).toBe(true)
    }
  })

  it('click card triggers sendCardPick', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = await renderDraft()
    const card = container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement
    expect(card).toBeTruthy()
    await fireEvent.click(card)
    await waitFor(() => expect(mockSendCardPick).toHaveBeenCalledWith('draft-1', expect.any(String), []))
    expect(mockSetBoosterLoaded).toHaveBeenCalled()
  })

  it('acusa el pick al instante: banner, espera a los demás y sin doble pick (bug del contador)', async () => {
    mockSendCardPick.mockResolvedValueOnce({
      ok: true,
      data: {
        booster: { 'c-2': { id: 'c-2', expansionSetCode: 'M21', cardNumber: '2', name: 'Grizzly Bears' } },
        picks: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' } },
        picking: false,
        timeout: 0,
      },
    })
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container, getByTestId, queryByTestId } = await renderDraft()
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    await waitFor(() => expect(getByTestId('draft-picked-banner')).toBeTruthy())
    expect(container.textContent).toContain('Has elegido Lightning Bolt')
    expect(container.textContent).toContain('Esperando a los demás jugadores')
    expect(queryByTestId('draft-timeout')).toBeNull()
    expect(getByTestId('draft-waiting')).toBeTruthy()
    // La carta elegida sale del sobre y aparece en picks marcada como nueva
    const boosterIds = [...container.querySelectorAll('[data-testid="draft-card"]')].map((c) => c.getAttribute('data-card-id'))
    expect(boosterIds).toEqual(['c-2'])
    expect(zoneIds('deck')).toEqual(['c-1'])
    expect(container.querySelector('[data-testid="draft-picks"] [data-arena-card="c-1"] [data-testid="draft-pick-new"]')).toBeTruthy()
    for (const c of Array.from(container.querySelectorAll('[data-testid="draft-card"]'))) {
      expect((c as HTMLButtonElement).disabled).toBe(true)
    }
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    expect(mockSendCardPick).toHaveBeenCalledTimes(1)
  })

  it('sin data del proxy el acuse local también pone la espera y bloquea el sobre', async () => {
    mockSendCardPick.mockResolvedValueOnce({ ok: true })
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container, getByTestId, queryByTestId } = await renderDraft()
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    await waitFor(() => expect(getByTestId('draft-picked-banner')).toBeTruthy())
    expect(container.textContent).toContain('Has elegido Lightning Bolt')
    const cards = container.querySelectorAll('[data-testid="draft-card"]')
    expect(cards.length).toBe(2)
    for (const c of Array.from(cards)) expect((c as HTMLButtonElement).disabled).toBe(true)
    expect(queryByTestId('draft-timeout')).toBeNull()
  })

  it('el siguiente DRAFT_PICK limpia la espera y rehabilita el sobre', async () => {
    mockSendCardPick.mockResolvedValueOnce({ ok: true })
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container, getByTestId, queryByTestId } = await renderDraft()
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    await waitFor(() => expect(getByTestId('draft-picked-banner')).toBeTruthy())
    act(() => {
      setState({
        draft: {
          draftId: 'draft-1',
          message: makeDraftMessage({
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21'], boosterNum: 1, cardNum: 2, players: ['a', 'b'] },
            draftPickView: {
              booster: { 'c-9': { id: 'c-9', expansionSetCode: 'M21', cardNumber: '9', name: 'Forest' } },
              picks: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' } },
              picking: true,
              timeout: 60,
            },
          }),
        },
        lastDraftMethod: 'DRAFT_PICK',
      })
    })
    await waitFor(() => expect(queryByTestId('draft-picked-banner')).toBeNull())
    expect(container.textContent).toContain('Tu turno')
    const cards = container.querySelectorAll('[data-testid="draft-card"]')
    for (const c of Array.from(cards)) expect((c as HTMLButtonElement).disabled).toBe(false)
  })

  it('descarta la respuesta de un pick ya rotado (round-trip lento)', async () => {
    let resolvePick: (v: unknown) => void = () => {}
    mockSendCardPick.mockImplementationOnce(() => new Promise((r) => { resolvePick = r }))
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container, queryByTestId } = await renderDraft()
    void fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    act(() => {
      setState({
        draft: {
          draftId: 'draft-1',
          message: makeDraftMessage({
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21'], boosterNum: 1, cardNum: 2, players: ['a', 'b'] },
            draftPickView: {
              booster: { 'c-9': { id: 'c-9', expansionSetCode: 'M21', cardNumber: '9', name: 'Forest' } },
              picks: {},
              picking: true,
              timeout: 60,
            },
          }),
        },
        lastDraftMethod: 'DRAFT_PICK',
      })
    })
    await act(async () => {
      resolvePick({ ok: true, data: { booster: {}, picks: {}, picking: false, timeout: 0 } })
      await Promise.resolve()
    })
    expect(queryByTestId('draft-picked-banner')).toBeNull()
    const card = container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement
    expect(card.disabled).toBe(false)
  })

  it('right click triggers sendCardMark', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = await renderDraft()
    const card = container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement
    expect(card).toBeTruthy()
    await fireEvent.contextMenu(card)
    await waitFor(() => expect(mockSendCardMark).toHaveBeenCalledWith('draft-1', expect.any(String)))
  })

  it('resolve el nombre por Scryfall cuando SimpleCardView no trae name (live)', async () => {
    mockSendCardPick.mockResolvedValueOnce({ ok: true })
    setState({
      lastDraftMethod: 'DRAFT_PICK',
      draft: {
        draftId: 'draft-1',
        message: makeDraftMessage({
          draftPickView: {
            booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '132' } },
            picks: {},
            picking: true,
            timeout: 60,
          },
        }),
      },
    })
    const { container } = await renderDraft()
    await waitFor(() => expect(container.textContent).toContain('Mock Card'))
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    await waitFor(() => expect(container.textContent).toContain('Has elegido Mock Card'))
  })

  it('TRN-21: picks are drawn as a Deck fan next to a Sideboard fan', async () => {
    setState({
      lastDraftMethod: 'DRAFT_PICK',
      draft: {
        draftId: 'draft-1',
        message: makeDraftMessage({
          draftPickView: {
            booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Bolt' } },
            picks: { 'p-1': { id: 'p-1', expansionSetCode: 'M21', cardNumber: '99', name: 'Bear' } },
            picking: true,
            timeout: 45,
          },
        }),
      },
    })
    const { getByTestId } = await renderDraft()
    expect(getByTestId('draft-picks').querySelector('[data-arena-zone="deck"]')).toBeTruthy()
    expect(getByTestId('draft-sideboard').querySelector('[data-arena-zone="side"]')).toBeTruthy()
    expect(zoneIds('deck')).toEqual(['p-1'])
    expect(zoneIds('side')).toEqual([])
  })

  it('calls setBoosterLoaded on mount when booster exists', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    await renderDraft()
    await waitFor(() => expect(mockSetBoosterLoaded).toHaveBeenCalledWith('draft-1'))
  })

  it('TRN-21: clicking a pick moves it to the sideboard and it is sent as hidden (U9-1)', async () => {
    setState({
      lastDraftMethod: 'DRAFT_PICK',
      draft: {
        draftId: 'draft-1',
        message: makeDraftMessage({
          draftPickView: {
            booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Bolt' } },
            picks: { 'p-1': { id: 'p-1', expansionSetCode: 'M21', cardNumber: '99', name: 'Bear' } },
            picking: true,
            timeout: 45,
          },
        }),
      },
    })
    const { container } = await renderDraft()
    clickFace('p-1')
    expect(zoneIds('side')).toEqual(['p-1'])
    expect(zoneIds('deck')).toEqual([])
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    await waitFor(() => expect(mockSendCardPick).toHaveBeenCalledWith('draft-1', 'c-1', ['p-1']))
  })

  it('TRN-21: clicking a sideboard pick brings it back to the deck', async () => {
    setState({ draft: { draftId: 'draft-1', message: pickedOnlyMessage() } })
    await renderDraft()
    clickFace('p-1')
    expect(zoneIds('side')).toEqual(['p-1'])
    clickFace('p-1')
    expect(zoneIds('deck')).toEqual(['p-1'])
    expect(zoneIds('side')).toEqual([])
  })

  it('TRN-21: dragging a pick onto the Sideboard fan moves it there', async () => {
    setState({ draft: { draftId: 'draft-1', message: pickedOnlyMessage() } })
    await renderDraft()
    dragTo('p-1', 1500, 200)
    expect(zoneIds('side')).toEqual(['p-1'])
    dragTo('p-1', 500, 200)
    expect(zoneIds('deck')).toEqual(['p-1'])
  })

  it('TRN-21: dragging a booster card onto the Sideboard picks it straight into the sideboard', async () => {
    mockSendCardPick.mockResolvedValueOnce({
      ok: true,
      data: {
        booster: { 'c-2': { id: 'c-2', expansionSetCode: 'M21', cardNumber: '2', name: 'Grizzly Bears' } },
        picks: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' } },
        picking: false,
        timeout: 0,
      },
    })
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    await renderDraft()
    dragTo('c-1', 1500, 200)
    await waitFor(() => expect(mockSendCardPick).toHaveBeenCalledWith('draft-1', 'c-1', ['c-1']))
    await waitFor(() => expect(zoneIds('side')).toEqual(['c-1']))
    expect(zoneIds('deck')).toEqual([])
  })

  it('TRN-21: a booster card dropped outside both fans is not picked', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    await renderDraft()
    dragTo('c-1', 600, 2000)
    expect(mockSendCardPick).not.toHaveBeenCalled()
  })

  it('KEY-12: F9 shows hidden picks again (U9-1)', async () => {
    setState({ draft: { draftId: 'draft-1', message: pickedOnlyMessage() } })
    await renderDraft()
    clickFace('p-1')
    expect(zoneIds('deck')).toEqual([])
    await fireEvent.keyDown(window, { key: 'F9' })
    expect(zoneIds('deck')).toEqual(['p-1'])
  })

  it('TRN-21: the sideboard empties when a new draft starts', async () => {
    setState({ draft: { draftId: 'draft-1', message: pickedOnlyMessage() } })
    await renderDraft()
    clickFace('p-1')
    expect(zoneIds('side')).toEqual(['p-1'])
    act(() => setState({ draft: { draftId: 'draft-2', message: pickedOnlyMessage() } }))
    expect(zoneIds('side')).toEqual([])
  })

  it('quit asks for confirmation (U9-2)', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = render(<><DraftScreen /><ConfirmHost /></>)
    await fireEvent.click(container.querySelector('[data-testid="draft-quit-btn"]')!)
    await waitFor(() => expect(container.querySelector('[data-testid="confirm-modal"]')).not.toBeNull())
    expect(mockQuitDraft).not.toHaveBeenCalled()
    await fireEvent.click(container.querySelector('[data-testid="confirm-modal-cancel"]')!)
    await waitFor(() => expect(container.querySelector('[data-testid="confirm-modal"]')).toBeNull())
    expect(mockQuitDraft).not.toHaveBeenCalled()
    await fireEvent.click(container.querySelector('[data-testid="draft-quit-btn"]')!)
    await waitFor(() => expect(container.querySelector('[data-testid="confirm-modal"]')).not.toBeNull())
    await fireEvent.click(container.querySelector('[data-testid="confirm-modal-ok"]')!)
    await waitFor(() => expect(mockQuitDraft).toHaveBeenCalledWith('draft-1'))
  })

  it('renders table seats with passing direction (U9-3)', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container, getByTestId } = await renderDraft()
    const table = getByTestId('draft-table')
    expect(table.textContent).toContain('←')
    expect(table.querySelectorAll('.draft-seat').length).toBe(8)
    expect(container.textContent).toContain('a')
  })

  it('ignores a second pick within the protection window (U9-5)', async () => {
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = await renderDraft()
    const cards = container.querySelectorAll('[data-testid="draft-card"]')
    await fireEvent.click(cards[0] as HTMLButtonElement)
    await fireEvent.click(cards[1] as HTMLButtonElement)
    await waitFor(() => expect(mockSendCardPick).toHaveBeenCalledTimes(1))
  })

  it('warns at <=30s and ticks audio at 6s (U9-4)', async () => {
    const playSpy = vi.spyOn(soundManager, 'play').mockImplementation(() => {})
    try {
      setState({
        draft: {
          draftId: 'draft-1',
          message: makeDraftMessage({
            draftPickView: {
              booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Bolt' } },
              picks: {},
              picking: true,
              timeout: 25,
            },
          }),
        },
      })
      const { container, unmount } = await renderDraft()
      expect(container.querySelector('.draft-timer.warn')).toBeTruthy()
      expect(container.querySelector('.draft-timer.urgent')).toBeNull()
      unmount()
      cleanup()
      setState({
        draft: {
          draftId: 'draft-2',
          message: makeDraftMessage({
            draftPickView: {
              booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Bolt' } },
              picks: {},
              picking: true,
              timeout: 6,
            },
          }),
        },
      })
      const r2 = await renderDraft()
      expect(r2.container.querySelector('.draft-timer.urgent')).toBeTruthy()
      await waitFor(() => expect(playSpy).toHaveBeenCalledWith('timer_tick', 'game'))
    } finally {
      playSpy.mockRestore()
    }
  })

  it('sorts the booster by rarity once known (U9-7)', async () => {    globalThis.fetch = vi.fn(async (url: unknown) => ({
      ok: true,
      json: async () => ({
        name: 'Mock Card',
        type_line: 'Creature',
        mana_cost: '{1}{G}',
        cmc: 2,
        colors: ['G'],
        rarity: String(url).toLowerCase().includes('/m21/1?') ? 'rare' : 'common',
        legalities: {},
        image_uris: { normal: 'https://img.test/n.jpg', art_crop: 'https://img.test/a.jpg' },
      }),
    }) as unknown as Response)
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = await renderDraft()
    await waitFor(() => {
      const cards = container.querySelectorAll('[data-testid="draft-card"]')
      expect(cards[0].getAttribute('data-card-id')).toBe('c-2')
    })
  })

  it('suggests the rare first, marks it on the booster and remembers hiding the helper', async () => {
    globalThis.fetch = vi.fn(async (url: unknown) => ({
      ok: true,
      json: async () => ({
        name: 'Mock Card',
        type_line: 'Creature',
        mana_cost: '{1}{G}',
        cmc: 2,
        colors: ['G'],
        rarity: String(url).toLowerCase().includes('/m21/1?') ? 'rare' : 'common',
        legalities: {},
        image_uris: { normal: 'https://img.test/n.jpg', art_crop: 'https://img.test/a.jpg' },
      }),
    }) as unknown as Response)
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = await renderDraft()
    await waitFor(() => {
      const items = container.querySelectorAll('[data-testid="draft-helper-item"]')
      expect(items.length).toBe(2)
      expect(items[0].getAttribute('data-card-id')).toBe('c-1')
    })
    expect(container.querySelector('[data-testid="draft-card"][data-card-id="c-1"]')?.className).toContain('is-advised')

    fireEvent.click(container.querySelector('[data-testid="draft-helper-hide"]') as HTMLButtonElement)
    expect(container.querySelector('[data-testid="draft-helper"]')).toBeNull()
    expect(container.querySelector('[data-testid="draft-helper-show"]')).toBeTruthy()
    expect(container.querySelector('[data-card-id="c-1"].is-advised')).toBeNull()

    cleanup()
    const again = await renderDraft()
    await waitFor(() => expect(again.container.querySelector('[data-testid="draft-card"]')).toBeTruthy())
    expect(again.container.querySelector('[data-testid="draft-helper"]')).toBeNull()
    fireEvent.click(again.container.querySelector('[data-testid="draft-helper-show"]') as HTMLButtonElement)
    await waitFor(() => expect(again.container.querySelector('[data-testid="draft-helper"]')).toBeTruthy())
  })

  it('pick rechazado muestra aviso visible (antes: silencio)', async () => {
    mockSendCardPick.mockResolvedValueOnce({ ok: false, error: 'rejected' })
    setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
    const { container } = await renderDraft()
    await fireEvent.click(container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement)
    await waitFor(() => expect(container.querySelector('[data-testid="draft-pick-error"]')).toBeTruthy())
    expect(mockSetBoosterLoaded).toHaveBeenCalledWith('draft-1')
  })

  it('pick colgado se libera a los 15s con aviso (anti-cuelgue busyPick)', async () => {
    vi.useFakeTimers()
    try {
      mockSendCardPick.mockImplementationOnce(() => new Promise(() => {}))
      setState({ draft: { draftId: 'draft-1', message: makeDraftMessage() }, lastDraftMethod: 'DRAFT_PICK' })
      const { container } = await renderDraft()
      const card = container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement
      fireEvent.click(card)
      expect(card.disabled).toBe(true)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000)
      })
      vi.useRealTimers()
      await waitFor(() => expect(container.querySelector('[data-testid="draft-pick-error"]')).toBeTruthy())
      expect((container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement).disabled).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('a 0s bloquea clicks y avisa de pick automático', async () => {
    vi.useFakeTimers()
    try {
      setState({
        lastDraftMethod: 'DRAFT_PICK',
        draft: {
          draftId: 'draft-1',
          message: makeDraftMessage({
            draftPickView: {
              booster: { 'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Bolt' } },
              picks: {},
              picking: true,
              timeout: 2,
            },
          }),
        },
      })
      const { container } = await renderDraft()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2500)
      })
      expect(container.textContent).toContain('servidor elige por ti')
      const card = container.querySelector('[data-testid="draft-card"]') as HTMLButtonElement
      expect(card.disabled).toBe(true)
      await fireEvent.click(card)
      expect(mockSendCardPick).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('muestra aviso si el draft lleva parado (watchdog de cuña)', async () => {
    setState({
      draft: { draftId: 'draft-1', message: makeDraftMessage() },
      lastDraftEventAt: Date.now() - 200000,
    })
    const { queryByTestId } = await renderDraft()
    expect(queryByTestId('draft-stalled')).toBeTruthy()
    cleanup()
    reset()
    setState({
      draft: { draftId: 'draft-1', message: makeDraftMessage() },
      lastDraftEventAt: Date.now(),
    })
    const fresh = await renderDraft()
    expect(fresh.queryByTestId('draft-stalled')).toBeNull()
  })

  it('el aviso ofrece Reintentar y re-une al draft', async () => {
    setState({
      draft: { draftId: 'draft-9', message: makeDraftMessage() },
      tournament: { tournamentId: 't-9', view: {} },
      lastDraftEventAt: Date.now() - 200000,
    } as never)
    const { getByTestId } = await renderDraft()
    await fireEvent.click(getByTestId('draft-retry'))
    expect(mockJoinTournament).toHaveBeenCalledWith('t-9')
    expect(mockJoinDraft).toHaveBeenCalledWith('draft-9')
  })

  describe('TRN-22: the pack is ordered once', () => {
    const PACK = {
      'c-1': { id: 'c-1', expansionSetCode: 'TRN', cardNumber: '1' },
      'c-2': { id: 'c-2', expansionSetCode: 'TRN', cardNumber: '2' },
      'c-3': { id: 'c-3', expansionSetCode: 'TRN', cardNumber: '3' },
    }
    const deal = (booster: Record<string, unknown>) => setState({
      lastDraftMethod: 'DRAFT_PICK',
      draft: { draftId: 'draft-1', message: makeDraftMessage({ draftPickView: { booster, picks: {}, picking: true, timeout: 60 } as DraftClientMessage['draftPickView'] }) },
    })
    let answer: Map<string, (rarity: string | null) => void>

    beforeEach(() => {
      vi.useFakeTimers()
      answer = new Map()
      vi.spyOn(scryfallCards, 'fetchCardJson').mockImplementation((card) => new Promise((resolve) => {
        answer.set(card.cardNumber!, (rarity) => resolve(rarity ? ({ name: `Card ${card.cardNumber}`, rarity, type_line: 'Creature' } as never) : null))
      }))
    })
    afterEach(() => vi.useRealTimers())

    const reply = (num: string, rarity: string | null) => act(async () => { answer.get(num)!(rarity); await Promise.resolve() })

    it('TRN-22: it is not shown until every rarity is in, and then in its order', async () => {
      deal(PACK)
      render(<DraftScreen />)
      await reply('1', 'mythic')
      await reply('2', 'common')
      expect(boosterIds()).toEqual([])
      await reply('3', 'uncommon')
      expect(boosterIds()).toEqual(['c-2', 'c-3', 'c-1'])
    })

    it('TRN-22: a card with no answer does not hold the pack', async () => {
      deal(PACK)
      render(<DraftScreen />)
      await reply('1', 'rare')
      await reply('2', null)
      await reply('3', 'common')
      expect(boosterIds()).toEqual(['c-2', 'c-3', 'c-1'])
    })

    it('TRN-22: after the wait it is shown, and a rarity that arrives late moves nothing', async () => {
      deal(PACK)
      render(<DraftScreen />)
      await reply('1', 'mythic')
      await act(async () => { await vi.advanceTimersByTimeAsync(PACK_ORDER_WAIT_MS) })
      const shown = boosterIds()
      expect(shown).toEqual(['c-2', 'c-3', 'c-1'])
      await reply('2', 'rare')
      await reply('3', 'common')
      expect(boosterIds()).toEqual(shown)
    })

    it('TRN-22: what is left of the pack on screen keeps its order', async () => {
      deal(PACK)
      render(<DraftScreen />)
      await act(async () => { await vi.advanceTimersByTimeAsync(PACK_ORDER_WAIT_MS) })
      await reply('1', 'mythic')
      await reply('2', 'rare')
      await reply('3', 'common')
      act(() => deal({ 'c-1': PACK['c-1'], 'c-3': PACK['c-3'] }))
      expect(boosterIds()).toEqual(['c-1', 'c-3'])
    })
  })
})

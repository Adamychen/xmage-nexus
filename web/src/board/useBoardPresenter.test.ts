import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREVIEW_LEAVE_MS, useBoardPresenter } from './useBoardPresenter'
import type { CardView, GameView, PlayerView } from '../net/types'
import { getState, setSetting, setState } from '../state/store'
import { DEFAULT_MANA_PAYMENT } from '../state/persistence'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'

describe('useBoardPresenter preview leaving', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const card = { name: 'Lightning Bolt', manaValue: 1 } as CardView
  const rect = { left: 0, top: 0, right: 90, bottom: 126, width: 90, height: 126 } as DOMRect

  it('keeps the preview mounted in leaving phase, then clears it', () => {
    const { result } = renderHook(() => useBoardPresenter({ game: null }))

    act(() => {
      result.current.handleCardHover(card, rect)
    })
    expect(result.current.floatingCard).toBe(card)
    expect(result.current.previewLeaving).toBe(false)

    act(() => {
      result.current.handleCardHover(null)
    })
    expect(result.current.previewLeaving).toBe(true)
    expect(result.current.floatingCard).toBe(card)
    expect(result.current.anchorRect).toBe(rect)

    act(() => {
      vi.advanceTimersByTime(PREVIEW_LEAVE_MS)
    })
    expect(result.current.floatingCard).toBeNull()
    expect(result.current.anchorRect).toBeNull()
    expect(result.current.previewLeaving).toBe(false)
  })

  it('HND-3, HND-7: an own hand card has no preview in the fan, where it grows, and has one in the row', () => {
    const { result } = renderHook(() => useBoardPresenter({ game: null }))
    act(() => result.current.handleCardHover(card, rect, { fromHand: true }))
    expect(result.current.floatingCard).toBeNull()
    act(() => result.current.handleCardHover(card, rect, { fromHand: true, preview: true }))
    expect(result.current.floatingCard).toBe(card)
  })

  it('cancels leaving when hovering again before the timeout', () => {    const onCardHover = vi.fn()
    const { result } = renderHook(() => useBoardPresenter({ game: null, onCardHover }))

    act(() => {
      result.current.handleCardHover(card, rect)
    })
    act(() => {
      result.current.handleCardHover(null)
    })
    expect(result.current.previewLeaving).toBe(true)

    act(() => {
      result.current.handleCardHover(card, rect)
    })
    expect(result.current.previewLeaving).toBe(false)

    act(() => {
      vi.advanceTimersByTime(PREVIEW_LEAVE_MS)
    })
    expect(result.current.floatingCard).toBe(card)
    expect(onCardHover).not.toHaveBeenCalledWith(null)
  })

  it('does not open the floating preview for hand hovers (the card grows in place)', () => {
    const onCardHover = vi.fn()
    const { result } = renderHook(() => useBoardPresenter({ game: null, onCardHover }))

    act(() => {
      result.current.handleCardHover(card, rect)
    })
    expect(result.current.floatingCard).toBe(card)

    act(() => {
      result.current.handleCardHover(card, rect, { fromHand: true })
    })
    expect(result.current.floatingCard).toBeNull()
    expect(result.current.anchorRect).toBeNull()
    expect(onCardHover).toHaveBeenLastCalledWith(card)
  })
})

describe('useBoardPresenter clears stale hovers against the game view', () => {
  const rect = { left: 0, top: 0, right: 90, bottom: 126, width: 90, height: 126 } as DOMRect

  const permAlive = {
    id: 'perm-1', name: 'Grizzly Bears', cardTypes: ['CREATURE'],
    tapped: false, damage: 0, summoningSickness: false,
  } as unknown as CardView
  const permUpdated = {
    id: 'perm-1', name: 'Grizzly Bears', cardTypes: ['CREATURE'],
    tapped: true, damage: 2, summoningSickness: false,
  } as unknown as CardView
  const permDead = { id: 'perm-1', name: 'Grizzly Bears', cardTypes: ['CREATURE'] } as unknown as CardView
  const handCard1 = { id: 'h-1', name: 'Lightning Bolt', cardTypes: ['INSTANT'] } as unknown as CardView
  const handCard1b = {
    id: 'h-1', name: 'Lightning Bolt', cardTypes: ['INSTANT'], targets: ['perm-1'],
  } as unknown as CardView

  const me = (battlefield: Record<string, unknown> = {}, graveyard: Record<string, unknown> = {}) =>
    ({ playerId: 'p1', name: 'Me', controlled: true, battlefield, graveyard }) as unknown as PlayerView

  const makeGame = (players: PlayerView[] = [], extra: Record<string, unknown> = {}) =>
    ({ players, ...extra }) as unknown as GameView

  it('clears the preview when the hovered battlefield permanent dies', () => {
    const onCardHover = vi.fn()
    const { result, rerender } = renderHook(
      ({ game }) => useBoardPresenter({ game, onCardHover }),
      { initialProps: { game: makeGame([me({ 'perm-1': permAlive })]) } },
    )

    act(() => {
      result.current.handleCardHover(permAlive, rect)
    })
    expect(result.current.floatingCard).toBe(permAlive)

    // La criatura muere: desaparece del campo y aterriza en el cementerio
    rerender({ game: makeGame([me({}, { 'perm-1': permDead })]) })
    expect(result.current.floatingCard).toBeNull()
    expect(result.current.anchorRect).toBeNull()
    expect(onCardHover).toHaveBeenCalledWith(null)
  })

  it('keeps and refreshes the preview while the permanent stays on the battlefield', () => {
    const onCardHover = vi.fn()
    const { result, rerender } = renderHook(
      ({ game }) => useBoardPresenter({ game, onCardHover }),
      { initialProps: { game: makeGame([me({ 'perm-1': permAlive })]) } },
    )

    act(() => {
      result.current.handleCardHover(permAlive, rect)
    })

    // Update con la misma carta (girada, con daño): mismo id → refresco, no clear
    rerender({ game: makeGame([me({ 'perm-1': permUpdated })]) })
    expect(result.current.floatingCard).toBe(permUpdated)
    expect(result.current.anchorRect).toBe(rect)
    expect(onCardHover).not.toHaveBeenCalledWith(null)
  })

  it('keeps a hand-card hover while the card is still in hand', () => {
    const { result, rerender } = renderHook(
      ({ game }) => useBoardPresenter({ game }),
      { initialProps: { game: makeGame([], { myHand: { 'h-1': handCard1 } }) } },
    )

    act(() => {
      result.current.handleCardHover(handCard1, rect)
    })
    expect(result.current.floatingCard).toBe(handCard1)

    // Update que reenvía la mano (nuevo objeto, mismo id)
    rerender({ game: makeGame([], { myHand: { 'h-1': handCard1b } }) })
    expect(result.current.floatingCard).toBe(handCard1b)
  })

  it('clears the preview when the id exists nowhere in the game', () => {
    const { result, rerender } = renderHook(
      ({ game }) => useBoardPresenter({ game }),
      { initialProps: { game: makeGame([], { myHand: { 'h-1': handCard1 } }) } },
    )

    act(() => {
      result.current.handleCardHover(handCard1, rect)
    })
    expect(result.current.floatingCard).toBe(handCard1)

    rerender({ game: makeGame([], { myHand: {} }) })
    expect(result.current.floatingCard).toBeNull()
    expect(result.current.anchorRect).toBeNull()
  })

  it('leaves id-less cards untouched (defensive no-flicker)', () => {
    const noId = { name: 'Fixture Card' } as CardView
    const { result, rerender } = renderHook(
      ({ game }) => useBoardPresenter({ game }),
      { initialProps: { game: makeGame([me({})]) } },
    )

    act(() => {
      result.current.handleCardHover(noId, rect)
    })
    expect(result.current.floatingCard).toBe(noId)

    rerender({ game: makeGame([me({})]) })
    expect(result.current.floatingCard).toBe(noId)
  })
})

describe('useBoardPresenter handleCardClick dispatcher', () => {
  afterEach(() => {
    setState({ feedback: null })
  })

  // Reporte de usuario: pagar {2} para atacar (Propaganda-like) con 2
  // Treasure sin girar disponibles no dejaba clicarlos. Causa raíz: el
  // servidor no siempre puebla `canPlayObjects` durante el GAME_PLAY_MANA de
  // un coste para atacar, así que `playableIds` llega vacío y el dispatcher
  // no reenviaba el click (a diferencia del cliente oficial, que nunca gatea
  // el click en isPlayable — ver CardPanel.mouseClicked). Fix: durante un
  // feedback de maná (`feedback.mode === 'mana'`), cualquier permanente
  // clicado se reenvía igual, aunque no esté en playableIds.
  it('MNA-2: forwards a permanent click during mana payment even when playableIds is empty', () => {
    setState({ feedback: { mode: 'mana' } as unknown as ReturnType<typeof getState>['feedback'] })
    const onPlayableClick = vi.fn()
    const { result } = renderHook(() =>
      useBoardPresenter({ game: null, playableIds: [], onPlayableClick }),
    )

    act(() => {
      result.current.handleCardClick('treasure-1')
    })

    expect(onPlayableClick).toHaveBeenCalledWith('treasure-1')
  })

  it('MNA-2: does not forward clicks outside mana payment when the id is not playable', () => {
    setState({ feedback: null })
    const onPlayableClick = vi.fn()
    const { result } = renderHook(() =>
      useBoardPresenter({ game: null, playableIds: [], onPlayableClick }),
    )

    act(() => {
      result.current.handleCardClick('treasure-1')
    })

    expect(onPlayableClick).not.toHaveBeenCalled()
  })

  it('MNA-2, TGT-4: still prefers combat/target/playable dispatch over the mana fallback', () => {
    setState({ feedback: { mode: 'mana' } as unknown as ReturnType<typeof getState>['feedback'] })
    const onPlayableClick = vi.fn()
    const onTargetClick = vi.fn()
    const { result } = renderHook(() =>
      useBoardPresenter({ game: null, targetIds: ['perm-1'], onTargetClick, onPlayableClick }),
    )

    act(() => {
      result.current.handleCardClick('perm-1')
    })

    expect(onTargetClick).toHaveBeenCalledWith('perm-1')
    expect(onPlayableClick).not.toHaveBeenCalled()
  })
})

describe('useBoardPresenter clears hovers whose anchor node is gone', () => {
  const card = { name: 'Samwise Gamgee', manaValue: 2 } as CardView
  const rect = { x: 10, y: 20, left: 10, top: 20, right: 100, bottom: 146, width: 90, height: 126 } as DOMRect
  let anchor: HTMLDivElement
  let hovered: boolean

  beforeEach(() => {
    vi.useFakeTimers()
    anchor = document.createElement('div')
    document.body.appendChild(anchor)
    hovered = true
    anchor.getBoundingClientRect = () => rect
    const nativeMatches = anchor.matches.bind(anchor)
    anchor.matches = ((sel: string) => (sel === ':hover' ? hovered && anchor.isConnected : nativeMatches(sel))) as typeof anchor.matches
    const nativeQsa = document.querySelectorAll.bind(document)
    vi.spyOn(document, 'querySelectorAll').mockImplementation(((sel: string) =>
      sel === ':hover' ? ([anchor] as unknown as NodeListOf<Element>) : nativeQsa(sel)) as typeof document.querySelectorAll)
  })

  afterEach(() => {
    anchor.remove()
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('starts leaving when the hovered slot is detached without mouseleave', () => {
    const { result } = renderHook(() => useBoardPresenter({ game: null }))
    act(() => {
      result.current.handleCardHover(card, rect)
    })
    anchor.remove()
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(result.current.previewLeaving).toBe(true)
    act(() => {
      vi.advanceTimersByTime(PREVIEW_LEAVE_MS)
    })
    expect(result.current.floatingCard).toBeNull()
  })

  it('keeps the preview while the anchor stays under the pointer', () => {
    const { result } = renderHook(() => useBoardPresenter({ game: null }))
    act(() => {
      result.current.handleCardHover(card, rect)
    })
    act(() => {
      anchor.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(result.current.previewLeaving).toBe(false)
    expect(result.current.floatingCard).toBe(card)
  })

  it('ignores hovers that did not come from the pointer (no anchor)', () => {
    hovered = false
    vi.spyOn(document, 'querySelectorAll').mockReturnValue([] as unknown as NodeListOf<Element>)
    const { result } = renderHook(() => useBoardPresenter({ game: null }))
    act(() => {
      result.current.handleCardHover(card, rect)
    })
    act(() => {
      document.body.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    })
    expect(result.current.floatingCard).toBe(card)
    expect(result.current.previewLeaving).toBe(false)
  })
})

describe('useBoardPresenter mana preview', () => {
  const rect = { left: 0, top: 0, width: 90, height: 126 } as DOMRect
  const card = makeCard({ id: 'h1', name: 'Knight', cardTypes: ['CREATURE'], manaCostLeftStr: ['{W}'] })
  const game = (hand: Record<string, CardView> = { h1: card }) =>
    makeGameView({
      players: [
        makePlayer({
          playerId: 'p1', name: 'Me', controlled: true, isActive: true,
          battlefield: { l1: makePermanent({ name: 'Plains', cardTypes: ['LAND'], rules: ['{T}: Add {W}.'] }) },
        }),
      ],
      myHand: hand,
      canPlayObjects: { objects: { h1: { basicCastAbilities: [{ id: 'a', value: 'Cast Knight' }] } } },
    })

  afterEach(() => {
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT })
    setState({ manaPreview: [] })
  })

  it('MNA-15: marks the sources while the pointer is on the card of the hand, and only then', () => {
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: true })
    const { result, rerender, unmount } = renderHook(({ g }) => useBoardPresenter({ game: g }), { initialProps: { g: game() } })
    act(() => result.current.handleCardHover(card, rect))
    expect(getState().manaPreview, 'a hover that is not of the own hand').toEqual([])
    act(() => result.current.handleCardHover(card, rect, { fromHand: true }))
    expect(getState().manaPreview).toEqual(['l1'])
    act(() => result.current.handleCardHover(null))
    expect(getState().manaPreview, 'the pointer left').toEqual([])
    act(() => result.current.handleCardHover(card, rect, { fromHand: true }))
    rerender({ g: game({}) })
    expect(getState().manaPreview, 'the card left the hand under the pointer').toEqual([])
    rerender({ g: game() })
    expect(getState().manaPreview).toEqual(['l1'])
    unmount()
    expect(getState().manaPreview, 'the board is gone').toEqual([])
  })

  it('MNA-15: marks nothing when the player pays by hand', () => {
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: false })
    const { result } = renderHook(() => useBoardPresenter({ game: game() }))
    act(() => result.current.handleCardHover(card, rect, { fromHand: true }))
    expect(getState().manaPreview).toEqual([])
  })
})

describe('useBoardPresenter chosen targets', () => {
  it('TGT-3: a click on a chosen target goes back to the server, which no longer offers it', () => {
    const onTargetClick = vi.fn()
    const onPlayableClick = vi.fn()
    const { result } = renderHook(() => useBoardPresenter({
      game: null, targetIds: ['b'], chosenTargetIds: ['a'], playableIds: ['a'], onTargetClick, onPlayableClick,
    }))
    act(() => result.current.handleCardClick('a'))
    expect(onTargetClick).toHaveBeenCalledExactlyOnceWith('a')
    expect(onPlayableClick).not.toHaveBeenCalled()
  })
})

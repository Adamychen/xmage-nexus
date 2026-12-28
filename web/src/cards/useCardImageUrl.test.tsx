import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CardView } from '../net/types'
import { resetCardImageCache } from './cardImages'
import { resetCustomCardArtCache, setCustomCardArtDataUrl } from './customCardArt'
import { useCardImageUrl } from './useCardImageUrl'

const pending = new Map<string, Array<(url: string | null) => void>>()
const resolveAll = (name: string, url: string | null) => (pending.get(name) ?? []).forEach((resolve) => resolve(url))

vi.mock('./cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./cardImages')>()),
  awaitImageUrl: vi.fn((card: CardView) => new Promise<string | null>((resolve) => {
    pending.set(card.name, [...(pending.get(card.name) ?? []), resolve])
  })),
}))

const card = (name: string, extra: Partial<CardView> = {}): CardView =>
  ({ name, manaValue: 0, expansionSetCode: 'M10', cardNumber: name === 'Bolt' ? '146' : '147', ...extra }) as CardView

describe('useCardImageUrl', () => {
  beforeEach(() => {
    resetCardImageCache()
    resetCustomCardArtCache()
    pending.clear()
  })

  it('resolves the image for the card key', async () => {
    const { result } = renderHook(() => useCardImageUrl(card('Bolt')))
    expect(result.current).toBeNull()
    await act(async () => resolveAll('Bolt', 'https://img.test/bolt.jpg'))
    expect(result.current).toBe('https://img.test/bolt.jpg')
  })

  it('never shows the previous card image while the next one loads', async () => {
    const { result, rerender } = renderHook(({ c }) => useCardImageUrl(c), { initialProps: { c: card('Bolt') } })
    await act(async () => resolveAll('Bolt', 'https://img.test/bolt.jpg'))
    expect(result.current).toBe('https://img.test/bolt.jpg')

    rerender({ c: card('Shock') })
    expect(result.current).toBeNull()
    await act(async () => resolveAll('Shock', 'https://img.test/shock.jpg'))
    expect(result.current).toBe('https://img.test/shock.jpg')
  })

  it('reloads when only the token variant differs (imageNumber)', async () => {
    const token = (imageNumber: number) =>
      card(`Treasure${imageNumber}`, { isToken: true, imageFileName: 'Treasure', imageNumber, expansionSetCode: 'XLN', cardNumber: '' })
    const { result, rerender } = renderHook(({ c }) => useCardImageUrl(c), { initialProps: { c: token(1) } })
    await act(async () => resolveAll('Treasure1', 'https://img.test/t1.jpg'))
    expect(result.current).toBe('https://img.test/t1.jpg')
    rerender({ c: token(2) })
    expect(result.current).toBeNull()
  })

  it('CRD-11: a card still on screen without art is asked for again, one that left is not', async () => {
    vi.useFakeTimers()
    try {
      const { result, unmount } = renderHook(() => useCardImageUrl(card('Bolt')))
      await act(async () => resolveAll('Bolt', null))
      expect(result.current).toBeNull()
      await act(async () => vi.advanceTimersByTimeAsync(30_000))
      expect(pending.get('Bolt')).toHaveLength(2)
      await act(async () => resolveAll('Bolt', 'https://img.test/bolt.jpg'))
      expect(result.current).toBe('https://img.test/bolt.jpg')

      const gone = renderHook(() => useCardImageUrl(card('Shock')))
      await act(async () => resolveAll('Shock', null))
      gone.unmount()
      await act(async () => vi.advanceTimersByTimeAsync(60_000))
      expect(pending.get('Shock')).toHaveLength(1)
      unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns null when disabled (face-down cards)', () => {
    const { result } = renderHook(() => useCardImageUrl(card('Bolt'), false))
    expect(result.current).toBeNull()
  })

  it('gives the board and the stack the same URL for the same card', async () => {
    const board = renderHook(() => useCardImageUrl(card('Bolt')))
    const stack = renderHook(() => useCardImageUrl(card('Bolt')))
    await act(async () => resolveAll('Bolt', 'https://cards.scryfall.io/normal/front/a/b/bolt.jpg'))
    expect(stack.result.current).toBe(board.result.current)
    expect(board.result.current).toContain('/normal/')
  })

  it('prefers the custom art uploaded by the user and falls back when it is removed', async () => {
    setCustomCardArtDataUrl('Bolt', 'data:image/jpeg;base64,CUSTOM')
    const { result } = renderHook(() => useCardImageUrl(card('Bolt')))
    expect(result.current).toBe('data:image/jpeg;base64,CUSTOM')

    setCustomCardArtDataUrl('Bolt', null)
    await act(async () => resolveAll('Bolt', 'https://img.test/bolt.jpg'))
    expect(result.current).toBe('https://img.test/bolt.jpg')
  })

  it('never uses the custom art of face-down cards', () => {
    setCustomCardArtDataUrl('Bolt', 'data:image/jpeg;base64,CUSTOM')
    const { result } = renderHook(() => useCardImageUrl(card('Bolt', { faceDown: true })))
    expect(result.current).toBeNull()
  })
})

import { useEffect } from 'react'
import type { CardView, DeckJson, GameView } from '../net/types'
import { getCardLanguage } from '../i18n'
import { useStore } from '../state/store'
import { cardKey, peekImageUrl, preloadArt, printingOfKey, screenArtIdle } from './cardImages'
import { ensureCustomCardArt } from './customCardArt'
import { primeCardsByPrinting } from './scryfallCards'

/** Lets the opening hand ask for its own art first. */
const START_AFTER_MS = 1000
const WORKERS = 3
const BATCH_TIMEOUT_MS = 10_000
/** Images brought to a phone or tablet that does not say how it is connected: about 0.5 MB. */
const HANDHELD_IMAGES = 10

interface Connection {
  saveData?: boolean
  type?: string
}

function connection(): Connection | undefined {
  return (navigator as Navigator & { connection?: Connection }).connection
}

/** The browser was told to spend as little data as it can. */
export function savesData(): boolean {
  return connection()?.saveData === true
}

/**
 * CRD-13: how many images of the deck may be downloaded ahead of time on this connection. Only
 * browsers on Android say whether it is Wi-Fi or mobile data; Safari never does, and on a computer
 * nobody does.
 */
export function imageAllowance(): number {
  if (savesData()) return 0
  const type = connection()?.type
  if (type === 'cellular') return 0
  if (type === 'wifi' || type === 'ethernet') return Infinity
  return window.matchMedia?.('(pointer: coarse)').matches ? HANDHELD_IMAGES : Infinity
}

const faceName = (name: string): string => name.split(' // ')[0].trim().toLowerCase()

/**
 * Whether `deck` is the one this game is played with: a draft or a sealed game leaves the last
 * constructed deck in the store. Half the hand is enough, because a hand can hold cards that are not
 * from the deck.
 */
export function deckIsInPlay(deck: DeckJson | null, game: GameView | null): boolean {
  if (!deck || !game?.players?.some((p) => p.controlled)) return false
  const hand = Object.values(game.myHand ?? {})
  if (hand.length === 0) return false
  const names = new Set([...deck.cards, ...(deck.sideboard ?? []), ...(deck.commanders ?? [])].map((c) => faceName(c.cardName)))
  return hand.filter((c) => names.has(faceName(c.name ?? ''))).length * 2 >= hand.length
}

/**
 * CRD-13: art keys of the cards a deck can draw, as the game will ask for them, the ones with most
 * copies first: the player's art preference applies, and a card with an uploaded image, or with no
 * printing written, has none.
 */
async function artKeysOf(deck: DeckJson): Promise<string[]> {
  const entries = [...(deck.commanders ?? []), ...deck.cards].sort((a, b) => b.amount - a.amount)
  const keys = await Promise.all(entries.map(async (entry) => {
    if (await ensureCustomCardArt(entry.cardName)) return null
    const key = cardKey({ name: entry.cardName, expansionSetCode: entry.setCode, cardNumber: entry.cardNumber } as CardView)
    return key && printingOfKey(key) ? key : null
  }))
  return [...new Set(keys.filter((key): key is string => key !== null))]
}

/**
 * CRD-13: brings the art of the player's own deck in the background, so a draw shows it at once: the
 * addresses of every card, and as many images as the connection allows.
 */
export async function preloadDeckArt(deck: DeckJson, signal?: AbortSignal): Promise<void> {
  if (savesData()) return
  const keys = await artKeysOf(deck)
  await screenArtIdle()
  if (signal?.aborted) return
  await primeCardsByPrinting(keys.map((key) => printingOfKey(key)!), { lang: getCardLanguage(), timeoutMs: BATCH_TIMEOUT_MS, signal }).catch(() => {})
  const wanted = keys.filter((key) => !peekImageUrl(key))
  let started = 0
  await Promise.all(Array.from({ length: WORKERS }, async () => {
    while (wanted.length > 0 && !signal?.aborted && started < imageAllowance()) {
      started++
      await preloadArt(wanted.shift()!, signal)
    }
  }))
}

/** Preloads the deck once the opening hand is in view, and stops when the game is left. */
export function useDeckPreload(): void {
  const gameId = useStore((s) => s.gameId)
  const deck = useStore((s) => s.myDeck)
  const inPlay = useStore((s) => deckIsInPlay(s.myDeck, s.game))
  useEffect(() => {
    if (!gameId || !deck || !inPlay) return
    const leave = new AbortController()
    const start = setTimeout(() => void preloadDeckArt(deck, leave.signal), START_AFTER_MS)
    return () => {
      clearTimeout(start)
      leave.abort()
    }
  }, [gameId, deck, inPlay])
}

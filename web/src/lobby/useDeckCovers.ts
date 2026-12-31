import { useCallback, useEffect, useState } from 'react'
import type { CardRef } from '../cards/scryfallCards'
import { getDeckStorage } from '../decks/storage'

export function useDeckCovers(): (deckName: string | null) => CardRef | null {
  const [covers, setCovers] = useState<ReadonlyMap<string, CardRef>>(() => new Map())

  useEffect(() => {
    let alive = true
    getDeckStorage().list().then((decks) => {
      if (!alive) return
      setCovers(new Map(decks.flatMap((deck) => {
        const cover = deck.coverCard ?? deck.cards[0]
        return cover ? [[deck.name, cover] as const] : []
      })))
    }, () => undefined)
    return () => {
      alive = false
    }
  }, [])

  return useCallback((deckName) => (deckName ? covers.get(deckName) ?? null : null), [covers])
}

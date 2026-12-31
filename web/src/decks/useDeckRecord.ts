import { useEffect, useState } from 'react'
import { matchHistoryStore, type MatchResult } from '../system/matchHistory'

export interface DeckRecord {
  wins: number
  losses: number
  winRate: number
  recent: MatchResult[]
}

const RECENT_GAMES = 10

export function useDeckRecord(deckName: string): DeckRecord | null {
  const [results, setResults] = useState<Map<string, MatchResult[]>>(() => new Map())

  useEffect(() => {
    let alive = true
    matchHistoryStore.list().then((records) => {
      if (!alive) return
      const byDeck = new Map<string, MatchResult[]>()
      for (const record of records) {
        if (record.deckName) byDeck.set(record.deckName, [...(byDeck.get(record.deckName) ?? []), record.result])
      }
      setResults(byDeck)
    }, () => undefined)
    return () => {
      alive = false
    }
  }, [])

  const list = results.get(deckName)
  if (!list || list.length === 0) return null
  const wins = list.filter((r) => r === 'win').length
  return {
    wins,
    losses: list.length - wins,
    winRate: Math.round((wins / list.length) * 100),
    recent: list.slice(0, RECENT_GAMES).reverse(),
  }
}

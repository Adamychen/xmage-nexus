import type { DeckJson, GameView, TableView } from '../net/types'
import { loadPlayedGames, savePlayedGames, withPlayedGame, type PlayedGame } from './persistence'
import { getState } from './state'

interface PlayedAt {
  table: TableView | undefined
  seated: DeckJson | undefined
}

function playedAt(gameId: string, game: GameView | null): PlayedAt {
  const { lobby, matches, seatedDecks } = getState()
  const tables = lobby?.tables ?? []
  const entry = matches[gameId]
  const ids = [entry?.tableId, entry?.parentTableId].filter((id) => !!id)
  let table = tables.find((t) => t.games?.includes(gameId)) ?? tables.find((t) => ids.includes(t.tableId))
  if (!table && ids.length === 0) {
    const me = game?.players?.find((p) => p.controlled)
    const mine = me ? tables.filter((t) => t.seats?.some((seat) => seat.playerName === me.name)) : []
    if (mine.length === 1) table = mine[0]
  }
  const seatedAt = [...ids, table?.tableId].find((id) => !!id && !!seatedDecks[id])
  return { table, seated: seatedAt ? seatedDecks[seatedAt] : undefined }
}

/** Keeps the deck and the format of a game that starts, for its record in the history. A start the
 *  server repeats after a reload adds what was missing and drops nothing. Returns the deck of its table. */
export function rememberGameStart(gameId: string, game: GameView, otherwise: DeckJson | null = null): DeckJson | undefined {
  if (!game.players?.some((p) => p.controlled)) return undefined
  const { table, seated } = playedAt(gameId, game)
  const games = loadPlayedGames()
  savePlayedGames(withPlayedGame(games, gameId, {
    deckName: seated?.name ?? games[gameId]?.deckName ?? otherwise?.name ?? null,
    format: table?.deckType || games[gameId]?.format || null,
  }))
  return seated
}

export function playedGame(gameId: string, game: GameView | null): PlayedGame {
  const kept = loadPlayedGames()[gameId]
  if (kept?.deckName && kept.format) return kept
  const { table, seated } = playedAt(gameId, game)
  return {
    deckName: kept?.deckName ?? seated?.name ?? null,
    format: kept?.format ?? (table?.deckType || null),
  }
}

export function forgetPlayedGame(gameId: string): void {
  const { [gameId]: gone, ...rest } = loadPlayedGames()
  if (gone) savePlayedGames(rest)
}

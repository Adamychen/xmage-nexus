import type { CardView, GameView, PermanentView } from '../net/types'

export interface GrandRank {
  legendary: boolean
  mythic: boolean
}

export interface GrandEntry extends GrandRank {
  /** Milliseconds, at normal speed. */
  rise: number
  hold: number
  drop: number
}

/** From the landing to the card at rest in its place. */
export const ENTRANCE_SETTLE_MS = 180

/** A card that rose to the centre of the screen, showed itself and fell on the table. */
function entranceOf({ legendary, mythic }: GrandRank): GrandEntry {
  return { legendary, mythic, rise: mythic ? 340 : 300, hold: mythic && legendary ? 820 : mythic ? 620 : 600, drop: mythic ? 170 : 200 }
}

export function entranceLandingMs(entry: GrandEntry): number {
  return entry.rise + entry.hold + entry.drop
}

export function entranceMs(entry: GrandEntry): number {
  return entranceLandingMs(entry) + ENTRANCE_SETTLE_MS
}

const PERMANENT = ['CREATURE', 'ARTIFACT', 'ENCHANTMENT', 'PLANESWALKER', 'BATTLE']
const PRIMED_MS = 1500

const upper = (values: readonly unknown[] | undefined) => (values ?? []).map((v) => String(v).toUpperCase())

/** Whether a card is of the kind that makes an entrance: a legendary or mythic permanent, never a land, a token or a hidden card. */
export function grandRank(card: CardView | PermanentView): GrandRank | null {
  const types = upper(card.cardTypes)
  if (card.faceDown === true || (card as { isToken?: boolean }).isToken === true) return null
  if (types.includes('LAND') || !types.some((t) => PERMANENT.includes(t))) return null
  const legendary = upper(card.superTypes).includes('LEGENDARY')
  const mythic = String(card.rarity ?? '').toUpperCase() === 'MYTHIC'
  return legendary || mythic ? { legendary, mythic } : null
}

/** What the card is called for short: its name up to the title, on its front face. */
export function entranceName(name: string): string {
  return name.split(' // ')[0]!.split(',')[0]!.trim()
}

let seen = new Set<string>()
let plan: { game: GameView; id: string; name: string; entry: GrandEntry; until: number } | null = null

const importance = (card: PermanentView, rank: GrandRank) => (rank.mythic ? 200 : 0) + (rank.legendary ? 100 : 0) + (card.manaValue ?? 0)

/**
 * FX-20: decides which card of this update makes an entrance. Read as the update renders, so the
 * slot that mounts and the engine that compares the views start the same flight; reading the same
 * update again changes nothing.
 */
export function primeGrandEntries(prevGame: GameView | null | undefined, nextGame: GameView | null | undefined): void {
  if (!prevGame || !nextGame || plan?.game === nextGame) return
  const before = new Set((prevGame.players ?? []).flatMap((p) => Object.keys(p.battlefield ?? {})))
  let best: { card: PermanentView; id: string; rank: GrandRank } | null = null
  for (const player of nextGame.players ?? []) {
    for (const [id, card] of Object.entries(player.battlefield ?? {})) {
      if (before.has(id)) continue
      if (plan?.id === id) plan = null
      const rank = grandRank(card)
      if (!rank || seen.has(card.name ?? id)) continue
      if (!best || importance(card, rank) > importance(best.card, best.rank)) best = { card, id, rank }
    }
  }
  if (!best) return
  const name = best.card.name ?? best.id
  seen.add(name)
  plan = { game: nextGame, id: best.id, name, entry: entranceOf(best.rank), until: Date.now() + PRIMED_MS }
}

export function grandEntryOf(id: string): GrandEntry | null {
  return plan?.id === id && Date.now() < plan.until ? plan.entry : null
}

/** Whether the spell called `name` makes its entrance in this update; by name, because the permanent has an id of its own. */
export function isGrandName(name: string | undefined, game: GameView): boolean {
  return plan?.game === game && entranceName(plan.name) === entranceName(name ?? '')
}

export function clearGrandEntries(): void {
  seen = new Set()
  plan = null
}

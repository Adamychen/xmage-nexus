import type { CardView, GameView, PlayableObjectRecord, PlayableObjectStats } from '../net/types'
import { stripTags } from '../utils/textRefs'

const MANA_ABILITY_RE = /:\s*Add\s+(\{|one |two |three |an |x )/i

/** How the engine words "this can be used in this step and in no other" (`IsStepCondition`, `ForecastAbility`). */
const ONLY_DURING_STEP: Record<string, RegExp> = {
  UPKEEP: /only during (?:your|any|their|the|each) upkeep/,
  DRAW: /only during (?:your|any|their|the|each) draw step/,
}

function nonManaAbilities(stats: PlayableObjectStats | undefined): PlayableObjectRecord[] {
  return (stats?.other ?? []).filter((a) => !MANA_ABILITY_RE.test(a.value))
}

function hasNonManaAction(stats: PlayableObjectStats | undefined): boolean {
  if (!stats) return false
  return (stats.basicPlayAbilities?.length ?? 0) > 0
    || (stats.basicCastAbilities?.length ?? 0) > 0
    || nonManaAbilities(stats).length > 0
}

export function meaningfulPlayables(game: GameView): string[] {
  const ids: string[] = []
  for (const [id, stats] of Object.entries(game.canPlayObjects?.objects ?? {})) {
    if (hasNonManaAction(stats)) ids.push(id)
  }
  return ids
}

function plain(text: string): string {
  return stripTags(text.replace(/<br\s*\/?>/gi, ' ')).replace(/\s+/g, ' ').trim().toLowerCase()
}

/** The rules of a playable object, wherever it is: an opponent's permanent counts ("any player may activate"). */
function rulesOf(game: GameView, id: string): string[] {
  const zones: unknown[] = [game.myHand, game.stack]
  const loose: unknown[] = []
  for (const p of game.players ?? []) {
    zones.push(p.battlefield, p.graveyard, p.exile)
    loose.push(p.topCard, ...(Array.isArray(p.commandList) ? p.commandList : []))
  }
  for (const z of [...(game.exiles ?? []), ...(game.revealed ?? []), ...(game.lookedAt ?? []), ...(game.companion ?? [])]) zones.push(z?.cards)
  const card = zones.map((z) => (z as Record<string, CardView> | null | undefined)?.[id]).find(Boolean)
    ?? (loose as (CardView | null)[]).find((c) => c?.id === id)
  return (card?.rules ?? []).map((r) => plain(String(r ?? '')))
}

/**
 * The server cuts an ability's text at 50 characters (`PlayableObjectStats`), before the
 * "Activate only during…" that closes it, so the whole text is read from the card's rules.
 * `{this}` is the card's name there in some views and stays as written in others.
 */
function isRuleOf(value: string, rule: string): boolean {
  const cut = value.replace(/\.\.\.$/, '').replace(/(?:<[^<>]*|\{[^{}]*)$/, '')
  let from = 0
  for (const [i, piece] of plain(cut).split('{this}').entries()) {
    const at = rule.indexOf(piece, from)
    if (at < 0 || (i === 0 && at > 0)) return false
    from = at + piece.length
  }
  return true
}

/** What can be played now and in no other step of the turn: forecast, "Activate only during your upkeep"… */
export function stepOnlyPlayables(game: GameView): string[] {
  const onlyNow = ONLY_DURING_STEP[game.step ?? '']
  if (!onlyNow) return []
  return Object.entries(game.canPlayObjects?.objects ?? {}).filter(([id, stats]) => {
    const rules = rulesOf(game, id)
    const limited = rules.filter((r) => onlyNow.test(r))
    if ((stats.basicCastAbilities?.length ?? 0) > 0 && limited.some((r) => r.startsWith('cast '))) return true
    return nonManaAbilities(stats).some(({ value }) => {
      if (onlyNow.test(plain(value))) return true
      // An ability that is none of the card's rules cannot be ruled out: keep the window.
      const own = rules.filter((r) => isRuleOf(value, r))
      return own.length > 0 ? own.some((r) => onlyNow.test(r)) : limited.length > 0
    })
  }).map(([id]) => id)
}

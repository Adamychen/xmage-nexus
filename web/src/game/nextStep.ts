import type { GameView } from '../net/types'
import type { TranslationSchema } from '../i18n/types'
import { LADDER, ladderIndex, type LadderGlyph } from './ladderSteps'

export interface Destination {
  labelKey: keyof TranslationSchema['game']
  glyph: LadderGlyph | null
}

const DRAW: Destination = { labelKey: 'go_draw', glyph: 'draw' }
const MAIN1: Destination = { labelKey: 'go_main1', glyph: 'main1' }
const COMBAT: Destination = { labelKey: 'go_combat', glyph: 'combat' }
const ATTACKERS: Destination = { labelKey: 'go_attackers', glyph: 'attackers' }
const BLOCKERS: Destination = { labelKey: 'go_blockers', glyph: 'blockers' }
const DAMAGE: Destination = { labelKey: 'go_damage', glyph: 'damage' }
const REGULAR_DAMAGE: Destination = { labelKey: 'go_regular_damage', glyph: 'damage' }
const END_COMBAT: Destination = { labelKey: 'go_end_combat', glyph: 'endCombat' }
const MAIN2: Destination = { labelKey: 'go_main2', glyph: 'main2' }
const END_TURN: Destination = { labelKey: 'go_end_turn', glyph: 'endStep' }
const UNKNOWN: Destination = { labelKey: 'go_next', glyph: null }

/** The engine skips blockers and damage when nothing is attacking (`Combat.noAttackers`). */
function hasAttackers(game: GameView): boolean {
  return (game.combat ?? []).some((group) => Object.keys(group.attackers ?? {}).length > 0)
}

/**
 * PRM-25: the step a pass leads to when every player passes, by the normal order of a turn. The
 * view carries no pending extra or skipped phase, so what it cannot tell is `go_next`.
 */
export function nextStep(game: GameView, inAdditionalPhase: boolean): Destination {
  const leavingPhase = (to: Destination) => (inAdditionalPhase ? UNKNOWN : to)
  switch (game.step) {
    // Who plays first skips the draw of turn 1 in some formats and not in others.
    case 'UPKEEP': return game.turn === 1 ? UNKNOWN : DRAW
    case 'DRAW': return leavingPhase(MAIN1)
    case 'PRECOMBAT_MAIN': return leavingPhase(COMBAT)
    case 'BEGIN_COMBAT': return ATTACKERS
    case 'DECLARE_ATTACKERS': return hasAttackers(game) ? BLOCKERS : END_COMBAT
    case 'DECLARE_BLOCKERS': return hasAttackers(game) ? DAMAGE : END_COMBAT
    case 'FIRST_COMBAT_DAMAGE': return hasAttackers(game) ? REGULAR_DAMAGE : END_COMBAT
    case 'COMBAT_DAMAGE': return END_COMBAT
    case 'END_COMBAT': return leavingPhase(MAIN2)
    case 'POSTCOMBAT_MAIN': return leavingPhase(END_TURN)
    case 'END_TURN':
    case 'CLEANUP': return leavingPhase(END_TURN)
    default: return UNKNOWN
  }
}

export interface PhaseTrack {
  turnKey: string
  index: number
  additional: boolean
}

/**
 * PRM-25: a turn whose steps go backwards is in a phase a card added, and where that one leads is
 * not known. The mark goes when the turn moves on to a later phase.
 */
export function trackPhase(prev: PhaseTrack | null, game: GameView | null, gameId: string | null): PhaseTrack | null {
  const index = ladderIndex(game?.step)
  if (!game || index < 0) return null
  const turnKey = `${gameId}|${game.turn}|${game.activePlayerId}`
  if (prev?.turnKey !== turnKey) return { turnKey, index, additional: false }
  if (prev.index === index) return prev
  const additional = index < prev.index || (prev.additional && LADDER[index].group === LADDER[prev.index].group)
  return { turnKey, index, additional }
}

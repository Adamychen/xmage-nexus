import { CUSTOM_SLEEVE_ID, isValidSleeveId } from './sleeves'
import { CUSTOM_PLAYMAT_ID, isValidPlaymatId } from './playmats'

/**
 * What a player tells the rest of the table about their own appearance (APR-6, BRD-72).
 *
 * XMage has no appearance of its own to carry, so the token travels in `userIdStr`, the one
 * free string of `UserData`. Every `PlayerView` carries that object, so each client reads the
 * token next to the avatar and the flag it already reads from there. Who puts it there depends
 * on the server (APR-6). The catalogue lives in this client, so the wire only ever names a
 * catalogue entry.
 */
export const APPEARANCE_TOKEN_PREFIX = 'nxs1'

/** The proxy drops anything longer: the token rides in every game view, for every player. */
export const APPEARANCE_TOKEN_MAX = 120

export interface AppearanceChoice {
  /** A catalogue sleeve every client ships, never `custom`; null when the player declared none. */
  sleeveId: string | null
  /** A catalogue mat every client ships, never `custom`; null when the player declared none. */
  playmatId: string | null
}

export function buildAppearanceToken(choice: AppearanceChoice): string {
  const parts: string[] = []
  const sleeve = choice.sleeveId
  if (sleeve && sleeve !== CUSTOM_SLEEVE_ID && isValidSleeveId(sleeve)) parts.push(`slv=${sleeve}`)
  const mat = choice.playmatId
  if (mat && mat !== CUSTOM_PLAYMAT_ID && isValidPlaymatId(mat)) parts.push(`mat=${mat}`)
  return parts.length > 0 ? [APPEARANCE_TOKEN_PREFIX, ...parts].join(';') : ''
}

export function parseAppearanceToken(raw: unknown): AppearanceChoice {
  const none: AppearanceChoice = { sleeveId: null, playmatId: null }
  if (typeof raw !== 'string' || raw.length > APPEARANCE_TOKEN_MAX) return none
  const [prefix, ...pairs] = raw.split(';')
  if (prefix !== APPEARANCE_TOKEN_PREFIX) return none
  let sleeveId: string | null = null
  let playmatId: string | null = null
  for (const pair of pairs) {
    const eq = pair.indexOf('=')
    if (eq < 0) continue
    const key = pair.slice(0, eq)
    const value = pair.slice(eq + 1)
    // A sleeve this build cannot draw reads as none: `custom` is an image only its owner has,
    // and an id from a newer catalogue is a name this client never shipped.
    if (key === 'slv' && value !== CUSTOM_SLEEVE_ID && isValidSleeveId(value)) sleeveId = value
    // Same for the mat, where "none" is the seat's own colour and never a gap (BRD-72).
    if (key === 'mat' && value !== CUSTOM_PLAYMAT_ID && isValidPlaymatId(value)) playmatId = value
  }
  return { sleeveId, playmatId }
}

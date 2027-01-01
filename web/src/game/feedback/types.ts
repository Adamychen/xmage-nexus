import type { TargetProgress } from './progress'
import type { AmountSplit } from './amountSplit'
import type { CardView } from '../../net/types'

export type FeedbackMode = 'boolean' | 'string' | 'uuid' | 'integer' | 'multiString' | 'mana' | 'combat'

export interface FeedbackOption {
  id: string
  label: string
  value: string
}

export interface FeedbackItem {
  id: string
  label: string
  min: number
  max: number
  defaultValue?: number
  /** The permanent the row names (`object_id` in the HTML of its name), when it names one. */
  objectId?: string
}

export interface FeedbackCard {
  id: string
  name: string
  displayName?: string
  expansionSetCode?: string
  cardNumber?: string
  manaCost?: string[]
  cardTypes?: string[]
  power?: string
  toughness?: string
  color?: { white?: boolean; blue?: boolean; black?: boolean; red?: boolean; green?: boolean } | null
  rules?: string[]
  /** Targets already chosen for the ability (`CardView.targets`), used to tell
   *  apart duplicate triggers in the order dialog. */
  targets?: string[]
  /** `AbilityView.sourceCard`: the whole card the ability comes from (last known
   *  information when it already left its zone). Only abilities carry it. */
  sourceCard?: CardView
  faceDown?: boolean
}

export type LibraryStep = 'surveil-pick' | 'scry-pick' | 'top-order' | 'bottom-order' | 'grave-order' | 'grave-order-ask'

export interface FeedbackPrompt {
  method: string
  gameId: string
  title: string
  message: string
  mode: FeedbackMode
  options: FeedbackOption[]
  min: number
  max: number
  items?: FeedbackItem[]
  /** What a GAME_GET_MULTI_AMOUNT shares out, read from the server's title and header (CMB-8). */
  split?: AmountSplit
  playerId?: string
  required?: boolean
  /** The server reads `sendPlayerBoolean(false)` here as backing out of the spell or ability
   *  being played (the desktop client's Cancel), so the prompt offers Cancel and Escape (PRM-13). */
  cancelable?: boolean
  sourceName?: string
  /** The object the prompt comes from (`object_id` in the server's source name), ringed on the board (PRM-23). */
  sourceId?: string
  chosenTargets?: string[]
  /** Zone declared by the server for the target (`options.targetZone` from
   *  `HumanPlayer.getOptions`, e.g. HAND/GRAVEYARD/EXILED/LIBRARY). The board
   *  uses it to highlight the zone the choice lives in; it can be absent. */
  targetZone?: string
  progress?: TargetProgress
  special?: boolean
  cards?: FeedbackCard[]
  /** `options.autoAnswerMessage` de un GAME_ASK: la clave de las respuestas
   *  automáticas del servidor (REQUEST_AUTO_ANSWER_TEXT_YES/NO). */
  autoAnswerKey?: string
  isMulligan?: boolean
  isMulliganLondon?: boolean
  isStartingPlayer?: boolean
  /** CMB-16: the engine is asking who the attacker just picked is attacking. */
  isDefenderPick?: boolean
  isVoting?: boolean
  isPlaneswalkerAbility?: boolean
  loyaltyDeltas?: (number | null)[]
  isTriggerOrder?: boolean
  choiceHints?: Record<string, string>
  choiceSpecial?: boolean
  choiceSearch?: boolean
  pileCards?: { pile1: FeedbackCard[]; pile2: FeedbackCard[] }
  /** Select a card" secuencial de reordenar biblioteca (Ponder/Brainstorm-like; GAME_CHOOSE_CARDS_ORDER
   *  no existe en el servidor real, ver docs/history/qa/p4-frames-log.md tanda 8). Solo se marca cuando el
   *  mensaje trae el sufijo inequívoco "(last one chosen will be topmost)" o equivalente — el mensaje
   *  genérico "Select a card" (visto en Brainstorm) no se puede distinguir con seguridad de cualquier
   *  otro GAME_TARGET de una carta, así que se queda sin marcar a propósito. */
  isLibraryOrderPick?: boolean
  libraryStep?: LibraryStep
  /** Combat declaration windows carry their direction from parse (`GAME_SELECT`
   *  with `options.possibleAttackers` vs `options.possibleBlockers`), so the UI
   *  never re-derives it from the translated title (CMB-11). Absent = blockers. */
  isDeclaringAttackers?: boolean
}

export type JsonRecord = Record<string, unknown>

/** `Modes.CHOOSE_OPTION_CANCEL_ID`: the Cancel entry the server adds itself to a mode picker. */
export const CHOOSE_OPTION_CANCEL_ID = '0125bd0c-5610-4eba-bc80-fc6d0a7b9de6'

export const METADATA_OPTION_KEYS = new Set([
  'queryType',
  'autoAnswerMessage',
  'secondMessage',
  'hintText',
  'originalId',
  'dialog',
  'specialButton',
  'canCancel',
  'targetZone',
])

export type FeedbackTextFn = (
  ns: 'game' | 'dialogs' | 'common',
  key: string,
  params?: Record<string, string | number>,
) => string

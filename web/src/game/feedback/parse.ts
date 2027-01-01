import type {
  FeedbackCard,
  FeedbackItem,
  FeedbackMode,
  FeedbackOption,
  FeedbackPrompt,
  FeedbackTextFn,
  JsonRecord,
} from './types'
import { CHOOSE_OPTION_CANCEL_ID, METADATA_OPTION_KEYS } from './types'
import {
  booleanValueOf,
  detectPlaneswalkerChoice,
  isDiscardMessage,
  isLibraryOrderPick,
  libraryChainStep,
  isLondonBottoming,
  isMulliganAsk,
  isDefenderPick,
  isStartingPlayerMessage,
  isTriggerOrderPick,
  isVotingAsk,
} from './detect'
import {
  asRecord,
  boundsFrom,
  cardOptions,
  cardSummary,
  chosenTargetsOf,
  cleanChoices,
  controlledPlayerId,
  feedbackCards,
  feedbackCardsFrom,
  multiAmountItems,
  optionEntries,
  promptSourceIdOf,
  secondMessageOf,
  splitSourceSuffix,
  splitBreakSuffix,
  stringValue,
  subMessageOf,
  targetOptions,
  targetZoneOf,
} from './record'
import { defaultText } from './text'
import { parseAmountSplit } from './amountSplit'
import { sanitizePromptText } from './promptText'
import { targetProgress } from './progress'

export function parseFeedback(
  method: string,
  objectId: string | null,
  raw: unknown,
  t: FeedbackTextFn = defaultText,
): FeedbackPrompt | null {
  const fp = parseFeedbackPrompt(method, objectId, raw, t)
  if (!fp) return fp
  const sourceId = promptSourceIdOf(asRecord(raw))
  if (sourceId) fp.sourceId = sourceId
  return fp
}

function parseFeedbackPrompt(
  method: string,
  objectId: string | null,
  raw: unknown,
  t: FeedbackTextFn,
): FeedbackPrompt | null {
  const data = asRecord(raw)
  const gameId = objectId ?? stringValue(data.gameId)
  if (!gameId) return null

  const message = stringValue(data.message) ?? stringValue(data.question) ?? t('game', 'choose_option')
  const bounds = boundsFrom(data)

  switch (method) {
    case 'GAME_SELECT': {
      // XMage usa GAME_SELECT para la prioridad (el tablero sigue interactivo y
      // pasar se hace con un booleano), PERO la declaración de atacantes y
      // bloqueadores también llega como GAME_SELECT con options.possibleAttackers
      // o options.possibleBlockers: aquí las criaturas se clican en el tablero y
      // "Confirmar" (o "Atacar con todos") responde el paso de combate.
      const options = asRecord(data.options)
      const declaringAttackers = 'possibleAttackers' in options
      if (declaringAttackers || 'possibleBlockers' in options) {
        const attacking = declaringAttackers
        const fp = prompt(
          method,
          gameId,
          attacking ? t('game', 'declare_attackers') : t('game', 'declare_blockers'),
          message,
          'combat',
          [],
          bounds,
          undefined,
          undefined,
          true,
          undefined,
          undefined,
          attacking && typeof options.specialButton === 'string',
        )
        if (attacking) fp.isDeclaringAttackers = true
        return fp
      }
      // GAME_SELECT de prioridad: sin diálogo (el tablero queda interactivo)
      return null
    }
    case 'GAME_ASK': {
      const isMulligan = isMulliganAsk(message)
      const isStartingPlayer = isStartingPlayerMessage(message)
      const isVoting = isVotingAsk(message, stringValue(data.question))
      const sourceName = secondMessageOf(data)

      const rawOpts = asRecord(data.options)
      let choices: FeedbackOption[]

      if (typeof rawOpts['UI.left.btn.text'] === 'string' || typeof rawOpts['UI.right.btn.text'] === 'string') {
        const leftLabel = stringValue(rawOpts['UI.left.btn.text']) ?? (isMulligan ? t('dialogs', 'mulligan_btn') : t('common', 'yes'))
        const rightLabel = stringValue(rawOpts['UI.right.btn.text']) ?? (isMulligan ? t('dialogs', 'mulligan_keep') : t('common', 'no'))
        choices = [
          { id: 'left', label: leftLabel, value: 'true' },
          { id: 'right', label: rightLabel, value: 'false' },
        ]
      } else {
        const options = optionEntries(data.options).filter((opt) => !METADATA_OPTION_KEYS.has(opt.id))
        choices = options.length
          ? options.map((option, index) => ({ ...option, value: booleanValueOf(option.label, index) || option.value }))
          : isMulligan
            ? [
                { id: 'keep', label: t('dialogs', 'mulligan_keep'), value: 'false' },
                { id: 'mulligan', label: t('dialogs', 'mulligan_btn'), value: 'true' },
              ]
            : [
                { id: 'yes', label: t('common', 'yes'), value: 'true' },
                { id: 'no', label: t('common', 'no'), value: 'false' },
              ]
      }

      const ask = prompt(
        method,
        gameId,
        isVoting ? t('dialogs', 'voting_title') : isMulligan ? t('dialogs', 'mulligan_title') : isStartingPlayer ? t('game', 'who_starts') : t('game', 'confirmation'),
        message,
        'boolean',
        choices,
        bounds,
        undefined,
        undefined,
        true,
        sourceName,
        undefined,
        undefined,
        undefined,
        isMulligan,
        undefined,
        isStartingPlayer,
        isVoting,
      )
      // Clave con la que HumanPlayer.chooseUse recuerda la respuesta (nombre de
      // la fuente sustituido por "{this}"): REQUEST_AUTO_ANSWER_TEXT_YES/NO.
      const autoAnswerKey = stringValue(rawOpts.autoAnswerMessage)
      if (autoAnswerKey) ask.autoAnswerKey = autoAnswerKey
      if (libraryChainStep(message) === 'grave-order-ask') ask.libraryStep = 'grave-order-ask'
      return ask
    }
    case 'GAME_TARGET': {
      const cards = feedbackCards(data)
      const isMulliganLondon = isLondonBottoming(message)
      const isStartingPlayer = isStartingPlayerMessage(message)
      const isDiscard = isDiscardMessage(message)
      const isVoting = !isStartingPlayer && isVotingAsk(message, stringValue(data.question))
      const queryType = stringValue(asRecord(data.options).queryType)
      const isTriggerOrder = !isStartingPlayer && isTriggerOrderPick(message, queryType)
      const isOrderPick = isLibraryOrderPick(message)
      const title = isStartingPlayer
        ? t('game', 'who_starts')
        : isVoting
          ? t('dialogs', 'voting_title')
          : isDiscard
            ? t('game', 'choose_discard')
            : isTriggerOrder
              ? t('game', 'trigger_title')
              : isOrderPick
                ? t('game', 'library_order_title')
                : t('game', 'choose_target')
      const chosenTargets = chosenTargetsOf(data)
      const fp = prompt(method, gameId, title, message, 'uuid', targetOptions(data, (index, id) => t('game', 'target_fallback', { index: String(index + 1), id: id.slice(0, 8) })), bounds, undefined, undefined, data.flag !== false && data.flag !== 'false', secondMessageOf(data), chosenTargets, undefined, cards, undefined, isMulliganLondon, isStartingPlayer, isVoting, undefined, undefined, isTriggerOrder, undefined, undefined, undefined, undefined, isOrderPick)
      if (isDefenderPick(message)) {
        // CMB-16: the engine asks this straight after an attacker is picked and will take nothing
        // else until it is answered, so the prompt says so in its own words.
        fp.isDefenderPick = true
        fp.title = t('game', 'choose_defender')
        fp.message = t('game', 'choose_defender_hint')
      }
      const progress = targetProgress(message, chosenTargets)
      if (progress) fp.progress = progress
      const libraryStep = libraryChainStep(message)
      if (libraryStep && cards && cards.length > 0) fp.libraryStep = libraryStep
      const targetZone = targetZoneOf(data)
      if (targetZone) fp.targetZone = targetZone
      if (fp.required === false && !stringValue(asRecord(data.options)['UI.right.btn.text'])) fp.cancelable = true
      return fp
    }
    case 'GAME_SELECT_CARDS':
    case 'GAME_SELECT_TARGETS':
    case 'GAME_CHOOSE_CARDS': {
      const cards = feedbackCards(data)
      const isDiscard = isDiscardMessage(message)
      const title = isDiscard ? t('game', 'choose_discard') : t('game', 'choose_cards')
      const { message: cardsMessage, sourceName } = messageWithSource(message, data)
      return prompt(method, gameId, title, cardsMessage, 'uuid', cardOptions(data.cardsView1 ?? cleanChoices(data.options)), bounds, undefined, undefined, true, sourceName, undefined, undefined, cards)
    }
    case 'GAME_CHOOSE_ABILITY': {
      const abilities = asRecord(raw)
      const opts = optionEntries(abilities.choices)
      const { isPW, deltas } = detectPlaneswalkerChoice(opts, message)
      const { message: abilityMessage, sourceName } = messageWithSource(stringValue(abilities.message) ?? message, abilities)
      const picker = prompt(method, gameId, isPW ? t('dialogs', 'planeswalker_title') : t('game', 'choose_ability'), abilityMessage, 'uuid', opts, bounds, undefined, undefined, true, sourceName, undefined, undefined, undefined, undefined, undefined, undefined, isPW ? undefined : undefined, deltas, isPW ? true : undefined)
      if (!opts.some((opt) => opt.id === CHOOSE_OPTION_CANCEL_ID)) picker.cancelable = true
      return picker
    }
    case 'GAME_CHOOSE_CHOICE': {
      const choice = asRecord(data.choice)
      const keyChoices = asRecord(choice.keyChoices)
      const listChoices = Array.isArray(choice.choices) ? choice.choices : []
      let choices: FeedbackOption[] = []
      if (Object.keys(keyChoices).length > 0) {
        choices = optionEntries(keyChoices)
      } else if (listChoices.length > 0) {
        choices = listChoices.map((c, i) => ({ id: String(i), label: String(c), value: String(c) }))
      }
      const sortRank = choiceSortRank(asRecord(choice.sortData))
      if (sortRank) {
        choices = [...choices].sort((a, b) => (sortRank(a) ?? Number.MAX_SAFE_INTEGER) - (sortRank(b) ?? Number.MAX_SAFE_INTEGER))
      }
      return prompt(method, gameId, t('game', 'choose_option'), stringValue(choice.message) ?? message, 'string', choices, bounds,
        undefined, undefined, choice.required !== false, subMessageOf(choice), undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        choiceHints(asRecord(choice.hintData)), choice.specialEnabled === true, choice.searchEnabled !== false)
    }
    case 'GAME_CHOOSE_PILE': {
      const pile1 = cardSummary(data.cardsView1, t('game', 'pile_1'), (fallback, count) => t('game', 'pile_summary', { fallback, count: String(count) }))
      const pile2 = cardSummary(data.cardsView2, t('game', 'pile_2'), (fallback, count) => t('game', 'pile_summary', { fallback, count: String(count) }))
      const pile1Cards = feedbackCardsFrom(data.cardsView1)
      const pile2Cards = feedbackCardsFrom(data.cardsView2)
      const pileCards = pile1Cards && pile2Cards ? { pile1: pile1Cards, pile2: pile2Cards } : undefined
      const { message: pileMessage, sourceName } = messageWithSource(message, data)
      return prompt(method, gameId, t('game', 'choose_pile'), pileMessage, 'boolean', [
        { id: 'pile1', label: pile1, value: 'true' },
        { id: 'pile2', label: pile2, value: 'false' },
      ], bounds, undefined, undefined, true, sourceName, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, pileCards)
    }
    case 'GAME_PLAY_MANA':
      // El servidor NO manda los colores de maná: options solo trae {queryType: "PLAY_MANA"}.
      // El pago real se hace clicando las fuentes de maná en el tablero
      // (canPlayObjects del gameView incrustado), igual que el cliente oficial.
      return { ...prompt(method, gameId, t('game', 'pay_mana'), message, 'mana', [], bounds, undefined, controlledPlayerId(data.gameView)), cancelable: true }
    case 'GAME_PLAY_XMANA': {
      const { message: xMessage, sourceName } = messageWithSource(message, data)
      return prompt(method, gameId, t('game', 'pay_mana'), xMessage, 'boolean', [
        { id: 'yes', label: t('common', 'confirm'), value: 'true' },
        { id: 'no', label: t('common', 'cancel'), value: 'false' },
      ], bounds, undefined, undefined, true, sourceName)
    }
    case 'GAME_GET_AMOUNT':
    case 'GAME_SELECT_AMOUNT': {
      // HumanPlayer.getAmount concatena `message + " (source: <Nombre>)"` (CardUtil.getSourceLogName)
      // en vez de mandar un campo separado — lo extraemos del propio texto.
      const { message: amountMessage, sourceName } = splitSourceSuffix(message)
      return prompt(method, gameId, t('game', 'amount_title'), amountMessage, 'integer', [], bounds, undefined, undefined, true, sourceName)
    }
    case 'GAME_GET_MULTI_AMOUNT': {
      const items = multiAmountItems(data.messages, (index) => t('game', 'amount_fallback', { index: String(index + 1) }))
      const minSum = typeof data.min === 'number' ? data.min : items.reduce((acc, it) => acc + it.min, 0)
      const maxSum = typeof data.max === 'number' ? data.max : items.reduce((acc, it) => acc + it.max, 999999)
      // HumanPlayer.getMultiAmountWithIndividualConstraints solo añade options.canCancel
      // cuando MultiAmountType.isCanCancel(): sin esa bandera el motor espera valores
      // numéricos y un false no es una respuesta válida -> no ofrecer cancelar.
      const canCancel = asRecord(data.options).canCancel === true
      const split = parseAmountSplit(asRecord(data.options))
      const { message: multiMessage, sourceName } = messageWithSource(split.header ?? message, data)
      const fp = prompt(method, gameId, split.title ?? t('game', 'multi_amount_title'), multiMessage, 'multiString', [], { min: minSum, max: maxSum }, items, undefined, canCancel ? false : true, sourceName)
      fp.split = split
      if (split.source?.id) fp.sourceId = split.source.id
      return fp
    }
    case 'GAME_CHOOSE_MODE': {
      const abilities = asRecord(raw)
      const rawChoices = abilities.choices ?? (Array.isArray(abilities.options) ? abilities.options : cleanChoices(abilities.options))
      const { message: modeMessage, sourceName } = splitBreakSuffix(stringValue(abilities.message) ?? message)
      return prompt(method, gameId, t('game', 'choose_mode'), modeMessage, 'uuid', optionEntries(rawChoices), bounds, undefined, undefined, true, sourceName)
    }
    case 'GAME_CHOOSE_ONE': {
      const choices = optionEntries(data.choices ?? (Array.isArray(data.options) ? data.options : cleanChoices(data.options)))
      return prompt(method, gameId, t('game', 'choose_option'), message, 'string', choices, bounds)
    }
    case 'GAME_CHOOSE_COLOR': {
      const colors = optionEntries(data.choices ?? (Array.isArray(data.options) ? data.options : { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' }))
      return prompt(method, gameId, t('game', 'choose_color'), message, 'string', colors, bounds)
    }
    case 'GAME_CHOOSE_NUMBER': {
      return prompt(method, gameId, t('game', 'choose_number'), message, 'integer', [], bounds)
    }
    case 'GAME_CHOOSE_STRING': {
      const choices = Array.isArray(data.options)
        ? data.options.map((v: unknown, i: number) => ({ id: String(i), label: String(v), value: String(v) }))
        : Array.isArray(data.choices)
          ? data.choices.map((v: unknown, i: number) => ({ id: String(i), label: String(v), value: String(v) }))
          : optionEntries(cleanChoices(data.choices ?? data.options))
      return prompt(method, gameId, t('game', 'choose_name'), message, 'string', choices, bounds)
    }
    case 'GAME_CHOOSE_BETWEEN': {
      const choices = optionEntries(data.choices ?? (Array.isArray(data.options) ? data.options : cleanChoices(data.options)))
      return prompt(method, gameId, t('game', 'choose_between'), message, 'string', choices, bounds)
    }
    case 'GAME_TARGET_AMOUNT': {
      return prompt(method, gameId, t('game', 'choose_target_amount'), message, 'integer', [], bounds)
    }
    case 'GAME_SELECT_PLAYER':
    case 'GAME_TARGET_PLAYER': {
      const players = targetOptions(data, (index, id) => t('game', 'target_fallback', { index: String(index + 1), id: id.slice(0, 8) }))
      const isStartingPlayer = isStartingPlayerMessage(message)
      return prompt(method, gameId, isStartingPlayer ? t('game', 'who_starts') : t('game', 'choose_player_title'), message, 'uuid', players, bounds, undefined, undefined, true, undefined, undefined, undefined, undefined, undefined, undefined, isStartingPlayer)
    }
    default:
      return null
  }
}

/**
 * Origen del prompt: el sufijo literal " (source: X)" que HumanPlayer.getAmount
 * concatena al mensaje, o `options.secondMessage` cuando el callback lo trae
 * (GAME_ASK/GAME_TARGET; en el resto puede no venir en el wire — extracción
 * tolerante, no se fabrica un valor).
 */
function messageWithSource(message: string, data: JsonRecord): { message: string; sourceName?: string } {
  const { message: stripped, sourceName } = splitSourceSuffix(message)
  return { message: stripped, sourceName: sourceName ?? secondMessageOf(data) }
}

function choiceSortRank(sortData: Record<string, unknown>): ((opt: FeedbackOption) => number | undefined) | null {
  const entries = Object.entries(sortData)
  if (entries.length === 0) return null
  const rank = new Map<string, number>()
  for (const [key, value] of entries) {
    if (typeof value === 'number') rank.set(key, value)
  }
  if (rank.size === 0) return null
  return (opt) => rank.get(opt.id) ?? rank.get(opt.label) ?? rank.get(opt.value)
}

function choiceHints(hintData: Record<string, unknown>): Record<string, string> | undefined {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(hintData)) {
    const parts = Array.isArray(value) ? value : [value]
    const hint = parts.length > 1 ? parts[1] : parts[0]
    if (hint != null && String(hint) !== '') out[key] = String(hint)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function prompt(
  method: string,
  gameId: string,
  title: string,
  message: string,
  mode: FeedbackMode,
  options: FeedbackOption[],
  bounds: { min: number; max: number },
  items?: FeedbackItem[],
  playerId?: string,
  required = true,
  sourceName?: string,
  chosenTargets?: string[],
  special?: boolean,
  cards?: FeedbackCard[],
  isMulligan?: boolean,
  isMulliganLondon?: boolean,
  isStartingPlayer?: boolean,
  isVoting?: boolean,
  loyaltyDeltas?: (number | null)[],
  isPlaneswalkerAbility?: boolean,
  isTriggerOrder?: boolean,
  choiceHints?: Record<string, string>,
  choiceSpecial?: boolean,
  choiceSearch?: boolean,
  pileCards?: { pile1: FeedbackCard[]; pile2: FeedbackCard[] },
  isLibraryOrderPick?: boolean,
): FeedbackPrompt {
  const fp: FeedbackPrompt = { method, gameId, title, message: sanitizePromptText(message, sourceName), mode, options, min: bounds.min, max: bounds.max, items, playerId, required, sourceName, chosenTargets, special, cards, isMulligan, isMulliganLondon, isStartingPlayer }
  if (isVoting) fp.isVoting = true
  if (isPlaneswalkerAbility) fp.isPlaneswalkerAbility = true
  if (loyaltyDeltas) fp.loyaltyDeltas = loyaltyDeltas
  if (isPlaneswalkerAbility && loyaltyDeltas) fp.isPlaneswalkerAbility = true
  if (isTriggerOrder) fp.isTriggerOrder = true
  if (choiceHints) fp.choiceHints = choiceHints
  if (choiceSpecial) fp.choiceSpecial = true
  if (choiceSearch === false) fp.choiceSearch = false
  if (pileCards) fp.pileCards = pileCards
  if (isLibraryOrderPick) fp.isLibraryOrderPick = true
  return fp
}

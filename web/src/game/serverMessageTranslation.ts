type TranslationFn = (
  ns: 'game' | 'dialogs' | 'common' | 'errors',
  key: string,
  params?: Record<string, string | number>
) => string

export function localizeServerMessage(
  raw: string | null | undefined,
  t: TranslationFn
): string {
  if (!raw) return ''
  const trimmed = raw.trim()

  // El servidor puede mandar `Pay {R} Carta` o `Pay {R}<div …>Carta</div>` (sin
  // espacio tras el coste), por eso el separador con el resto es opcional.
  const payManaMatch = trimmed.match(/^Pay\s+(\{[^{}]+\}(?:\s*\{[^{}]+\})*)\s*(.*)$/i)
  if (payManaMatch) {
    const rest = payManaMatch[2]?.trim().replace(/\s*[.!]+$/, '')
    const base = `${t('game', 'pay_mana')} ${payManaMatch[1]}`
    return rest ? `${base} · ${rest}` : base
  }

  // Los prompts suelen venir con HTML del servidor (`mulligan <font…>down to 6
  // cards</font>?`): se compara contra el texto plano para poder localizarlos.
  const plain = trimmed
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+([?!.,;:])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()

  const payLifeMatch = plain.match(/^Pay\s+(\d+)\s+life\??$/i)
  if (payLifeMatch) {
    return t('game', 'pay_life_prompt', { count: payLifeMatch[1] })
  }

  if (/^(?:Select|Choose)\s+(?:a\s+|any\s+)?target$/i.test(plain)) {
    return t('game', 'choose_target')
  }

  const targetForMatch = plain.match(/^(?:Select|Choose)\s+target\s+for\s+(.+)$/i)
  if (targetForMatch) {
    return `${t('game', 'choose_target')}: ${targetForMatch[1]}`
  }

  const selectTargetMatch = plain.match(/^Select\s+target\s+(.+)$/i)
  if (selectTargetMatch) {
    return `${t('game', 'choose_target')} (${selectTargetMatch[1]})`
  }

  if (/who (?:goes|will go) first\??|choose.*start|starting player/i.test(plain)) {
    return t('game', 'starting_player_board_hint')
  }

  const bottomMatch = plain.match(
    /^(?:Select|Choose)\s+(?:a|(\d+))\s+cards?(?:\s*\((\d+)\s+more\))?\s+to\s+put\s+on\s+the\s+bottom\s+of\s+(?:your|the)\s+library$/i
  )
  if (bottomMatch) {
    const count = bottomMatch[2] ? Number(bottomMatch[2]) : bottomMatch[1] ? Number(bottomMatch[1]) : 1
    return count === 1
      ? t('dialogs', 'mulligan_london_hint')
      : `${t('dialogs', 'mulligan_london_hint')} (${count})`
  }

  if (/^Take\s+a\s+mulligan\??$/i.test(plain)) {
    return `${t('dialogs', 'mulligan_take')}?`
  }

  const mulliganDownMatch = plain.match(/^Mulligan\s+down\s+to\s+(\d+)\s+cards?\??$/i)
  if (mulliganDownMatch) {
    return `${t('dialogs', 'mulligan_take')} (${mulliganDownMatch[1]})`
  }

  if (/^(?:Choose|Select)\s+a\s+card\s+(?:for\s+them\s+)?to\s+discard$/i.test(plain)) {
    return t('game', 'choose_discard')
  }

  const discardDownMatch = plain.match(/^Discard\s+down\s+to\s+(\d+)\s+cards?$/i)
  if (discardDownMatch) {
    return `${t('game', 'choose_discard')} (${discardDownMatch[1]})`
  }

  if (/^Announce\s+the\s+value\s+for\s+\{?X\}?$/i.test(plain)) {
    return `${t('game', 'amount_title')} {X}`
  }

  if (/^Order\s+cards\s+on\s+top\s+of\s+library$/i.test(plain)) {
    return t('game', 'choose_order')
  }

  if (/^Order\s+(?:damage|blockers)$/i.test(plain)) {
    return t('dialogs', 'library_title_blocker')
  }

  if (/^(?:Choose|Select)\s+(?:a\s+)?mode$/i.test(plain)) {
    return t('game', 'choose_mode')
  }
  if (/^Choose\s+one$/i.test(plain)) {
    return `${t('game', 'choose_mode')} (1)`
  }
  if (/^Choose\s+two$/i.test(plain)) {
    return `${t('game', 'choose_mode')} (2)`
  }

  if (/^(?:Choose|Select)\s+a\s+color$/i.test(plain)) {
    return t('game', 'choose_color')
  }

  if (/^(?:Choose|Select)\s+a\s+player$/i.test(plain)) {
    return t('game', 'choose_player_title')
  }

  if (/^(?:Choose|Select)\s+an\s+option$/i.test(plain)) {
    return t('game', 'choose_option')
  }

  if (/^(?:Choose|Select)\s+a\s+pile$/i.test(plain)) {
    return t('game', 'choose_pile')
  }

  if (/^Search\s+your\s+library\s+for\s+a\s+card$/i.test(plain)) {
    return t('game', 'choose_cards')
  }

  const searchMatch = plain.match(/^Search\s+your\s+library\s+for\s+up\s+to\s+(\d+)\s+cards?$/i)
  if (searchMatch) {
    return `${t('game', 'choose_cards')} (max ${searchMatch[1]})`
  }

  if (/^Declare\s+attackers$/i.test(plain)) {
    return t('game', 'combat_attackers_title')
  }
  if (/^Declare\s+blockers$/i.test(plain)) {
    return t('game', 'combat_blockers_title')
  }

  // Votación (Council's Judgment y similares): "Vote for a permanent — Step 1 of 2".
  // El paso ya lo pinta el kicker del diálogo, aquí solo se traduce el objeto del voto.
  const voteMatch = plain.match(/^Vote\s+for\s+(?:a|an)\s+(permanent|creature|artifact|player)(?:\s*[—–-]\s*Step\s+\d+\s+of\s+\d+)?[.!?]?$/i)
  if (voteMatch) {
    return t('game', `vote_for_${voteMatch[1].toLowerCase()}`)
  }

  if (/^Click\s+a\s+target\s+on\s+the\s+board$/i.test(plain)) {
    return t('game', 'targeting_hint')
  }
  if (/^Click\s+your\s+creatures\s+on\s+the\s+board\s+to\s+declare\s+them$/i.test(plain)) {
    return t('game', 'combat_hint')
  }
  if (/^Click\s+your\s+mana\s+sources/i.test(plain)) {
    return t('game', 'mana_hint')
  }

  return raw
}

/**
 * Localiza los mensajes de fin de partida que envía el servidor en inglés
 * (`You won the game on turn 3.`, `<name> won the match!`). El pronombre "You"
 * se sustituye por la forma local (`Tú`).
 */
export function localizeGameEndMessage(
  raw: string | null | undefined,
  t: TranslationFn
): string {
  if (!raw) return ''
  const trimmed = raw.trim()

  const gameResult = trimmed.match(/^(.+?)\s+(?:(?:has|have)\s+)?(won|lost)\s+the\s+game(?:,?\s+on\s+turn\s+(\d+))?[.!]?$/i)
  if (gameResult) {
    const rawPlayer = gameResult[1].trim()
    const won = gameResult[2].toLowerCase() === 'won'
    const turn = gameResult[3]
    // "You" + verbo en 3ª persona ("Tú pierde", "Du hat", "Tu a") es
    // agramatical en varios idiomas: hay claves dedicadas de 2ª persona.
    if (/^you$/i.test(rawPlayer)) {
      if (turn) {
        return t('game', won ? 'end_won_game_turn_you' : 'end_lost_game_turn_you', { turn })
      }
      return t('game', won ? 'end_won_game_you' : 'end_lost_game_you')
    }
    const player = rawPlayer
    if (turn) {
      return t('game', won ? 'end_won_game_turn' : 'end_lost_game_turn', { player, turn })
    }
    return t('game', won ? 'end_won_game' : 'end_lost_game', { player })
  }

  const drawResult = trimmed.match(/^Game\s+is\s+a\s+draw(?:\s+on\s+turn\s+(\d+))?[.!]?$/i)
  if (drawResult) {
    return drawResult[1]
      ? t('game', 'end_draw_game_turn', { turn: drawResult[1] })
      : t('game', 'end_draw_game')
  }

  const matchResult = trimmed.match(/^(.+?)\s+(?:(?:has|have)\s+)?won\s+the\s+match(?:\s+(\d+\s*[-–—]\s*\d+))?[.!]?$/i)
  if (matchResult) {
    const rawPlayer = matchResult[1].trim()
    const score = matchResult[2]?.replace(/\s+/g, '')
    const suffix = score ? ` ${score}` : ''
    if (/^you$/i.test(rawPlayer)) {
      return `${t('game', 'feed_won_match_you', {})}${suffix}`
    }
    return `${t('game', 'feed_won_match', { player: rawPlayer })}${suffix}`
  }

  return trimmed
}

export function localizeOptionLabel(
  label: string,
  t: TranslationFn
): string {
  const lower = label.trim().toLowerCase()
  if (lower === 'yes') return t('common', 'yes')
  if (lower === 'no') return t('common', 'no')
  if (lower === 'keep' || lower === 'keep hand') return t('dialogs', 'mulligan_keep')
  if (lower === 'mulligan') return t('dialogs', 'mulligan_take')
  if (lower === 'cancel') return t('common', 'cancel')
  if (lower === 'done' || lower === 'ok') return t('common', 'confirm')
  if (lower === 'white') return t('game', 'color_white')
  if (lower === 'blue') return t('game', 'color_blue')
  if (lower === 'black') return t('game', 'color_black')
  if (lower === 'red') return t('game', 'color_red')
  if (lower === 'green') return t('game', 'color_green')
  if (lower === 'colorless') return t('game', 'color_colorless')
  return label
}

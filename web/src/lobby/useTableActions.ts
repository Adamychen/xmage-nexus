import { currentGameOf, switchToGame } from '../state/matches'
import { useState } from 'react'
import { exitTableChat, setWatchingTable } from '../state/store'
import { getState, setState } from '../state/state'
import { confirmDialog } from '../ui/confirmDialog'
import type { ConnectionInfo } from '../state/persistence'
import * as cmds from '../net/commands'
import type { TableView } from '../net/types'
import { t as tStatic, translateError } from '../i18n'
import { AI_OPPONENT_DECK, type Deck } from './decks'
import { normalizeSeatType } from './CreateTable/constants'
import { tournamentJoinNeedsDeck } from './CreateTable/tableKind'
import { isUserIgnored } from './ignoreList'
import { prepareDeckForXMage } from '../decks/deckNormalize'
import { isDirectTournamentJoin, tableOwnerName, withTimeout } from './lobbyUtils'

export function useTableActions(conn: ConnectionInfo | null) {
  const [joiningTable, setJoiningTable] = useState<TableView | null>(null)
  const [joinPassword, setJoinPassword] = useState<string | undefined>(undefined)
  const [busyTable, setBusyTable] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const ignoredOwnerNotice = (t: TableView): string | null => {
    const owner = tableOwnerName(t)
    return owner && isUserIgnored(owner)
      ? tStatic('lobby', 'join_ignored_owner', { name: owner })
      : null
  }

  const joinHuman = (t: TableView, presetPassword?: string) => {
    setState({ error: null })
    setNotice(ignoredOwnerNotice(t))
    setJoinPassword(presetPassword)
    const seat = (t.seats ?? []).find((s) => !s.playerName && (!s.playerType || s.playerType === 'HUMAN'))
    if (!seat) {
      setState({ error: translateError(tStatic('errors','table_no_seats')) })
      return
    }
    if (isDirectTournamentJoin(t)) {
      void joinTournamentDirect(t)
      return
    }
    setJoiningTable(t)
  }

  /** Bypass del diálogo para torneos limitados sin password (desktop: joinTournamentTable con deck null). */
  const joinTournamentDirect = async (t: TableView) => {
    setBusyTable(t.tableId)
    try {
      const res = await withTimeout(
        cmds.joinTournamentTable({
          tableId: t.tableId,
          playerName: conn?.username ?? 'player',
          playerType: 'HUMAN',
          skill: 1,
        }),
        15000,
        'joinTournamentTable',
      )
      if (res.ok) {
        setNotice(tStatic('lobby','waiting_players'))
      } else {
        const code = (res as { errorCode?: string }).errorCode
        const raw = res.error || code || tStatic('errors','join_table_failed')
        setState({ error: translateError(raw, 'joinTournamentTable', code) })
      }
    } catch (e) {
      const err = e as Error & { errorCode?: string }
      setState({ error: translateError(err.message, 'joinTournamentTable', (err as { errorCode?: string }).errorCode) })
    } finally {
      setBusyTable(null)
    }
  }

  const handleJoinWithDeck = async (t: TableView, deck: Deck, password?: string): Promise<string | null> => {
    setBusyTable(t.tableId)
    setState({ error: null })
    setNotice(null)
    const xmageDeck = prepareDeckForXMage(deck, t.deckType, t.gameType)
    let failure: string | null = null
    try {
      const res = await withTimeout(
        cmds.joinTable({
          tableId: t.tableId,
          playerName: conn?.username ?? 'player',
          playerType: 'HUMAN',
          skill: 1,
          deck: xmageDeck,
          deckType: t.deckType,
          gameType: t.gameType,
          password,
        }),
        15000,
        'joinTable',
      )
      if (res.ok) {
        setNotice(tStatic('lobby','waiting_players'))
        setJoiningTable(null)
        setJoinPassword(undefined)
        return t.tableId
      }
      const code = (res as { errorCode?: string }).errorCode
      const raw = res.error || code || tStatic('errors','join_table_failed')
      failure = translateError(raw, 'joinTable', code)
    } catch (e) {
      const err = e as Error & { errorCode?: string }
      failure = translateError(err.message, 'joinTable', (err as { errorCode?: string }).errorCode)
    } finally {
      setBusyTable(null)
    }
    setState({ error: null })
    throw new Error(failure)
  }

  const joinAi = async (t: TableView) => {
    setBusyTable(t.tableId)
    setState({ error: null })
    setNotice(ignoredOwnerNotice(t))
    const seat = t.seats.find((s) => !s.playerName && s.playerType && /COMPUTER|AI/i.test(s.playerType))
    if (!seat?.playerType) {
      setState({ error: translateError(tStatic('errors','table_no_seats')) })
      setBusyTable(null)
      return
    }
    const aiSeats = t.seats.filter((s) => s.playerType && /COMPUTER|AI/i.test(s.playerType))
    const aiIndex = aiSeats.indexOf(seat)
    const playerName = aiIndex <= 0 ? 'Computer' : `Computer ${aiIndex + 1}`
    const playerType = normalizeSeatType(seat.playerType)
    const isTourney = !!t.isTournament
    const action = isTourney ? 'joinTournamentTable' : 'joinTable'
    const needsDeck = !isTourney || tournamentJoinNeedsDeck(t.gameType)
    try {
      const res = await withTimeout(
        isTourney
          ? cmds.joinTournamentTable({
              tableId: t.tableId,
              playerName,
              playerType,
              skill: 1,
              ...(needsDeck ? { deck: AI_OPPONENT_DECK, deckType: t.deckType, gameType: t.gameType } : {}),
            })
          : cmds.joinTable({
              tableId: t.tableId,
              playerName,
              playerType,
              skill: 1,
              deck: AI_OPPONENT_DECK,
            }),
        15000,
        'joinTable IA',
      )
      if (res.ok) {
        setNotice(tStatic('lobby','join_ai_btn'))
      } else {
        const code = (res as { errorCode?: string }).errorCode
        const raw = res.error || code || tStatic('errors','join_table_failed')
        setState({ error: translateError(raw, action, code) })
        return
      }
    } catch (e) {
      const err = e as Error & { errorCode?: string }
      setState({ error: translateError(err.message, action, (err as { errorCode?: string }).errorCode) })
    } finally {
      setBusyTable(null)
    }
  }

  const startTable = async (t: TableView) => {
    setBusyTable(t.tableId)
    setState({ error: null })
    setNotice(null)
    const isTourney = !!t.isTournament
    const action = isTourney ? 'startTournament' : 'startMatch'
    try {
      const res = await withTimeout(
        isTourney ? cmds.startTournament(t.tableId) : cmds.startMatch(t.tableId),
        20000,
        action,
      )
      if (res.ok) {
        setNotice(tStatic('lobby','start_match_btn'))
      } else {
        const code = (res as { errorCode?: string }).errorCode
        const raw = res.error || code || tStatic('errors','start_game_failed')
        setState({ error: translateError(raw, action, code) })
      }
    } catch (e) {
      const err = e as Error & { errorCode?: string }
      setState({ error: translateError(err.message, action, (err as { errorCode?: string }).errorCode) })
    } finally {
      setBusyTable(null)
    }
  }

  const watchTable = async (t: TableView) => {
    setBusyTable(t.tableId)
    setState({ error: null })
    setNotice(ignoredOwnerNotice(t))
    try {
      const res = await withTimeout(cmds.watchTable(t.tableId), 15000, 'watchTable')
      if (res.ok) {
        // Mesa de torneo: el server responde SHOW_TOURNAMENT (id real del torneo)
        // y el lobby abre el cuadro; no hay staging de mesa que mostrar.
        if (!t.isTournament) setWatchingTable(t)
        setNotice(tStatic('lobby','watch_btn'))
      } else {
        const code = (res as { errorCode?: string }).errorCode
        const raw = res.error || code || tStatic('errors','generic_error')
        setState({ error: translateError(raw, 'watchTable', code) })
      }
    } catch (e) {
      const err = e as Error & { errorCode?: string }
      setState({ error: translateError(err.message, 'watchTable', (err as { errorCode?: string }).errorCode) })
    } finally {
      setBusyTable(null)
    }
  }

  /** Reincorporarse como jugador a una partida en curso (recarga/staging perdido). */
  const resumeGame = async (t: TableView) => {
    const gameId = currentGameOf(t)
    if (!gameId) {
      setState({ error: translateError(tStatic('errors','generic_error')) })
      return
    }
    setBusyTable(t.tableId)
    setState({ error: null })
    setNotice(null)
    const { matches } = getState()
    const playing = matches[gameId] ?? Object.values(matches).find((m) => m.tableId === t.tableId && !m.ended)
    if (playing) {
      await switchToGame(playing.gameId)
      setBusyTable(null)
      return
    }
    setState({ resumingGameId: gameId })
    try {
      const res = await withTimeout(cmds.joinGame(gameId), 15000, 'joinGame')
      if (res.ok && await cmds.gamePresence(gameId).catch(() => 'unknown') === 'gone') {
        if (getState().resumingGameId === gameId) setState({ resumingGameId: null, error: tStatic('common', 'resume_game_gone') })
      } else if (res.ok) {
        setNotice(tStatic('lobby','active_table_resume'))
      } else {
        setState({ resumingGameId: null })
        const code = (res as { errorCode?: string }).errorCode
        const raw = res.error || code || tStatic('errors','generic_error')
        setState({ error: translateError(raw, 'joinGame', code) })
      }
    } catch (e) {
      setState({ resumingGameId: null })
      const err = e as Error & { errorCode?: string }
      setState({ error: translateError(err.message, 'joinGame', (err as { errorCode?: string }).errorCode) })
    } finally {
      setBusyTable(null)
    }
  }

  const removeTable = async (t: TableView) => {
    const confirmed = await confirmDialog(tStatic('lobby', 'staging_remove_table_confirm', { name: t.tableName }), {
      title: tStatic('lobby', 'staging_remove_table'),
      okLabel: tStatic('lobby', 'staging_remove_table'),
      danger: true,
    })
    if (!confirmed) return
    setBusyTable(t.tableId)
    setState({ error: null })
    setNotice(null)
    try {
      const res = await withTimeout(cmds.removeTable(t.tableId), 15000, 'removeTable')
      if (!res.ok) {
        setState({ error: translateError(res.error || res.errorCode || 'FAILED', 'removeTable', res.errorCode) })
      } else if (getState().stagingTableId === t.tableId) {
        exitTableChat()
        setState({ stagingTableId: null, stagingIsTournament: false })
      }
    } catch (e) {
      const err = e as Error & { errorCode?: string }
      setState({ error: translateError(err.message, 'removeTable', err.errorCode) })
    } finally {
      setBusyTable(null)
    }
  }

  return {
    joiningTable, setJoiningTable, joinPassword, setJoinPassword,
    busyTable, notice, setNotice,
    joinHuman, handleJoinWithDeck, joinAi, startTable, watchTable, resumeGame, removeTable,
  }
}

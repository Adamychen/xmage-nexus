import { captureRewind } from '../game/rewind'
import type { ProxyMessage } from '../net/types'
import { parseFeedback } from '../game/feedback'
import { getState, setState, addLog } from './state'
import { translateError } from '../i18n'
import { attributeStackControllers } from '../game/stackAttribution'
import { hideHandHints } from '../game/hiddenHandHints'
import {
  gameViewFrom, isOlderThanCurrentGame, gameEventOrder, noteGameEvent,
} from './gameUtils'
import { switchableHandKeys } from '../board/handSwitch'
import { dispatchGameSounds } from '../audio/gameSoundDispatcher'
import { recordMatchStats } from '../game/matchStats'
import { observeTurnRecap, resetTurnRecap } from '../game/turnRecap'
import { observeBattlefieldEntries, resetBattlefieldEntries, sameEntries } from '../game/battlefieldEntries'
import { notifyFeedbackOpened } from '../audio/promptSound'
import { handleChatMessage, handleShowUserMessage, handleServerMessage } from './events/chat'
import {
  handleJoinedTable, handleStartGame, handleGameUpdate, handleWatchGame,
  handleGameInform, handleGameOver, handleEndGameInfo, handleGameError, handleRedrawGui,
} from './events/game'
import { handleGameTarget, handleGameAsk, handleUserRequestDialog, applyChoiceMemory } from './events/prompts'
import { handleSideboard } from './events/sideboard'
import { handleStartDraft, handleDraftUpdate, handleDraftOver, handleConstruct } from './events/draft'
import {
  handleStartTournament, handleTournamentUpdate, handleTournamentOver, handleShowTournament,
} from './events/tournament'
import { handleReplayGame, handleReplayUpdate, handleReplayDone } from './events/replay'
import { handleViewLimitedDeck, handleViewSideboard } from './events/views'
import { notifyStagingRoster } from './stagingSounds'
import { perfMark } from '../system/perfProbe'
import { isRollbackPending } from './actions'
import { applyRollbackOutcome } from './rollbackVote'
import { routeBackgroundEvent, syncMatches } from './matches'
import { endLibraryPlan } from './libraryPlanRunner'

export function handleMessage(msg: ProxyMessage) {
  switch (msg.type) {
    case 'connected': {
      // A re-attach after a network blip also announces `connected`: keep the
      // board of the game in progress (the rejoin replay refreshes it) instead
      // of dropping the player into the lobby.
      const s = getState()
      if (s.phase === 'game' && s.gameId) setState({ connecting: false, error: null })
      else setState({ phase: 'lobby', connecting: false, error: null })
      break
    }
    case 'disconnected':
      endLibraryPlan()
      setState({ link: 'ok', linkAttempt: 0, phase: 'idle', connecting: false, matches: {}, leftGames: {}, game: null, gameId: null, gameChatId: null, tableChatId: null, tableChatTableId: null, tournamentChatId: null, tournamentChatTournamentId: null, playableIds: [], playableWindow: null, combat: null, feedback: null, lobby: null, roomChatId: null, sideboardScreen: null, pendingSideboardScreen: null, rollbackPendingFor: null, rollbackPendingAt: null, rollbackVote: null, resumingGameId: null, turnRecap: null, enteredThisTurn: {}, elimination: null })
      break
    case 'info':
      addLog('servidor', msg.message)
      break
    case 'error':
      setState({ error: translateError(msg.message) })
      addLog('error', msg.message)
      break
    case 'lobby': {
      const s = getState()
      let updatedWatching = s.watchingTable
      if (s.phase === 'spectating_pending' && s.watchingTable) {
        const found = msg.tables.find((t) => t.tableId === s.watchingTable?.tableId)
        if (found) {
          updatedWatching = found
        }
      }
      if (s.phase === 'staging' && s.stagingTableId) {
        const prevStaged = s.lobby?.tables.find((t) => t.tableId === s.stagingTableId)
        const nextStaged = msg.tables.find((t) => t.tableId === s.stagingTableId)
        notifyStagingRoster(prevStaged, nextStaged, s.conn?.username)
      }
      setState({ lobby: msg, watchingTable: updatedWatching })
      syncMatches(msg.tables, s.conn?.username)
      break
    }
    case 'result': {
      if (!msg.ok && msg.action !== 'disconnect') {
        const delegated = new Set(['createTable', 'createTournamentTable', 'joinTable', 'joinTournamentTable', 'watchTable', 'startMatch', 'startTournament'])
        if (delegated.has(msg.action)) {
          const detail = msg.error ?? (typeof msg.data === 'string' ? msg.data : undefined) ?? msg.errorCode
          const code = (msg as { errorCode?: string }).errorCode
          if (detail && detail !== 'FAILED' && detail.toLowerCase() !== 'failed') {
            setState({ error: translateError(detail, msg.action, code) })
          } else if (code && code !== 'FAILED') {
            setState({ error: translateError(code, msg.action, code) })
          }
          break
        }
        const detail = msg.error ?? (typeof msg.data === 'string' ? msg.data : undefined) ?? (msg as { errorCode?: string }).errorCode
        const code = (msg as { errorCode?: string }).errorCode
        setState({ error: translateError(detail ?? `${msg.action} falló`, msg.action, code) })
      }
      break
    }
    case 'event':
      if (typeof msg.method !== 'string') break
      perfMark('event', msg.method, undefined, { gameId: msg.objectId ?? null })
      handleEvent(msg.method, msg.objectId ?? null, msg.data, msg.messageId)
      break
  }
}

function handleEvent(method: string, objectId: string | null, data: unknown, messageId?: number) {
  if (routeBackgroundEvent(method, objectId, data, messageId)) return
  const s = getState()

  // Guard: If we are in an active game, ignore game-specific events belonging to another gameId
  // (salvo GAME_INIT: es el arranque autoritativo de una partida, aunque el
  // START_GAME previo ya haya actualizado el gameId).
  const isGameEvent = method.startsWith('GAME_')
  if (s.gameId && objectId && objectId !== s.gameId && isGameEvent && method !== 'START_GAME' && method !== 'GAME_INIT') {
    return
  }

  // Guard: If we are in the lobby or in another table's waiting room, ignore in-flight trailing game
  // events from closed/stopped games. Excepción: el replay de una partida que acabamos de re-unir
  // (joinGame tras recarga/desconexión) llega con phase='lobby' y es justo lo que hay que aplicar.
  const restoringGame = !!s.resumingGameId && objectId === s.resumingGameId
  const awayFromTheGame = s.phase === 'lobby' || s.phase === 'staging'
  if (awayFromTheGame && isGameEvent && !restoringGame && method !== 'START_GAME' && method !== 'WATCHGAME') {
    return
  }

  if ((method === 'START_GAME' || method === 'GAME_INIT') && objectId && s.libraryPlan && objectId !== s.libraryPlan.gameId) endLibraryPlan()

  const embeddedGame = gameViewFrom(data)
  if (embeddedGame) {
    // START_GAME/GAME_INIT de OTRA partida (Bo3/torneo): la vista en pantalla es
    // de la partida anterior; comparar turno/paso contra ella clasificaría el
    // estado nuevo como "viejo" y lo descartaría (mesa congelada al arrancar la
    // 2ª). GAME_INIT es siempre el arranque autoritativo de una partida, aunque
    // el START_GAME previo ya haya actualizado el gameId: los eventos trailing
    // de una partida vieja son UPDATE/AND_INFORM, no INIT.
    const switchingGame = method === 'GAME_INIT'
      || (method === 'START_GAME' && objectId != null && objectId !== s.gameId)
    const currentGame = switchingGame ? null : s.game
    const positionRegressed = isOlderThanCurrentGame(embeddedGame, objectId, currentGame, s.gameId)
    const sameGame = !!objectId && objectId === s.gameId
    // Same game: the server messageId orders events exactly. A step going back
    // within the turn is legitimate (extra combats/main phases, combat damage
    // steps, the rejoin replay), so only an older messageId or an earlier turn
    // (a rollback, accepted below when armed) is stale.
    const order = sameGame && currentGame ? gameEventOrder(objectId, messageId) : 'unknown'
    const turnRegressed = !!currentGame && currentGame.myPlayerId === embeddedGame.myPlayerId
      && embeddedGame.turn < currentGame.turn
    const stale = sameGame && currentGame && typeof messageId === 'number'
      ? order === 'older' || turnRegressed
      : positionRegressed
    // Rollback del servidor: la vista restaurada va hacia atrás en turno/paso pero es
    // la vigente; hay que tirar el estado de UI pre-rollback (prioridad, jugables, combate).
    // El flag se arma con la acción propia (pedir/aceptar) o el anuncio del servidor.
    const rollbackRestored = positionRegressed && sameGame && !!currentGame && order !== 'older'
      && isRollbackPending(s, s.gameId)
    // Un espectador que se une a mitad de partida recibe como GAME_INIT la vista
    // cacheada del arranque (turn 0, sin manos ni battlefield): el servidor siembra
    // GameSessionWatcher con la vista por defecto generada en startGame y, como el
    // watch se sirve desde un hilo que no es el del juego, la caché se devuelve tal
    // cual (GameSessionWatcher.getGameView). Aplicarla pintaría un tablero vacío
    // falso de una partida en curso; se descarta y se espera al primer update real
    // (turn >= 1), que trae el estado completo actual. La firma es exacta: la vista
    // genuina de una partida sin arrancar también es turn 0, pero entonces el
    // siguiente update (mulligans/prioridad, turn >= 1) llega en segundos.
    const spectatorCachedInit = s.phase === 'spectating_pending'
      && method === 'GAME_INIT'
      && embeddedGame.turn < 1
      && !embeddedGame.players?.some((p) => p.controlled)
    if (spectatorCachedInit) {
      setState({ watchedGameRunning: objectId ?? s.gameId })
      addLog('partida', 'Espectador: el servidor envió la vista en caché del inicio de la partida; sincronizando con el estado en vivo…')
    } else if (!stale || rollbackRestored) {
      if (objectId) noteGameEvent(objectId, messageId, method === 'GAME_INIT')
      dispatchGameSounds(currentGame, embeddedGame, method, s.settings.prioritySound, s.settings.smartStops)
      recordMatchStats(currentGame, embeddedGame, objectId ?? s.gameId ?? null)
      if (rollbackRestored) resetTurnRecap(objectId ?? s.gameId ?? null)
      const recap = rollbackRestored ? null : observeTurnRecap(currentGame, embeddedGame, objectId ?? s.gameId ?? null)
      if (rollbackRestored) resetBattlefieldEntries(objectId ?? s.gameId ?? null)
      const entered = observeBattlefieldEntries(rollbackRestored ? null : currentGame, embeddedGame, objectId ?? s.gameId ?? null)
      // La mano controlada cambió/desapareció: la barra propia vuelve a la mía.
      const switched = s.switchedHandKey
      const switchedValid =
        switched != null && switchableHandKeys(embeddedGame.opponentHands).includes(switched)
      setState({
        game: hideHandHints(attributeStackControllers(sameGame ? currentGame : null, embeddedGame), embeddedGame),
        phase: 'game',
        watchingTable: null,
        watchedGameRunning: null,
        gameId: objectId ?? s.gameId,
        ...(switched && !switchedValid ? { switchedHandKey: null } : null),
        ...(recap ? { turnRecap: recap } : switchingGame || rollbackRestored ? { turnRecap: null } : null),
        ...(sameEntries(entered, s.enteredThisTurn) ? null : { enteredThisTurn: entered }),
        // Solo se limpia al consumir el rollback: un accept normal no debe tumbar
        // un flag recién armado (el aviso por chat puede llegar tarde).
        ...(rollbackRestored ? { rollbackPendingFor: null, rollbackPendingAt: null } : null),
        // La UI apuntaba al estado pre-rollback: diálogo de prioridad, jugables y
        // combate viejos hay que tirarlos para que lleguen los frescos.
        ...(rollbackRestored ? { feedback: null, playableIds: [], playableWindow: null, combat: null } : null),
      })
      if (s.settings.boardRewind) captureRewind(objectId ?? s.gameId ?? null, getState().game)
      if (rollbackRestored) {
        addLog('partida', `Rollback aplicado: la mesa vuelve al turno ${embeddedGame.turn}`)
        applyRollbackOutcome(objectId ?? s.gameId, embeddedGame.turn)
      }
      // La partida re-unida ya está adoptada: el guard de lobby vuelve a aplicar.
      if (objectId && getState().resumingGameId === objectId) setState({ resumingGameId: null })
    }
  }
  if (method !== 'GAME_UPDATE' && method !== 'GAME_UPDATE_AND_INFORM') {
    setState({ events: [...s.events, { method, time: Date.now() }].slice(-12) })
  }
  if (/^GAME_(SELECT|PLAY_|CHOOSE_|GET_|TARGET_AMOUNT|OVER)/.test(method) && getState().libraryPlan) endLibraryPlan()
  if (/^GAME_(?:SELECT|ASK|TARGET|CHOOSE_|PLAY_|GET_)/.test(method) && getState().waitingFor) {
    setState({ waitingFor: null })
  }
  if (method !== 'GAME_ASK' && !(method === 'GAME_TARGET' && getState().libraryPlan)) {
    const feedback = parseFeedback(method, objectId ?? s.gameId, hideHandHints(data, getState().game))
    if (feedback && !applyChoiceMemory(feedback, objectId ?? s.gameId, s)) {
      notifyFeedbackOpened(feedback)
      setState({ feedback })
    }
  }
  switch (method) {
    case 'CHATMESSAGE': {
      handleChatMessage(data, objectId, s)
      break
    }
    case 'SHOW_USERMESSAGE':
    case 'SHOW_USER_MESSAGE': {
      handleShowUserMessage(data)
      break
    }
    case 'SERVER_MESSAGE': {
      handleServerMessage(data)
      break
    }
    case 'JOINED_TABLE': {
      handleJoinedTable(data, s)
      break
    }
    case 'START_GAME': {
      handleStartGame(data, s)
      break
    }
    case 'GAME_INIT':
    case 'GAME_UPDATE':
    case 'GAME_UPDATE_AND_INFORM':
    case 'GAME_SELECT':
    case 'GAME_PLAY_MANA':
      handleGameUpdate(method, objectId, data, embeddedGame, s)
      break
    case 'WATCHGAME': {
      // The payload names the table being watched: the spectator waiting room needs it
      // to describe the match while the first game view is on its way (LBY-33).
      handleWatchGame(objectId, data)
      break
    }
    case 'GAME_INFORM':
    case 'GAME_INFORM_PERSONAL': {
      handleGameInform(data, objectId)
      break
    }
    case 'GAME_OVER': {
      handleGameOver(data, objectId)
      break
    }
    case 'END_GAME_INFO': {
      handleEndGameInfo(data, objectId)
      break
    }
    case 'SIDEBOARD': {
      handleSideboard(data, s)
      break
    }
    case 'START_DRAFT': {
      handleStartDraft(objectId, data)
      break
    }
    case 'DRAFT_INIT':
    case 'DRAFT_PICK':
    case 'DRAFT_UPDATE': {
      handleDraftUpdate(method, objectId, data)
      break
    }
    case 'DRAFT_OVER': {
      handleDraftOver(objectId)
      break
    }
    case 'CONSTRUCT': {
      handleConstruct(data, objectId)
      break
    }
    case 'START_TOURNAMENT': {
      handleStartTournament(objectId, data)
      break
    }
    case 'TOURNAMENT_INIT':
    case 'TOURNAMENT_UPDATE': {
      handleTournamentUpdate(objectId, data)
      break
    }
    case 'TOURNAMENT_OVER': {
      handleTournamentOver(data)
      break
    }
    case 'SHOW_TOURNAMENT': {
      handleShowTournament(objectId, data)
      break
    }
    case 'REPLAY_GAME': {
      handleReplayGame(objectId)
      break
    }
    case 'REPLAY_INIT':
    case 'REPLAY_UPDATE': {
      handleReplayUpdate(data)
      break
    }
    case 'REPLAY_DONE': {
      handleReplayDone(data)
      break
    }
    case 'GAME_TARGET': {
      handleGameTarget(method, data, objectId, s)
      break
    }
    case 'GAME_ASK': {
      handleGameAsk(method, data, objectId, s)
      break
    }
    case 'USER_REQUEST_DIALOG': {
      handleUserRequestDialog(data, objectId, s)
      break
    }
    case 'GAME_ERROR': {
      handleGameError(data, objectId)
      break
    }
    case 'VIEW_LIMITED_DECK': {
      handleViewLimitedDeck(data)
      break
    }
    case 'VIEW_SIDEBOARD': {
      handleViewSideboard(data)
      break
    }
    case 'GAME_REDRAW_GUI': {
      handleRedrawGui()
      break
    }
    default:
      if (method.startsWith('GAME_')) {
        addLog('partida', `evento ${method}`)
      }
  }
}

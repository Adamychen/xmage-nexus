import { useEffect, useMemo, useRef, useState } from 'react'
import IconButton from '../ui/IconButton'
import { hideStaging, leaveStagingTable, removeStagingTable, returnToLobby, startStagedMatch, useStore, clearError } from '../state/store'
import { setState } from '../state/state'
import type { SeatView, TableView } from '../net/types'
import * as cmds from '../net/commands'
import { recreateTableArgs } from './stagingRecreate'
import ChatBox from './ChatBox'
import { parseReadyMarker } from './chatMessageKind'
import JoinTableDialog from './JoinTableDialog'
import CountryFlag from './CountryFlag'
import RankBadge from './RankBadge'
import Icon from '../ui/Icon'
import Button from '../ui/Button'
import Chip from '../ui/Chip'
import ErrorBanner from '../ui/ErrorBanner'
import InviteLinkButton from './InviteLinkButton'
import { formatSeatHistory } from './lobbyUtils'
import { requestDeckValidation } from './DeckIssuesDialog'
import { deckRef, type Deck } from './decks'
import { useTranslation } from '../i18n'
import { translateError } from '../i18n'
import { confirmDialog } from '../ui/confirmDialog'
import { prepareDeckForXMage } from '../decks/deckNormalize'
import AvatarImage from './AvatarImage'
import { extractLobbyUsers } from './lobbyUtils'
import { tableFormatProfile, deckCoverCard, type JoinDeck } from './joinDeckFit'
import { useCardArtUrl } from '../decks/useCardArtUrl'
import { colorIdentityFromCards } from '../decks/types'
import { ManaPip } from '../decks/ArenaManaSymbols'
import { formatFamily } from './formatFamily'
import { BrandCircle, BrandName } from '../menu/BrandMark'
import './LobbyHeader.css'
import './TableSeats.css'
import './SpectatorStagingScreen.css'

type Readiness = 'empty' | 'ready' | 'preparing'

function SeatDeck({ deck, onClick }: { deck: JoinDeck; onClick: () => void }) {
  const { t } = useTranslation()
  const art = useCardArtUrl(deckCoverCard(deck))
  const colors = deck.colors ?? colorIdentityFromCards(deck.cards)
  return (
    <Button variant="ghost" className="seat-deck" data-testid="staging-change-deck" onClick={onClick} title={t('lobby', 'staging_btn_change_deck')}>
      {art ? <img src={art} alt="" loading="lazy" /> : <span className="seat-deck-noart"><Icon name="layers" size={16} /></span>}
      <span className="seat-deck-text">
        <span className="seat-deck-name">{deck.name}</span>
        <span className="seat-deck-line">
          {(colors.length ? colors : ['C']).map((c) => <ManaPip key={c} symbol={c} size={13} />)}
          <span className="seat-deck-change">{t('lobby', 'staging_btn_change_deck')}</span>
        </span>
      </span>
    </Button>
  )
}

export default function SpectatorStagingScreen({
  table,
  onLeave,
  mode = 'spectator',
}: {
  table?: TableView | null
  onLeave?: () => void
  mode?: 'spectator' | 'player'
}) {
  const { t } = useTranslation()
  const storeTable = useStore((s) => s.watchingTable)
  const watchedRunning = useStore((s) => !!s.gameId && s.watchedGameRunning === s.gameId)
  const stagingError = useStore((s) => s.error)
  const lobby = useStore((s) => s.lobby)
  const conn = useStore((s) => s.conn)
  const messages = useStore((s) => s.chatMessages)
  const chatId = useStore((s) => s.roomChatId)
  const tableChatId = useStore((s) => s.tableChatId)
  const stagingTableId = useStore((s) => s.stagingTableId)
  const stagedTable = useMemo(
    () => (mode === 'player' && stagingTableId ? lobby?.tables.find((tb) => tb.tableId === stagingTableId) ?? null : null),
    [mode, stagingTableId, lobby?.tables],
  )
  const activeTable = table || stagedTable || storeTable
  const hostName = activeTable?.controllerName ? activeTable.controllerName.split(',')[0].trim() : ''
  const isOwner = !!hostName && !!conn?.username
    && hostName.toLowerCase() === conn.username.toLowerCase()
  const isReady = activeTable?.tableState === 'READY_TO_START'
  const gameRunning = mode === 'spectator' && watchedRunning
  const myDeck = useStore((s) => (activeTable ? s.seatedDecks[activeTable.tableId] : undefined)) as JoinDeck | undefined
  const users = useMemo(() => extractLobbyUsers(lobby?.users), [lobby?.users])
  const profile = useMemo(
    () => tableFormatProfile(activeTable?.deckType, activeTable?.gameType),
    [activeTable?.deckType, activeTable?.gameType],
  )

  const [showChangeDeck, setShowChangeDeck] = useState(false)
  const [myReadyState, setMyReadyState] = useState(true)
  const [starting, setStarting] = useState(false)

  const readyScopeId = tableChatId ?? chatId
  const windowReadyMap = useMemo(() => {
    const map: Record<string, boolean> = {}
    for (const m of messages) {
      if (readyScopeId && m.chatId && m.chatId !== readyScopeId) continue
      const marker = m.message ? parseReadyMarker(m.message) : null
      if (!marker) continue
      const embedded = marker.user?.toLowerCase()
      const sender = m.username?.toLowerCase()
      if (embedded && sender && embedded !== sender) continue
      const user = sender || embedded
      if (user) map[user] = marker.ready
    }
    return map
  }, [messages, readyScopeId])
  const [readyHistory, setReadyHistory] = useState<{ scope: string | null; map: Record<string, boolean> }>({ scope: null, map: {} })
  useEffect(() => {
    setReadyHistory((prev) => ({
      scope: readyScopeId,
      map: { ...(prev.scope === readyScopeId ? prev.map : {}), ...windowReadyMap },
    }))
  }, [readyScopeId, windowReadyMap])
  const playerReadyMap = useMemo(
    () => ({ ...(readyHistory.scope === readyScopeId ? readyHistory.map : {}), ...windowReadyMap }),
    [readyHistory, readyScopeId, windowReadyMap],
  )

  const myUsername = conn?.username?.toLowerCase()
  const myIsReady = myUsername && playerReadyMap[myUsername] !== undefined ? playerReadyMap[myUsername] : myReadyState
  const handleToggleReady = () => {
    const next = !myIsReady
    setMyReadyState(next)
    const target = tableChatId ?? chatId
    if (target && conn?.username) {
      const code = next ? `[NEXUS_READY] ${conn.username}` : `[NEXUS_NOT_READY] ${conn.username}`
      void cmds.sendChatMessage(target, code)
    }
  }

  const canOrder = mode === 'player' && isOwner && !!activeTable
  const dndEnabled = canOrder && isReady
  const [lastSwap, setLastSwap] = useState<{ a: number; b: number } | null>(null)
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [dropIdx, setDropIdx] = useState<number | null>(null)

  const handleSwapPair = async (a: number, b: number) => {
    if (!activeTable || a === b) return
    const res = await cmds.swapSeats(activeTable.tableId, a, b)
    if (!res.ok) {
      const code = (res as { errorCode?: string }).errorCode
      setState({ error: translateError(res.error || code || '', 'swapSeats', code) })
      return
    }
    setLastSwap({ a, b })
    window.setTimeout(() => setLastSwap(null), 700)
  }

  const handleSwapSeats = async (idx: number, dir: -1 | 1) => {
    await handleSwapPair(idx, idx + dir)
  }

  const seatDnD = (idx: number, occupied: boolean) => {
    if (!dndEnabled || !occupied) return {}
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', String(idx))
        setDragIdx(idx)
      },
      onDragOver: (e: React.DragEvent) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropIdx(idx)
      },
      onDragLeave: () => setDropIdx((cur) => (cur === idx ? null : cur)),
      onDrop: (e: React.DragEvent) => {
        e.preventDefault()
        const from = dragIdx ?? Number(e.dataTransfer.getData('text/plain'))
        setDragIdx(null)
        setDropIdx(null)
        if (Number.isInteger(from)) void handleSwapPair(from, idx)
      },
      onDragEnd: () => {
        setDragIdx(null)
        setDropIdx(null)
      },
    }
  }

  const dropClass = (idx: number) => (dropIdx === idx && dragIdx !== idx ? ' seat-drop-target' : '')

  const swappedClass = (idx: number) =>
    lastSwap && (lastSwap.a === idx || lastSwap.b === idx) ? ' seat-just-moved' : ''

  const renderSeatOrder = (idx: number, occupied: boolean) => {
    if (!canOrder || !occupied) return null
    const locked = !isReady
    const title = (labelKey: 'staging_seat_move_up' | 'staging_seat_move_down') =>
      locked ? t('lobby', 'staging_seat_move_locked') : t('lobby', labelKey)
    const btn = (dir: -1 | 1, testId: string, labelKey: 'staging_seat_move_up' | 'staging_seat_move_down') => (
      <IconButton label={title(labelKey)} size="xs"
        data-testid={testId}
        disabled={locked || (dir < 0 ? idx <= 0 : idx >= seats.length - 1)}
        onClick={() => void handleSwapSeats(idx, dir)}>
        <Icon name={dir < 0 ? 'chevronLeft' : 'chevronRight'} size={14} />
      </IconButton>
    )
    return (
      <span className="seat-order-btns">
        {btn(-1, `staging-seat-up-${idx}`, 'staging_seat_move_up')}
        {btn(1, `staging-seat-down-${idx}`, 'staging_seat_move_down')}
      </span>
    )
  }

  const seats = useMemo(() => activeTable?.seats ?? [], [activeTable?.seats])
  const filledSeats = seats.filter((s) => !!s.playerName).length

  const prevSeatNames = useRef<string[] | null>(null)
  const [joinedSeats, setJoinedSeats] = useState<number[]>([])
  useEffect(() => {
    const names = seats.map((s) => s.playerName ?? '')
    const prev = prevSeatNames.current
    prevSeatNames.current = names
    if (!prev) return
    const joined = names.flatMap((n, i) => (n && !prev.includes(n) ? [i] : []))
    if (!joined.length) return
    setJoinedSeats(joined)
    window.setTimeout(() => setJoinedSeats([]), 1400)
  }, [seats])
  const joinedClass = (idx: number) => (joinedSeats.includes(idx) ? ' seat-just-joined' : '')
  const seatsKnown = seats.length > 0
  const hasEmptySeats = seats.some((s) => !s.playerName)

  const avatarFor = (seat?: SeatView): number | undefined => {
    if (!seat?.playerName) return undefined
    const lower = seat.playerName.toLowerCase()
    if (lower === myUsername) return conn?.avatarId
    return users.find((u) => u.userName.toLowerCase() === lower)?.avatarId
  }

  const getSeatReadiness = (seat?: SeatView): Readiness => {
    if (!seat?.playerName) return 'empty'
    if (seat.playerType && seat.playerType !== 'HUMAN') return 'ready'
    const lower = seat.playerName.toLowerCase()
    if (lower === myUsername) {
      return myIsReady ? 'ready' : 'preparing'
    }
    if (playerReadyMap[lower] === false) return 'preparing'
    return 'ready'
  }

  /** Rating (limited?limited:constructed, como el desktop) + historial + bandera por asiento. */
  const renderSeatMeta = (seat?: SeatView) => {
    if (!seat?.playerName) return null
    const rating = activeTable?.limited ? (seat.limitedRating ?? 0) : (seat.constructedRating ?? 0)
    const historyInfo = formatSeatHistory(seat.history)
    if (!seat.flagName && !rating && !historyInfo.short) return null
    return (
      <span className="player-seat-meta">
        {seat.flagName ? <CountryFlag flagName={seat.flagName} className="seat-flag" /> : null}
        {rating > 0 ? <RankBadge elo={rating} showElo /> : null}
        {historyInfo.short ? (
          <span className="player-seat-history" title={historyInfo.full || `${t('lobby','leaderboard_col_history')}: ${historyInfo.short}`}>
            <Icon name="trophy" size={11} /> {historyInfo.short}
          </span>
        ) : null}
      </span>
    )
  }

  const allPlayersReady = useMemo(() => {
    if (!isReady) return false
    for (const s of seats) {
      if (!s.playerName) continue
      if (s.playerType && s.playerType !== 'HUMAN') continue
      const lower = s.playerName.toLowerCase()
      if (lower === myUsername) {
        if (!myIsReady) return false
      } else if (playerReadyMap[lower] === false) {
        return false
      }
    }
    return true
  }, [isReady, seats, myUsername, myIsReady, playerReadyMap])

  const handleChangeDeck = async (tTable: TableView, deck: Deck, password?: string): Promise<string | null> => {
    const xmageDeck = prepareDeckForXMage(deck, tTable.deckType, tTable.gameType)
    const finalDeck = await requestDeckValidation(xmageDeck)
    if (!finalDeck) return null
    let seatedAt = tTable.tableId
    if (isOwner) {
      const otherHumans = seats.some((s) => s.playerName && s.playerName.toLowerCase() !== conn?.username?.toLowerCase() && (!s.playerType || s.playerType === 'HUMAN'))
      if (otherHumans) {
        const ok = await confirmDialog(t('lobby', 'staging_change_deck_host_warn'))
        if (!ok) return null
      }
      await cmds.removeTable(tTable.tableId)
      const createRes = await cmds.createTable(recreateTableArgs({ ...tTable, seats }, finalDeck, password))
      if (!createRes.ok) {
        const code = (createRes as { errorCode?: string }).errorCode
        const raw = createRes.error || code || ''
        setState({ error: translateError(raw, 'createTable', code) })
        return null
      }
      if (createRes.ok) {
        const newTableId = (createRes.data as { tableId?: string } | null)?.tableId
        if (newTableId) {
          seatedAt = newTableId
          const jr = await cmds.joinTable({
            tableId: newTableId,
            playerName: conn?.username ?? 'player',
            playerType: 'HUMAN',
            skill: 1,
            deck: finalDeck,
            deckType: tTable.deckType,
            gameType: tTable.gameType,
            password: password?.trim() || undefined,
          })
          if (!jr.ok) {
            const code = (jr as { errorCode?: string }).errorCode
            const raw = jr.error || code || ''
            setState({ error: translateError(raw, 'joinTable', code) })
            return null
          }
        }
      }
    } else {
      const lv = await cmds.leaveTable(tTable.tableId)
      if (!lv.ok) {
        const code = (lv as { errorCode?: string }).errorCode
        const raw = lv.error || code || ''
        if (raw) setState({ error: translateError(raw, 'leaveTable', code) })
      }
      const jr = await cmds.joinTable({
        tableId: tTable.tableId,
        playerName: conn?.username ?? 'player',
        playerType: 'HUMAN',
        skill: 1,
        deck: finalDeck,
        deckType: tTable.deckType,
        gameType: tTable.gameType,
        password: password?.trim() || undefined,
      })
      if (!jr.ok) {
        const code = (jr as { errorCode?: string }).errorCode
        const raw = jr.error || code || ''
        setState({ error: translateError(raw, 'joinTable', code) })
        return null
      }
    }
    setShowChangeDeck(false)
    return seatedAt
  }

  const getSkillBadge = (skill?: string): { label: string } | null => {
    if (!skill) return null
    switch (skill.toUpperCase()) {
      case 'BEGINNER':
        return { label: t('lobby', 'create_skill_beginner') }
      case 'CASUAL':
        return { label: t('lobby', 'create_skill_casual') }
      case 'SERIOUS':
        return { label: t('lobby', 'create_skill_competitive') }
      default:
        return null
    }
  }

  const skill = getSkillBadge(activeTable?.skillLevel)

  const handleLeave = () => {
    if (mode === 'player') {
      hideStaging()
      return
    }
    if (onLeave) onLeave()
    else returnToLobby()
  }

  const handleStart = async () => {
    if (starting) return
    if (!allPlayersReady) {
      const ok = await confirmDialog(t('lobby','staging_start_unready_confirm'))
      if (!ok) return
    }
    setStarting(true)
    void startStagedMatch().finally(() => setStarting(false))
  }

  const family = activeTable ? formatFamily(activeTable) : 'casual'

  const isMySeat = (seat: (typeof seats)[number]) => !!myUsername && seat.playerName.toLowerCase() === myUsername
  const ownActions = mode === 'player' && (
    <div className="staging-seat-own" data-testid="staging-player-actions">
      {myDeck
        ? <SeatDeck key={deckRef(myDeck)} deck={myDeck} onClick={() => setShowChangeDeck(true)} />
        : (
          <Button data-testid="staging-change-deck" icon="layers" onClick={() => setShowChangeDeck(true)}>
            {t('lobby', 'staging_btn_change_deck')}
          </Button>
        )}
      <Button
        className={`staging-ready-btn ${myIsReady ? 'ready-toggle-on' : 'ready-toggle-off'}`}
        data-testid="staging-toggle-ready"
        onClick={handleToggleReady}
      >
        {t('lobby', myIsReady ? 'staging_btn_not_ready' : 'staging_btn_ready')}
      </Button>
    </div>
  )

  const renderSeat = (seat: SeatView, idx: number) => {
    const position = t('lobby', 'staging_seat_number', { number: idx + 1 })
    if (!seat.playerName) {
      return (
        <div key={idx} className="staging-seat empty" data-testid={`staging-seat-empty-${idx}`} title={position}>
          <span className="seat-disc"><Icon name={seat.playerType && seat.playerType !== 'HUMAN' ? 'bot' : 'user'} size={30} /></span>
          <span className="staging-seat-main">
            <span className="staging-seat-open">{t('lobby', 'staging_seat_available')}</span>
            <span className="staging-seat-hint">{t('lobby', 'staging_empty_invite_hint')}</span>
          </span>
        </div>
      )
    }
    const isBot = !!seat.playerType && seat.playerType !== 'HUMAN'
    const isMe = isMySeat(seat)
    const isHost = !!hostName && seat.playerName.toLowerCase() === hostName.toLowerCase()
    const readiness = getSeatReadiness(seat)
    return (
      <div
        key={idx}
        className={`staging-seat occupied ${readiness} mat-${idx % 7}${isMe ? ' my-seat' : ''}${swappedClass(idx)}${joinedClass(idx)}${dropClass(idx)}`}
        title={position}
        {...seatDnD(idx, true)}
      >
        {isBot
          ? <span className="seat-disc"><Icon name="bot" size={30} /></span>
          : <AvatarImage avatarId={avatarFor(seat)} username={seat.playerName} className="seat-disc" />}
        <div className="staging-seat-main">
          <span className="staging-seat-name">
            <span>{seat.playerName}</span>
            {isMe && <span className="seat-you">{t('lobby', 'staging_you')}</span>}
          </span>
          {renderSeatMeta(seat)}
          <span className="staging-seat-state">
            {isHost && (
              <span className="player-crown" title={t('lobby', 'staging_host_crown')}><Icon name="crown" size={13} /> {t('lobby.host')}</span>
            )}
            <span className={`player-status-tag ${readiness}`}>
              {t('lobby', readiness === 'ready' ? 'staging_status_ready' : 'staging_status_preparing')}
            </span>
          </span>
        </div>
        {renderSeatOrder(idx, true)}
        {isMe && ownActions}
      </div>
    )
  }

  const headline = gameRunning
    ? t('lobby', 'staging_game_running')
    : isReady
    ? t('lobby', allPlayersReady ? 'staging_all_ready' : 'staging_waiting_players_ready')
    : t('lobby', hasEmptySeats ? 'staging_waiting_seats' : 'staging_preparing')
  const steps = [
    { key: 'table', label: t('lobby', 'staging_step_table'), state: 'done' },
    {
      key: 'players',
      label: seatsKnown
        ? t('lobby', 'staging_step_players', { filled: filledSeats, total: seats.length })
        : t('lobby', 'staging_step_players_pending'),
      state: isReady || allPlayersReady ? 'done' : 'active',
    },
    { key: 'ready', label: t('lobby', 'staging_step_ready'), state: allPlayersReady ? 'done' : isReady ? 'active' : 'todo' },
    { key: 'play', label: t('lobby', 'staging_step_play'), state: allPlayersReady ? 'active' : 'todo' },
  ]

  return (
    <div className="spectator-staging-screen">
      <header className="lobby-topstrip staging-top-header">
        <div className="lobby-brand-col">
          <BrandCircle className="lobby-brand-logo" />
          <div className="lobby-brand-titles">
            <h1 className="lobby-main-heading"><BrandName /></h1>
            <span className="staging-subtitle">
              {t('lobby', 'staging_title')} · {t('lobby', mode === 'player' ? 'staging_mode_player' : 'staging_mode_spectator')}
            </span>
          </div>
        </div>
        {/* LBY-34: the colour says what the button does. For a player this one only closes the
            waiting room and keeps the seat, so it is quiet; for a spectator it does leave the
            room, and there it is the red one. */}
        <Button variant={mode === 'player' ? 'subtle' : 'soft-danger'}
          icon="chevronLeft"
          onClick={handleLeave}
          data-testid="staging-back"
          title={mode === 'player' ? t('lobby', 'staging_back_hint') : t('lobby', 'staging_leave_hint')}>
          {t('lobby', 'staging_back_lobby')}
        </Button>
      </header>

      <div className="staging-body board-surface">
        <main className={`staging-room fmt-${family}`}>
          <div className="staging-head">
            <div className="staging-heading">
              <p className="staging-line">
                {profile.label && <span className="tc-format-name staging-format-name" title={activeTable?.deckType}>{profile.label}</span>}
                <span>{activeTable?.gameType}</span>
              </p>
              <h2 className="staging-table-name">{activeTable?.tableName || t('lobby', 'staging_waiting_fallback')}</h2>
              <div className="staging-tags-row">
                {skill && <Chip className="staging-tag">{skill.label}</Chip>}
                {activeTable?.rated
                  ? <Chip tone="gold" icon="medal" className="staging-tag">{t('lobby', 'tag_rated')}</Chip>
                  : <Chip className="staging-tag">{t('lobby', 'tag_unrated')}</Chip>}
                {activeTable?.passworded && <Chip tone="warn" icon="lock" className="staging-tag">{t('lobby', 'tag_private')}</Chip>}
                {(activeTable?.seatsInfo || seatsKnown) && (
                  <Chip icon="users" className="staging-tag">
                    {activeTable?.seatsInfo || t('lobby', 'staging_seats_count', { count: seats.length })}
                  </Chip>
                )}
              </div>
            </div>
            <div className="staging-head-actions">
              <InviteLinkButton tableId={activeTable?.tableId} />
              {mode === 'player' && (
                <Button variant="soft-danger" icon="logout" data-testid="staging-leave" onClick={() => void leaveStagingTable()}>
                  {t('lobby', 'staging_leave_table')}
                </Button>
              )}
              {mode === 'player' && isOwner && (
                <Button variant="soft-danger" icon="trash" data-testid="staging-remove" onClick={() => void removeStagingTable()}>
                  {t('lobby', 'staging_remove_table')}
                </Button>
              )}
            </div>
          </div>

          {stagingError && (
            <ErrorBanner message={stagingError} onClose={clearError} className="staging-error-banner" testId="staging-error" />
          )}

          {seatsKnown ? (
            <div
              className={`staging-seats${seats.length > 4 ? ' is-many' : ''}`}
              data-testid="staging-seats"
              style={{ ['--seat-cols' as string]: seats.length > 4 ? Math.ceil(seats.length / 2) : seats.length }}
            >
              {seats.map(renderSeat)}
            </div>
          ) : (
            <div className="staging-roster-pending" data-testid="staging-roster-pending">
              <span className="staging-spinner" />
              {t('lobby', 'staging_seats_pending')}
            </div>
          )}

          <div className="staging-status">
            <div className="staging-status-text" role={mode === 'spectator' ? 'status' : undefined}>
              <span className="staging-headline">{headline}</span>
              <span className="staging-subline">
                {t('lobby', mode === 'player' ? 'staging_player_hint' : gameRunning ? 'staging_board_next_play' : 'staging_auto_connect')}
              </span>
            </div>
            {!seats.some(isMySeat) && ownActions}
            {mode === 'player' && isReady && isOwner && (
              <Button
                variant="primary"
                size="lg"
                icon="play"
                className="staging-start-btn"
                data-testid="staging-start"
                onClick={handleStart}
                disabled={starting}
                title={!allPlayersReady ? t('lobby', 'staging_start_unready_confirm') : undefined}
              >
                {t('lobby', 'start_match_btn')}
              </Button>
            )}
            <ol className="staging-stepper" data-testid="staging-stepper">
              {steps.map((step) => (
                <li key={step.key} className={`staging-step ${step.state}`}>
                  {step.state === 'done' && <Icon name="check" size={13} />}{step.label}
                </li>
              ))}
            </ol>
          </div>
        </main>

        <aside className="staging-chat">
          <div className="staging-chat-header">
            <h3>{t('lobby', tableChatId ? 'staging_table_chat_title' : 'staging_chat_title')}</h3>
            <span className="chat-hint">{t('lobby', tableChatId ? 'staging_table_chat_hint' : 'staging_table_chat_unavailable')}</span>
          </div>
          <div className="staging-chat-body">
            <ChatBox chatIdOverride={tableChatId} />
          </div>
        </aside>
      </div>
      {showChangeDeck && activeTable && (
        <JoinTableDialog
          table={activeTable}
          title={t('lobby', 'staging_change_deck_title')}
          submitLabel={t('lobby', 'staging_change_deck_confirm')}
          onClose={() => setShowChangeDeck(false)}
          onJoin={handleChangeDeck}
        />
      )}
    </div>
  )
}

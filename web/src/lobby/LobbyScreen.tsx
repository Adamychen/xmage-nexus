import { useState, useMemo, useEffect, lazy, Suspense } from 'react'
import { useNotificationPermissionAsk } from '../game/attentionAlerts'
import EmptyState from '../ui/EmptyState'
import { useLobby, useStore, openStagingTable, clearError } from '../state/store'
import * as cmds from '../net/commands'
import type { TableView, UsersView } from '../net/types'
import { cacheAvatar } from './avatarCache'
import CreateTableDialog from './CreateTableDialog'
import type { CreateKind } from './CreateTableDialog'
import JoinTableDialog from './JoinTableDialog'
import DecksGallery from '../decks/DecksGallery'
import PlayerProfileModal from './PlayerProfileModal'
import RankingView from './RankingView'
import UserActionModal from './UserActionModal'
import TableFilterBar, { INITIAL_TABLE_FILTERS, filterTables, sanitizeTableFilters, type TableFilters } from './TableFilterBar'
import Icon from '../ui/Icon'
import ErrorBanner from '../ui/ErrorBanner'
import MatchesSection from './MatchesSection'
import { t as tStatic, translateError } from '../i18n'
import { useTranslation, plural } from '../i18n'
import { setState } from '../state/state'
import LobbyHeader from './LobbyHeader'
import LobbyMobileNav from './LobbyMobileNav'
import FloatingChat, { type ChatView } from './FloatingChat'
import TableCard from './TableCard'
import TableDetails from './TableDetails'
import EndedMatchesBar from './EndedMatchesBar'
import ActiveTablesBar from './ActiveTablesBar'
import './FloatingChat.css'
import TournamentBracketModal from './TournamentBracketModal'
import { useTableActions } from './useTableActions'
import { useInviteLink } from './useInviteLink'
import { useTournamentBracket } from './useTournamentBracket'
import { extractLobbyUsers, getMyActiveTables, tableGroup, withTimeout, type LobbyTab, type TableGroup } from './lobbyUtils'
import { listHas, usePlayerLists } from './playerLists'
import SettingsModal from '../settings/SettingsModal'
import AboutModal from '../system/AboutModal'
import HelpWikiModal from '../game/HelpWikiModal'
import ReportDialog from '../game/ReportDialog'
import { useNewsBadge } from '../system/useNewsBadge'
import './LobbyScreen.css'
import './TablesView.css'
import './TournamentBracket.css'
import Button from '../ui/Button'
import IconButton from '../ui/IconButton'
import DropdownMenu from '../ui/DropdownMenu'
import MenuItem from '../ui/MenuItem'

const DeckBuilder = lazy(() => import('../decks/DeckBuilder'))

export default function LobbyScreen() {
  const { t } = useTranslation()
  const lobby = useLobby()
  const conn = useStore((s) => s.conn)
  const stagingTableId = useStore((s) => s.stagingTableId)
  const browserNotifications = useStore((s) => s.settings.browserNotifications)
  useNotificationPermissionAsk(browserNotifications && !!stagingTableId)
  const spectateTournament = useStore((s) => s.spectateTournament)
  const error = useStore((s) => s.error)
  const events = useStore((s) => s.events)
  const [unreadChat, setUnreadChat] = useState(0)
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const [activeTab, setActiveTab] = useState<LobbyTab>('tables')
  const [deckBuilderId, setDeckBuilderId] = useState<string | null>(null)
  const changeTab = (tab: LobbyTab) => {
    setDeckBuilderId(null)
    setActiveTab(tab)
  }
  const [createKind, setCreateKind] = useState<CreateKind | null>(null)
  const [showAbout, setShowAbout] = useState(false)
  const [showWiki, setShowWiki] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const { unseen: unseenNews, refresh: refreshNews } = useNewsBadge()
  const [profileTarget, setProfileTarget] = useState<string | null>(null)
  const [selectedUser, setSelectedUser] = useState<UsersView | null>(null)
  const [chatPrefill, setChatPrefill] = useState<string>('')
  const [showDebug, setShowDebug] = useState(false)
  const [filters, setFilters] = useState<TableFilters>(() => {
    try {
      const saved = localStorage.getItem('lobby_filters')
      return saved ? sanitizeTableFilters({ ...INITIAL_TABLE_FILTERS, ...JSON.parse(saved) }) : INITIAL_TABLE_FILTERS
    } catch { return INITIAL_TABLE_FILTERS }
  })
  const [mobileChatOpen, setMobileChatOpen] = useState(() => {
    try { return localStorage.getItem('floating_chat_open') === '1' } catch { return false }
  })
  useEffect(() => {
    try { localStorage.setItem('floating_chat_open', mobileChatOpen ? '1' : '0') } catch {}
  }, [mobileChatOpen])
  const [chatView, setChatView] = useState<ChatView>('chat')
  const openChat = (view: ChatView) => {
    setChatView(view)
    setMobileChatOpen(true)
  }
  const friendsOpen = mobileChatOpen && chatView === 'friends'
  // The chat buttons open the chat even when the friends button was the last one used.
  const setChatOpen = (open: boolean) => (open && chatView === 'friends' ? openChat('chat') : setMobileChatOpen(open))
  const [showSettings, setShowSettings] = useState(false)
  const [compactTables, setCompactTables] = useState(() => {
    try { return localStorage.getItem('tables_density') === 'compact' } catch { return false }
  })
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null)

  const tableActions = useTableActions(conn)
  const { joiningTable, setJoiningTable, joinPassword, setJoinPassword, busyTable, notice, setNotice } = tableActions
  const bracket = useTournamentBracket()

  // An empty username opens the profile of the signed-in user.
  const openProfile = (username: string) => setProfileTarget(username)

  const tables = lobby?.tables ?? []
  const users = useMemo(() => extractLobbyUsers(lobby?.users), [lobby?.users])
  const myUser = useMemo(
    () => users.find((u) => u.userName.toLowerCase() === (conn?.username ?? '').toLowerCase()),
    [users, conn?.username],
  )

  const myActiveTables = useMemo(
    () => getMyActiveTables(tables, conn?.username, stagingTableId),
    [tables, conn?.username, stagingTableId],
  )
  const matches = useStore((s) => s.matches)
  const waitingTableIds = useMemo(
    () => new Set(Object.values(matches).flatMap((m) => (m.waiting && m.tableId ? [m.tableId] : []))),
    [matches],
  )
  useInviteLink({
    conn,
    tables,
    hasLobby: lobby !== null,
    joinHuman: tableActions.joinHuman,
    watchTable: tableActions.watchTable,
    setNotice,
  })

  // Al espectar una mesa de torneo el server responde SHOW_TOURNAMENT con el id
  // real del torneo (no resuelve ids de mesa en getTournament): mantén abierto el
  // cuadro con ese id. Idempotente: no reabre si el id ya es el del cuadro.
  useEffect(() => {
    if (!spectateTournament) return
    // Consumido: evita reabrir el cuadro al remontar el lobby (p. ej. al volver
    // de un juego espectado). El refresh periódico puede reponerlo; se re-consume.
    setState({ spectateTournament: null })
    if (bracket.bracketTournamentId === spectateTournament.tournamentId) return
    const table = tables.find((tb) => tb.tableId === spectateTournament.tableId)
    if (!table) return
    void bracket.openBracket(table, spectateTournament.tournamentId)
  }, [spectateTournament, tables, bracket.bracketTournamentId, bracket.openBracket])

  const playerLists = usePlayerLists()
  const filteredTables = useMemo(() => {
    return filterTables(tables, filters, playerLists.ignored, conn?.username, stagingTableId, playerLists.friends)
  }, [tables, filters, conn?.username, stagingTableId, playerLists])

  const tableGroups = useMemo(() => {
    const order: TableGroup[] = ['waiting', 'playing']
    return order
      .map((id) => ({ id, tables: filteredTables.filter((tb) => tableGroup(tb) === id) }))
      .filter((g) => g.tables.length > 0)
  }, [filteredTables])
  const listedTables = tableGroups.reduce((n, g) => n + g.tables.length, 0)
  const selectedTable = selectedTableId ? tables.find((tb) => tb.tableId === selectedTableId) : undefined
  const tableHandlers = {
    onJoinHuman: tableActions.joinHuman,
    onJoinAi: tableActions.joinAi,
    onStart: tableActions.startTable,
    onWatch: tableActions.watchTable,
    onResume: tableActions.resumeGame,
    onOpenBracket: bracket.openBracket,
    onRemove: (tb: TableView) => void tableActions.removeTable(tb),
  }

  // Cachear automáticamente el avatar real del usuario conectado
  useEffect(() => {
    if (conn?.username && conn?.avatarId && conn.avatarId > 0) {
      cacheAvatar(conn.username, conn.avatarId)
    }
  }, [conn?.username, conn?.avatarId])

  useEffect(() => {
    const timer = setTimeout(() => {
      void import('../decks/DeckBuilder')
      void import('../decks/metaDeckCatalog')
    }, 1500)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="lobby">
      <LobbyHeader
        conn={conn}
        myUser={myUser}
        onlineCount={users.length}
        confirmDisconnect={confirmDisconnect}
        onConfirmDisconnect={setConfirmDisconnect}
        onOpenSettings={() => setShowSettings(true)}
        onOpenReport={() => setShowReport(true)}
        onOpenProfile={openProfile}
        activeTab={activeTab}
        onTabChange={changeTab}
        tableCount={tables.filter((tb) => tableGroup(tb) !== 'finished').length}
        activeTableCount={myActiveTables.length}
        onGoToActiveTable={() => {
          changeTab('tables')
          if (myActiveTables.length === 1) {
            const only = myActiveTables[0]
            if (only.tableState === 'DUELING' || only.tableState === 'SIDEBOARDING') {
              void tableActions.resumeGame(only)
            } else {
              openStagingTable(only.tableId)
            }
          }
        }}
        onOpenAbout={() => setShowAbout(true)}
        onOpenWiki={() => setShowWiki(true)}
        hasNews={unseenNews}
        onNewsSeen={refreshNews}
        onlineFriendCount={users.filter((u) => listHas(playerLists.friends, u.userName)).length}
        friendsOpen={friendsOpen}
        onToggleFriends={() => (friendsOpen ? setMobileChatOpen(false) : openChat('friends'))}
        chatOpen={mobileChatOpen && !friendsOpen}
        unreadChat={unreadChat}
        onToggleChat={() => setChatOpen(!mobileChatOpen || friendsOpen)}
      />

      <ErrorBanner
        message={error}
        onClose={clearError}
        className="lobby-error-banner"
        testId="lobby-error"
      />
      {notice && <div className="notice panel lobby-notice-banner">{notice}</div>}

      <div className="lobby-columns">
        <main className={`lobby-main ${deckBuilderId ? 'has-deck-builder' : activeTab === 'decks' ? 'has-decks-gallery' : ''}`}>
          <div key={deckBuilderId ? 'deck-builder' : activeTab} className={`lobby-tab-view${activeTab === 'decks' ? '' : ' is-animated'}`}>
            {activeTab === 'tables' && (
              <div className="lobby-tables-view">
                <section className="tables-panel">
                  <TableFilterBar
                    title={t('lobby.nav_tables')}
                    tables={tables}
                    filters={filters}
                    onChange={(f) => { setFilters(f); try { localStorage.setItem('lobby_filters', JSON.stringify(f)) } catch {} }}
                    onReset={() => { setFilters(INITIAL_TABLE_FILTERS); try { localStorage.removeItem('lobby_filters') } catch {} }}
                    trailing={
                      <div className="tables-header-actions">
                        <DropdownMenu
                          variant="primary"
                          size="md"
                          align="end"
                          className="tables-create-menu"
                          menuClassName="tables-create-panel"
                          data-testid="create-menu"
                          label={<><Icon name="plus" size={14} /> {t('lobby', 'create_menu')}</>}
                        >
                          <MenuItem icon="swords" className="tables-create-item" onClick={() => setCreateKind('match')}>
                            <span className="tables-create-text">
                              <span className="tables-create-title">{t('lobby.nav_new')}</span>
                              <span className="tables-create-desc">{t('lobby', 'create_menu_match_desc')}</span>
                            </span>
                          </MenuItem>
                          <MenuItem icon="trophy" className="tables-create-item" onClick={() => setCreateKind('tourney')}>
                            <span className="tables-create-text">
                              <span className="tables-create-title">{t('lobby.nav_new_tournament')}</span>
                              <span className="tables-create-desc">{t('lobby', 'create_menu_tourney_desc')}</span>
                            </span>
                          </MenuItem>
                        </DropdownMenu>
                      </div>
                    }
                    controlsEnd={
                      <IconButton
                        label={compactTables ? t('lobby.tables_density_cards') : t('lobby.tables_density_compact')}
                        icon={compactTables ? 'layoutGrid' : 'list'}
                        aria-pressed={compactTables}
                        data-testid="tables-density-toggle"
                        onClick={() => {
                          setCompactTables((v) => {
                            try { localStorage.setItem('tables_density', v ? 'cards' : 'compact') } catch {}
                            return !v
                          })
                        }}
                      />
                    }
                  />

                  <EndedMatchesBar />
                  {myActiveTables.length > 0 && (
                    <ActiveTablesBar
                      tables={myActiveTables}
                      username={conn?.username}
                      busyTable={busyTable}
                      waitingTableIds={waitingTableIds}
                      onOpenStaging={(tableId) => openStagingTable(tableId)}
                      onStart={tableActions.startTable}
                      onWatch={tableActions.watchTable}
                      onResume={tableActions.resumeGame}
                      onRemove={(t) => void tableActions.removeTable(t)}
                    />
                  )}

                  <div className={`tables-split${selectedTable ? ' is-open' : ''}`}>
                    <div className={`tables-list${compactTables ? ' is-compact' : ''}`}>
                      {tableGroups.map((group) => (
                        <section key={group.id} className={`tables-group tables-group-${group.id}`} aria-labelledby={`tables-group-${group.id}`}>
                          <h3 id={`tables-group-${group.id}`} className="tables-group-title">
                            {t('lobby', `section_${group.id}`)}
                            <span className="tables-group-count">{group.tables.length}</span>
                          </h3>
                          <div className="tables-grid">
                            {group.tables.map((tTable) => (
                              <TableCard
                                key={tTable.tableId}
                                tTable={tTable}
                                users={users}
                                username={conn?.username}
                                avatarId={conn?.avatarId}
                                stagingTableId={stagingTableId}
                                busyTable={busyTable}
                                selected={selectedTableId === tTable.tableId}
                                onSelect={(tb) => setSelectedTableId((id) => (id === tb.tableId ? null : tb.tableId))}
                                {...tableHandlers}
                              />
                            ))}
                          </div>
                        </section>
                      ))}

                      {listedTables === 0 && filteredTables.length === tables.length && (
                        <EmptyState
                          size="lg"
                          icon="castle"
                          iconSize={30}
                          title={t('lobby','empty_tables')}
                          action={
                            <Button variant="primary" onClick={() => setCreateKind('match')}>
                              <Icon name="plus" size={13} /> {t('lobby','create_table_btn')}
                            </Button>
                          }
                        >
                          {t('lobby','tables_deck_hint')}
                        </EmptyState>
                      )}

                      {listedTables === 0 && filteredTables.length < tables.length && (
                        <EmptyState
                          size="lg"
                          icon="search"
                          title={t('lobby','empty_filtered')}
                          action={
                            <Button size="sm" onClick={() => setFilters(INITIAL_TABLE_FILTERS)}>
                              {t('lobby','filter_reset')}
                            </Button>
                          }
                        >
                          {t('lobby','no_tables_found')}
                        </EmptyState>
                      )}
                    </div>
                    {selectedTable && (
                      <TableDetails
                        key={selectedTable.tableId}
                        table={selectedTable}
                        users={users}
                        username={conn?.username}
                        avatarId={conn?.avatarId}
                        stagingTableId={stagingTableId}
                        busy={busyTable === selectedTable.tableId}
                        onSelectUser={setSelectedUser}
                        onClose={() => setSelectedTableId(null)}
                        {...tableHandlers}
                      />
                    )}
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'decks' && (
              deckBuilderId ? (
                <Suspense fallback={null}>
                  <DeckBuilder deckId={deckBuilderId} onClose={() => setDeckBuilderId(null)} />
                </Suspense>
              ) : (
                <DecksGallery onEdit={(id) => setDeckBuilderId(id)} />
              )
            )}

            {activeTab === 'matches' && (
              <MatchesSection
                users={users}
                username={conn?.username ?? ''}
                avatarId={conn?.avatarId}
                onInspectUser={openProfile}
              />
            )}

            {activeTab === 'ranking' && (
              <RankingView
                users={users}
                currentUsername={conn?.username ?? ''}
                onInspectUser={openProfile}
              />
            )}
          </div>
        </main>

        <FloatingChat
          users={users}
          chatPrefill={chatPrefill}
          onPrefillUsed={() => setChatPrefill('')}
          unreadChat={unreadChat}
          onMessageRead={() => setUnreadChat(0)}
          onSelectUser={setSelectedUser}
          onOpenRanking={() => {
            setMobileChatOpen(false)
            changeTab('ranking')
          }}
          view={chatView}
          onViewChange={setChatView}
          open={mobileChatOpen}
          onOpenChange={setChatOpen}
        />

        <LobbyMobileNav
          activeTab={activeTab}
          onTabChange={changeTab}
          mobileChatOpen={mobileChatOpen}
          onToggleChat={() => setChatOpen(!mobileChatOpen || friendsOpen)}
          onCloseChat={() => setMobileChatOpen(false)}
          unreadChat={unreadChat}
        />
      </div>

      {/* Collapsible Debug Drawer Toggle at Bottom */}
      {import.meta.env.DEV && (
        <div className="debug-drawer-container">
          <button
            type="button"
            className="debug-toggle-btn"
            onClick={() => setShowDebug(!showDebug)}
          >
            <span><Icon name="settings" size={13} /> {t('lobby','debug_title')} ({events.length})</span>
            <span>{showDebug ? `▼ ${t('common','close')}` : '▲'}</span>
          </button>

          {showDebug && (
            <div className="debug-drawer-panel panel">
              <div className="debug-drawer-header">
                <h3>{t('lobby','debug_ws_log')}</h3>
                <span className="debug-count">{plural('game', 'feed_events', events.length)}</span>
              </div>
              <ul className="events-list">
                {events.slice(-50).map((e, i) => (
                  <li key={i}>
                    <span className="debug-time">{new Date(e.time).toLocaleTimeString()}</span>
                    <span className="debug-method">{e.method}</span>
                  </li>
                ))}
                {events.length === 0 && <p className="empty">{t('lobby','waiting_players')}</p>}
              </ul>
            </div>
          )}
        </div>
      )}

      {createKind && (
        <CreateTableDialog
          kind={createKind}
          onClose={() => setCreateKind(null)}
          onEditDeck={(id) => {
            setDeckBuilderId(id)
            setActiveTab('decks')
          }}
        />
      )}
      {profileTarget !== null && (
        <PlayerProfileModal
          users={users}
          currentUsername={conn?.username ?? ''}
          targetUsername={profileTarget}
          onClose={() => setProfileTarget(null)}
        />
      )}
      {selectedUser && (
        <UserActionModal
          user={selectedUser}
          currentUsername={conn?.username ?? ''}
          tables={tables}
          onWhisper={(username) => {
            openChat('chat')
            setChatPrefill(`/w ${username} `)
          }}
          onViewLeaderboard={openProfile}
          onWatchTable={async (tableId) => {
            setState({ error: null })
            setNotice(null)
            try {
              const watched = await withTimeout(cmds.watchTable(tableId), 15000, 'watchTable')
              if (watched.ok) setNotice(tStatic('lobby','watch_btn'))
              else setState({ error: translateError((watched as { error?: string }).error || tStatic('errors','generic_error'), 'watchTable') })
            } catch (e) {
              setState({ error: translateError(e instanceof Error ? e.message : String(e), 'watchTable') })
            }
          }}
          onClose={() => setSelectedUser(null)}
        />
      )}
      {joiningTable && (
        <JoinTableDialog
          table={joiningTable}
          busy={busyTable === joiningTable.tableId}
          initialPassword={joinPassword}
          onClose={() => { setJoiningTable(null); setJoinPassword(undefined) }}
          onJoin={tableActions.handleJoinWithDeck}
        />
      )}
      {bracket.bracketTable && (
        <TournamentBracketModal
          table={bracket.bracketTable}
          view={bracket.bracketView}
          loading={bracket.bracketLoading}
          error={bracket.bracketError}
          onClose={bracket.closeBracket}
          onRefresh={() => void bracket.refreshBracket()}
          onWatchMatch={(id) => void bracket.watchMatch(id)}
          watchingMatchId={bracket.watchingMatchId}
          tournamentId={bracket.bracketTournamentId}
          canQuit={bracket.canQuit}
          updatedAt={bracket.bracketUpdatedAt}
        />
      )}
      {showSettings && (
        <SettingsModal onClose={() => setShowSettings(false)} />
      )}
      {showReport && (
        <ReportDialog kind="feedback" onClose={() => setShowReport(false)} />
      )}
      {showWiki && (
        <HelpWikiModal onClose={() => setShowWiki(false)} />
      )}
      {showAbout && (
        <AboutModal
          onClose={() => {
            setShowAbout(false)
            refreshNews()
          }}
        />
      )}
    </div>
  )
}

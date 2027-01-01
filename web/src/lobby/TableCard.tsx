import type { TableView, UsersView } from '../net/types'
import Icon from '../ui/Icon'
import Chip from '../ui/Chip'
import AvatarImage from './AvatarImage'
import { useTranslation, toBcp47Locale } from '../i18n'
import { formatTimeAgo } from './lobbyUtils'
import { useCardArtUrl } from '../decks/useCardArtUrl'
import { tableArtCard } from './tableArt'
import { tableFriends } from './friendsList'
import { usePlayerLists } from './playerLists'
import { aiName, describeTable, isHumanSeat } from './tableModel'
import TableActions, { runMainTableAction, type TableHandlers } from './TableActions'
import './TableCard.css'

interface Props extends TableHandlers {
  tTable: TableView
  users: UsersView[]
  username?: string
  avatarId?: number
  stagingTableId: string | null
  busyTable: string | null
  selected?: boolean
  onSelect?: (t: TableView) => void
}

const SHOWN_SEATS = 6

export default function TableCard({ tTable, users, username, avatarId, stagingTableId, busyTable, selected = false, onSelect, ...on }: Props) {
  const { t, lang } = useTranslation()
  const { friends } = usePlayerLists()
  const model = describeTable(t, tTable, username, stagingTableId)
  const { seats } = model
  const timeAgo = formatTimeAgo(tTable.createTime)
  const seatedFriends = tableFriends(tTable, friends)
  const artUrl = useCardArtUrl(tableArtCard(tTable.deckType))
  const taken = seats.filter((s) => s.playerName).length
  const hidden = seats.length > SHOWN_SEATS + 1 ? seats.length - SHOWN_SEATS : 0
  const status = model.isReady ? 'status-ready' : model.isPlaying ? 'status-playing' : model.isFinished ? 'status-finished' : 'status-waiting'

  return (
    <div
      className={`table-card table-row fmt-${model.family} ${status}${model.isMine ? ' is-my-table' : ''}${selected ? ' is-selected' : ''}`}
      data-format-family={model.family}
      onDoubleClick={() => runMainTableAction(tTable, model, on)}
    >
      <span className="tc-art" aria-hidden="true">{artUrl && <img src={artUrl} alt="" />}</span>
      <button type="button" className="tc-open" aria-label={tTable.tableName} aria-expanded={selected} onClick={() => onSelect?.(tTable)} />

      <div className="tc-title">
        <h3 className="table-name-text" title={tTable.tableName}>
          <span>{tTable.tableName}</span>
          {tTable.passworded && <Icon name="lock" size={13} role="img" aria-label={t('lobby', 'tag_private')} />}
        </h3>
        <span className="tc-line" title={model.formatTitle}>
          <span className="tc-format-name">{model.formatName}</span>
          <span className="tc-mode" title={tTable.gameType}>
            <Icon name={model.modeIcon} size={13} />
            <span className="tc-mode-name">{tTable.gameType}</span>
            {model.bestOf && <span className="tc-mode-bo">· {model.bestOf}</span>}
          </span>
        </span>
      </div>

      <div className="tc-meta">
        {seatedFriends.length > 0 && (
          <Chip tone="ok" icon="users" className="table-friends" title={t('lobby', 'friends_at_table', { names: seatedFriends.join(', ') })}>
            {seatedFriends[0]}{seatedFriends.length > 1 ? ` +${seatedFriends.length - 1}` : ''}
          </Chip>
        )}
        {tTable.isTournament && (
          <Chip tone="gold" icon="trophy" className="table-type-badge tourney">{t('lobby.tournament_badge')}</Chip>
        )}
        {model.facts.length > 0 && (
          <p className="table-facts" title={model.infoTooltip}>
            {model.facts.map((fact, i) => <span key={i} className="table-fact">{fact}</span>)}
          </p>
        )}
      </div>

      <div className="tc-seats" title={seats.map((s) => s.playerName).filter(Boolean).join(', ')}>
        {seats.slice(0, hidden ? SHOWN_SEATS : seats.length).map((s, i) => {
          if (!isHumanSeat(s)) {
            return <span key={i} className={`tc-seat is-ai${s.playerName ? '' : ' is-free'}`} title={aiName(s.playerType ?? '')}><Icon name="bot" size={15} /></span>
          }
          if (!s.playerName) return <span key={i} className="tc-seat is-free" />
          const user = users.find((u) => u.userName.toLowerCase() === s.playerName.toLowerCase())
          return <AvatarImage key={i} avatarId={s.playerName === username ? avatarId : user?.avatarId} username={s.playerName} className="tc-seat" />
        })}
        {hidden > 0 && <span className="tc-seat is-more">+{hidden}</span>}
      </div>

      <div className="tc-status">
        <span className="table-seats-count">{taken}/{seats.length}</span>
        <span className={`table-state-badge ${status}`}>{model.stateText}</span>
      </div>

      <span className="table-time-ago" title={tTable.createTime ? new Date(tTable.createTime).toLocaleTimeString(toBcp47Locale(lang)) : undefined}>
        {timeAgo}
      </span>

      <TableActions table={tTable} model={model} busy={busyTable === tTable.tableId} {...on} />
    </div>
  )
}

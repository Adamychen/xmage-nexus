import type { TableView, UsersView } from '../net/types'
import Chip from '../ui/Chip'
import CloseButton from '../ui/CloseButton'
import { useEscape } from '../ui/useEscape'
import { useTranslation } from '../i18n'
import { describeTable } from './tableModel'
import TableActions, { type TableHandlers } from './TableActions'
import TableSeats from './TableSeats'
import './TableDetails.css'

interface Props extends TableHandlers {
  table: TableView
  users: UsersView[]
  username?: string
  avatarId?: number
  stagingTableId: string | null
  busy: boolean
  onSelectUser: (u: UsersView) => void
  onClose: () => void
}

export default function TableDetails({ table, users, username, avatarId, stagingTableId, busy, onSelectUser, onClose, ...on }: Props) {
  const { t } = useTranslation()
  const model = describeTable(t, table, username, stagingTableId)
  useEscape(onClose)

  return (
    <aside className={`table-details board-surface fmt-${model.family}`} aria-label={table.tableName} data-testid="table-details">
      <CloseButton className="table-details-close" onClick={onClose} />
      <header className="table-details-head">
        <p className="table-details-line" title={model.formatTitle}>
          <span className="tc-format-name">{model.formatName}</span>
          <span>{table.gameType}{model.bestOf ? ` · ${model.bestOf}` : ''}</span>
        </p>
        <h2>{table.tableName}</h2>
        <div className="table-badges">
          <Chip className="table-state-badge">{model.stateText}</Chip>
          {model.isMine && <Chip tone="ok" icon="user">{t('lobby', 'active_table_my_badge')}</Chip>}
          {table.isTournament && <Chip tone="gold" icon="trophy">{t('lobby.tournament_badge')}</Chip>}
          {table.passworded && <Chip tone="warn" icon="lock" className="table-badge-lock">{t('lobby', 'tag_private')}</Chip>}
          {table.rated && <Chip tone="brand" icon="medal" className="table-tag-rated">{t('lobby', 'tag_rated')}</Chip>}
          {Number(table.minimumRating) > 0 && (
            <Chip icon="star" className="table-tag-restriction" title={`${t('lobby', 'create_field_min_rating')}: ${table.minimumRating}`}>
              {t('lobby', 'table_min_rating', { rating: table.minimumRating })}
            </Chip>
          )}
          {model.quitRatio < 100 && (
            <Chip icon="ban" className="table-tag-restriction" title={`${t('lobby', 'create_field_quit_ratio')}: ${table.quitRatio}`}>
              {t('lobby', 'table_max_quit', { ratio: table.quitRatio })}
            </Chip>
          )}
          {!table.spectatorsAllowed && <Chip icon="eye" className="table-tag-no-spectators">{t('lobby', 'no_spectators')}</Chip>}
        </div>
        {model.facts.length > 0 && (
          <p className="table-facts" title={model.infoTooltip}>
            {model.facts.map((fact, i) => <span key={i} className="table-fact">{fact}</span>)}
          </p>
        )}
      </header>
      <TableSeats table={table} users={users} username={username} avatarId={avatarId} onSelectUser={onSelectUser} />
      <TableActions table={table} model={model} busy={busy} full {...on} />
    </aside>
  )
}

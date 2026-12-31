import type { TableView } from '../net/types'
import { openStagingTable } from '../state/store'
import Button from '../ui/Button'
import IconButton from '../ui/IconButton'
import { useTranslation } from '../i18n'
import type { TableModel } from './tableModel'

export interface TableHandlers {
  onJoinHuman: (t: TableView) => void
  onJoinAi: (t: TableView) => void
  onStart: (t: TableView) => void
  onWatch: (t: TableView) => void
  onResume: (t: TableView) => void
  onOpenBracket: (t: TableView) => void
  onRemove?: (t: TableView) => void
}

interface Props extends TableHandlers {
  table: TableView
  model: TableModel
  busy: boolean
  full?: boolean
}

export function runMainTableAction(table: TableView, model: TableModel, on: TableHandlers) {
  if (model.canResume) return on.onResume(table)
  if (model.canReenter && !model.isPlaying) return openStagingTable(table.tableId)
  if (model.canJoin) return on.onJoinHuman(table)
  if (!model.watchBlocked) return on.onWatch(table)
}

export default function TableActions({ table, model, busy, full = false, ...on }: Props) {
  const { t } = useTranslation()
  const size = full ? 'md' : 'sm'
  const hasMain = model.canResume || model.canReenter || model.canStart || model.canJoin
  return (
    <div className="table-actions">
      {full && model.canRemove && on.onRemove && (
        <IconButton size="lg" icon="trash" className="table-remove-btn" data-testid="remove-table"
          label={t('lobby', 'staging_remove_table')} disabled={busy} onClick={() => on.onRemove?.(table)} />
      )}
      {full && table.isTournament && (
        <Button size={size} icon="trophy" data-testid="open-bracket" disabled={busy} onClick={() => on.onOpenBracket(table)}>
          {t('lobby.view_bracket')}
        </Button>
      )}
      {(full || !hasMain) && (
        <Button size={size} icon={full ? 'eye' : undefined} data-testid="watch-btn"
          title={model.watchBlocked ? t('lobby', 'no_spectators') : undefined}
          disabled={busy || model.watchBlocked} onClick={() => on.onWatch(table)}>
          {t('lobby.watch_btn')}
        </Button>
      )}
      {model.canJoinAi && import.meta.env.DEV && (
        <Button variant="soft" size={size} disabled={busy} onClick={() => on.onJoinAi(table)}>
          {t('lobby.join_ai_btn')}
        </Button>
      )}
      {model.canResume && (
        <Button variant="primary" size={size} className="table-primary-action" data-testid="resume-table"
          disabled={busy} onClick={() => on.onResume(table)}>
          {t('lobby', 'active_table_resume')}
        </Button>
      )}
      {model.canReenter && (full || !model.canResume) && (
        <Button variant="primary" size={size} className="table-primary-action" data-testid="return-to-table"
          onClick={() => openStagingTable(table.tableId)}>
          {t('lobby', 'staging_return_table')}
        </Button>
      )}
      {model.canStart && (
        <Button variant="primary" size={size} className="table-primary-action" disabled={busy} onClick={() => on.onStart(table)}>
          {t('lobby.start_match_btn')}
        </Button>
      )}
      {model.canJoin && (
        <Button variant={full ? 'primary' : 'secondary'} size={size} className="table-primary-action" disabled={busy} onClick={() => on.onJoinHuman(table)}>
          {t('lobby.join_human_btn')}
        </Button>
      )}
    </div>
  )
}

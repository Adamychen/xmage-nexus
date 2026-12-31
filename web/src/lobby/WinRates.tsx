import { useMemo, useState } from 'react'
import type { CardRef } from '../cards/scryfallCards'
import type { UsersView } from '../net/types'
import { computeStats, matchHistoryStore, type MatchRecord } from '../system/matchHistory'
import { useTranslation } from '../i18n'
import Button from '../ui/Button'
import { confirmDialog } from '../ui/confirmDialog'
import EmptyState from '../ui/EmptyState'
import Tabs from '../ui/Tabs'
import AvatarImage from './AvatarImage'
import { formatDisplayName } from './formatFamily'
import { MatchArt } from './MatchRow'

type Grouping = 'deck' | 'format' | 'opponent'

const percent = (rate: number) => `${Math.round(rate * 100)}%`

export default function WinRates({ records, coverOf, users, onCleared }: {
  records: MatchRecord[]
  coverOf: (deckName: string | null) => CardRef | null
  users: Map<string, UsersView>
  onCleared: () => void
}) {
  const { t } = useTranslation()
  const [grouping, setGrouping] = useState<Grouping>('deck')
  const stats = useMemo(() => computeStats(records), [records])
  const deckFormats = useMemo(() => new Map([...records].reverse().map((r) => [r.deckName, r.format])), [records])

  if (records.length === 0) return <EmptyState icon="history" size="lg" title={t('lobby', 'stats_empty')} />

  const rows = grouping === 'deck' ? stats.byDeck : grouping === 'format' ? stats.byFormat : stats.byOpponent

  const clear = async () => {
    if (!(await confirmDialog(t('lobby', 'stats_clear_confirm'), { danger: true }))) return
    await matchHistoryStore.clear()
    onCleared()
  }

  return (
    <>
      <div className="history-filters">
        <Tabs<Grouping>
          variant="segmented"
          label={t('lobby', 'history_winrates')}
          value={grouping}
          onChange={setGrouping}
          items={[
            { id: 'deck', label: t('lobby', 'stats_by_deck') },
            { id: 'format', label: t('lobby', 'stats_by_format') },
            { id: 'opponent', label: t('lobby', 'stats_by_opponent') },
          ]}
        />
        <Button variant="soft-danger" className="history-clear" onClick={() => void clear()}>{t('lobby', 'stats_clear')}</Button>
      </div>
      <ul className="win-rates">
        {rows.map((row) => {
          const deckType = grouping === 'format' ? row.key : grouping === 'deck' ? deckFormats.get(row.key) : null
          return (
            <li key={row.key} className="win-rate">
              {grouping === 'opponent'
                ? <AvatarImage avatarId={users.get(row.key.toLowerCase())?.avatarId} username={row.key} size="large" className="win-rate-avatar" />
                : <MatchArt card={grouping === 'deck' ? coverOf(row.key) : null} deckType={deckType} />}
              <span className="match-main">
                <span className="match-title">{grouping === 'format' ? formatDisplayName(row.key) : row.key}</span>
                {grouping === 'deck' && deckType && <span className="match-line">{formatDisplayName(deckType)}</span>}
              </span>
              <span className="win-rate-bar" aria-hidden="true"><i style={{ width: percent(row.winRate) }} /></span>
              <span className="match-end">
                <b>{percent(row.winRate)}</b>
                <span className="match-when">{t('decks', 'stats_record', { wins: row.wins, losses: row.losses })}</span>
              </span>
            </li>
          )
        })}
      </ul>
      {rows.length === 0 && <EmptyState>{t('lobby', 'stats_empty')}</EmptyState>}
    </>
  )
}

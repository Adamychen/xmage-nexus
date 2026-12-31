import { useMemo } from 'react'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import { useTranslation } from '../i18n'
import type { RankingFormat } from './statsApi'
import RankTiers from './RankTiers'
import { useRemoteRanking, type RemoteStatus } from './useRemoteStats'
import './RankingView.css'

interface RankingHistoryProps {
  format: RankingFormat
  searchQuery: string
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString()
}

export default function RankingHistory({ format, searchQuery }: RankingHistoryProps) {
  const { t } = useTranslation()
  const { data, status, refresh } = useRemoteRanking(format)

  const players = useMemo(() => {
    if (!data) return []
    const q = searchQuery.trim().toLowerCase()
    return q ? data.players.filter((p) => p.username.toLowerCase().includes(q)) : data.players
  }, [data, searchQuery])

  if (status !== 'ready') {
    return <HistoryNote status={status} onRetry={refresh} />
  }

  const ranked = players.map((p, i) => ({
    ...p,
    name: p.username,
    rating: p.rating > 0 ? p.rating : null,
    position: i + 1,
  }))

  return (
    <>
      <RankTiers
        players={ranked}
        renderPlayer={(p) => <span className="leaderboard-user-name">{p.name}</span>}
        columns={[
          { id: 'matches', label: t('lobby', 'leaderboard_history_matches'), optional: true, render: (p) => p.matches },
          { id: 'seen', label: t('lobby', 'leaderboard_history_last_seen'), render: (p) => formatDate(p.lastSeen) },
        ]}
      />
      {data?.updatedAt && (
        <p className="rank-history-note">
          {t('lobby', 'leaderboard_history_updated', { time: formatDate(data.updatedAt) })}
        </p>
      )}
    </>
  )
}

function HistoryNote({ status, onRetry }: { status: RemoteStatus; onRetry: () => void }) {
  const { t } = useTranslation()
  if (status === 'loading') {
    return <EmptyState italic>{t('lobby', 'public_loading')}</EmptyState>
  }
  return (
    <div className="rank-history-note" role="alert">
      <p>{status === 'not_ready' ? t('lobby', 'public_not_ready') : t('lobby', 'public_error')}</p>
      <Button variant="soft" size="sm" onClick={onRetry}>{t('lobby', 'public_retry')}</Button>
    </div>
  )
}

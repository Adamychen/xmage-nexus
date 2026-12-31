import { useMemo, useState } from 'react'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import Tabs from '../ui/Tabs'
import type { UsersView } from '../net/types'
import { getRankInfo, getRankLabel, getTierName, playerRankRating, RANK_TIERS_CONFIG } from './ranking'
import { parseMatchHistory } from './matchHistory'
import RankEmblem from './RankEmblem'
import RankingHistory from './RankingHistory'
import RankTiers, { tierRange, type RankColumn } from './RankTiers'
import CountryFlag from './CountryFlag'
import AvatarImage from './AvatarImage'
import { isUserInGame } from './lobbyUtils'
import { useTranslation } from '../i18n'
import '../menu/menuLayout.css'
import './RankingView.css'

interface RankingViewProps {
  users: UsersView[]
  currentUsername: string
  onInspectUser: (username: string) => void
}

type RankFormat = 'constructed' | 'limited'
type RankSource = 'room' | 'history'

function rankRoom(users: UsersView[], limited: boolean) {
  return users
    .map((user) => {
      const tourneys = limited && user.tourneyHistory && user.tourneyHistory !== '0' ? user.tourneyHistory : null
      return {
        name: user.userName,
        user,
        rating: playerRankRating(user, limited),
        position: 0,
        stats: parseMatchHistory(tourneys ?? user.matchHistory),
        quits: limited && user.tourneyQuitRatio > 0 ? user.tourneyQuitRatio : (user.matchQuitRatio ?? 0),
      }
    })
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || a.quits - b.quits)
    .map((player, i) => ({ ...player, position: i + 1 }))
}

type RoomPlayer = ReturnType<typeof rankRoom>[number]

export default function RankingView({ users, currentUsername, onInspectUser }: RankingViewProps) {
  const { t } = useTranslation()
  const [searchQuery, setSearchQuery] = useState('')
  const [format, setFormat] = useState<RankFormat>('constructed')
  const [source, setSource] = useState<RankSource>('room')
  const limited = format === 'limited'

  const room = useMemo(() => rankRoom(users, limited), [users, limited])
  const query = searchQuery.trim().toLowerCase()
  const shown = query ? room.filter((p) => p.name.toLowerCase().includes(query)) : room
  const isMe = (p: { name: string }) => p.name.toLowerCase() === currentUsername.toLowerCase()
  const me = room.find(isMe)
  const myRank = me?.rating ? getRankInfo(me.rating) : null

  const columns: RankColumn<RoomPlayer>[] = [
    { id: 'matches', label: t('lobby', 'leaderboard_history_matches'), optional: true, render: (p) => p.stats.formattedHistory },
    {
      id: 'quits',
      label: t('lobby', 'rank_quits'),
      optional: true,
      render: (p) => (p.stats.total > 0
        ? <span title={t('lobby', 'leaderboard_fair_play_hint', { ratio: String(p.quits) })}>{p.quits}%</span>
        : <span title={t('lobby', 'leaderboard_no_games_hint')}>—</span>),
    },
    {
      id: 'status',
      label: t('lobby', 'leaderboard_col_status'),
      render: (p) => (isUserInGame(p.user.infoGames)
        ? <span className="status-playing"><Icon name="swords" size={13} /> {t('lobby', 'in_game')}</span>
        : <span className="status-idle">{t('lobby', 'in_lobby')}</span>),
    },
  ]

  return (
    <div className="ranking-view">
      <div className="ranking-main">
        <div className="menu-toolbar">
          <div className="menu-toolbar-row">
            <h1 className="menu-title">{t('lobby', 'nav_ranking')}</h1>
            <Tabs<RankFormat>
              variant="segmented"
              className="rank-format-tabs"
              label={t('lobby', 'filter_format_label')}
              value={format}
              onChange={setFormat}
              items={[
                { id: 'constructed', label: t('lobby', 'leaderboard_format_constructed') },
                { id: 'limited', label: t('lobby', 'leaderboard_format_limited') },
              ]}
            />
          </div>
          <div className="menu-toolbar-row">
            <Tabs<RankSource>
              variant="segmented"
              label={t('lobby', 'nav_ranking')}
              value={source}
              onChange={setSource}
              items={[
                { id: 'room', label: `${t('lobby', 'leaderboard_top_room')} (${users.length})` },
                { id: 'history', label: t('lobby', 'leaderboard_source_history') },
              ]}
            />
            <label className="menu-search">
              <Icon name="search" size={15} />
              <input
                type="search"
                placeholder={t('lobby', 'leaderboard_search_placeholder')}
                aria-label={t('lobby', 'leaderboard_search_placeholder')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </label>
          </div>
        </div>
        <div className="ranking-scroll">
          {source === 'history' ? (
            <RankingHistory format={format} searchQuery={searchQuery} />
          ) : (
            <RankTiers
              players={shown}
              columns={columns}
              isMe={isMe}
              onOpen={(p) => onInspectUser(p.name)}
              renderPlayer={(p) => (
                <>
                  <AvatarImage avatarId={p.user.avatarId} username={p.name} />
                  <CountryFlag flagName={p.user.flagName} />
                  <Button variant="link" className="leaderboard-user-name" title={`${t('lobby', 'view_profile_hint')} ${p.name}`}>{p.name}</Button>
                  {isMe(p) && <span className="me-badge">{t('game', 'you')}</span>}
                </>
              )}
            />
          )}
        </div>
      </div>

      <aside className="rank-guide" aria-label={t('lobby', 'leaderboard_rank_guide')}>
        {me && myRank && (
          <div className="rank-mine" style={{ ['--rank' as string]: myRank.color }}>
            <RankEmblem tier={myRank.tier} />
            <div>
              <p className="rank-mine-name">{getRankLabel(myRank, t)}</p>
              <p className="rank-mine-place">
                <b>{me.rating}</b> · <b>#{me.position}</b> {t('lobby', 'rank_room_position')}
              </p>
            </div>
            {myRank.nextTier && (
              <div className="rank-mine-next">
                <span className="rank-mine-bar" aria-hidden="true"><i style={{ width: `${myRank.progressPercent}%` }} /></span>
                {t('lobby', 'leaderboard_progress_to', { tier: getTierName(myRank.nextTier, t) })}: {myRank.nextTierMinElo}
              </div>
            )}
          </div>
        )}
        <ol className="rank-guide-ladder">
          {[...RANK_TIERS_CONFIG].reverse().map((tier) => (
            <li
              key={tier.tier}
              className={`rank-guide-tier${myRank?.tier === tier.tier ? ' is-mine' : ''}`}
              aria-current={myRank?.tier === tier.tier || undefined}
              style={{ ['--rank' as string]: tier.color }}
            >
              <RankEmblem tier={tier.tier} />
              <span className="rank-guide-name">{getTierName(tier.tier, t)}</span>
              <span className="rank-guide-range">{tierRange(tier)}</span>
            </li>
          ))}
        </ol>
        <p className="rank-guide-note">{t('lobby', 'rank_division_note')}</p>
      </aside>
    </div>
  )
}

import type { ReactNode } from 'react'
import { useTranslation } from '../i18n'
import EmptyState from '../ui/EmptyState'
import Icon from '../ui/Icon'
import RankEmblem from './RankEmblem'
import { getRankInfo, getTierName, RANK_TIERS_CONFIG, type RankTier } from './ranking'
import './RankingView.css'

export interface RankColumn<T> {
  id: string
  label: string
  optional?: boolean
  render: (player: T) => ReactNode
}

export interface RankedPlayer {
  name: string
  rating: number | null
  position: number
}

type TierGroup<T> = { tier: RankTier | null; players: T[] }

const TIERS_DOWN = [...RANK_TIERS_CONFIG].reverse()

function groupByTier<T extends RankedPlayer>(players: T[]): TierGroup<T>[] {
  const tierOf = (p: T) => (p.rating === null ? null : getRankInfo(p.rating).tier)
  return [...TIERS_DOWN.map((c) => c.tier), null]
    .map((tier) => ({ tier, players: players.filter((p) => tierOf(p) === tier) }))
    .filter((group) => group.players.length > 0)
}

export function tierRange(tier: (typeof RANK_TIERS_CONFIG)[number]): string {
  return tier.tier === 'MYTHIC' ? `${tier.minElo}+` : `${tier.minElo} – ${tier.maxElo}`
}

function Position({ player }: { player: RankedPlayer }) {
  if (player.rating === null) return <>—</>
  if (player.position > 3) return <>{player.position}</>
  return (
    <span className={`pos-medal pos-medal--${player.position}`}>
      <Icon name="medal" size={15} /> {player.position}
    </span>
  )
}

export default function RankTiers<T extends RankedPlayer>({ players, columns, renderPlayer, isMe, onOpen }: {
  players: T[]
  columns: RankColumn<T>[]
  renderPlayer: (player: T) => ReactNode
  isMe?: (player: T) => boolean
  onOpen?: (player: T) => void
}) {
  const { t } = useTranslation()
  if (players.length === 0) return <EmptyState>{t('lobby', 'leaderboard_no_results')}</EmptyState>

  return (
    <>
      {groupByTier(players).map(({ tier, players: rows }) => {
        const config = RANK_TIERS_CONFIG.find((c) => c.tier === tier)
        const name = tier ? getTierName(tier, t) : t('lobby', 'rank_unrated')
        return (
          <section key={tier ?? 'unrated'} className="rank-tier" style={{ ['--rank' as string]: config?.color ?? 'var(--fg-2)' }}>
            <h2>
              {tier && <RankEmblem tier={tier} />}
              <span className="rank-tier-name">{name}</span>
              {config && <span className="rank-tier-range">{tierRange(config)}</span>}
            </h2>
            <table className="leaderboard-table" aria-label={name}>
              <thead>
                <tr>
                  <th scope="col" className="pos-cell">{t('lobby', 'leaderboard_col_pos')}</th>
                  <th scope="col" className="user-cell">{t('lobby', 'leaderboard_col_player')}</th>
                  <th scope="col" className="division-cell">{t('lobby', 'rank_division')}</th>
                  <th scope="col">{t('lobby', 'leaderboard_col_elo')}</th>
                  {columns.map((c) => <th key={c.id} scope="col" className={c.optional ? 'is-optional' : undefined}>{c.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr
                    key={p.name}
                    className={`leaderboard-row${isMe?.(p) ? ' is-me' : ''}${onOpen ? ' is-link' : ''}`}
                    onClick={onOpen ? () => onOpen(p) : undefined}
                  >
                    <td className="pos-cell"><Position player={p} /></td>
                    <td className="user-cell"><div className="user-cell-wrap">{renderPlayer(p)}</div></td>
                    <td className="division-cell">
                      {p.rating !== null && tier !== 'MYTHIC' && <b className="rank-division">{getRankInfo(p.rating).subTier}</b>}
                    </td>
                    <td className="elo-cell">{p.rating ?? '—'}</td>
                    {columns.map((c) => <td key={c.id} className={c.optional ? 'is-optional' : undefined}>{c.render(p)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )
      })}
    </>
  )
}

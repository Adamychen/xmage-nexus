import { useCallback, useEffect, useMemo, useState } from 'react'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import Icon from '../ui/Icon'
import IconButton from '../ui/IconButton'
import Tabs from '../ui/Tabs'
import type { MatchView, UsersView } from '../net/types'
import { getFinishedMatches, replayGame } from '../net/commands'
import { plural, t as tStatic, useTranslation } from '../i18n'
import MatchDetails from './MatchDetails'
import { groupByDay } from './matchDays'
import { MatchArt, MatchFormat, MatchRow } from './MatchRow'
import './History.css'

export interface ParsedPlayerScore {
  name: string
  wins: number
  losses: number
  draws?: number
  quit?: boolean
  timeoutType?: 'timer' | 'idle' | null
  isWinner?: boolean
}

export function parseMatchResult(result?: string, players?: string): ParsedPlayerScore[] {
  if (!result && !players) return []
  const parts = (result || '').split(',').map((s) => s.trim()).filter(Boolean)
  const playerList = (players || '').split(',').map((s) => s.trim()).filter(Boolean)

  if (parts.length === 0) {
    return playerList.map((p) => ({
      name: p.replace(/\[(timer|idle|quit)\]/i, '').trim(),
      wins: 0,
      losses: 0,
      quit: /\[(timer|idle|quit)\]/i.test(p),
      timeoutType: /\[timer\]/i.test(p) ? 'timer' : /\[idle\]/i.test(p) ? 'idle' : null,
    }))
  }

  const scores: ParsedPlayerScore[] = []
  let maxWins = -1

  for (const part of parts) {
    const match = part.match(/^(.*?)\s*\[(\d+)-(\d+)(?:-(\d+))?\]$/)
    if (match) {
      const name = match[1].trim()
      const wins = parseInt(match[2], 10)
      // Server format: [wins-losses] or, when the match had draws, [wins-draws-losses]
      const draws = match[4] !== undefined ? parseInt(match[3], 10) : 0
      const losses = parseInt(match[4] !== undefined ? match[4] : match[3], 10)
      if (wins > maxWins) maxWins = wins
      scores.push({ name, wins, losses, draws })
    } else {
      const plainName = part.replace(/\[.*?\]/g, '').trim()
      scores.push({ name: plainName || part, wins: 0, losses: 0 })
    }
  }

  for (const raw of playerList) {
    const marker = raw.match(/\[(timer|idle|quit)\]/i)?.[1]?.toLowerCase()
    if (!marker) continue
    const name = raw.replace(/\[(timer|idle|quit)\]/i, '').trim().toLowerCase()
    const score = scores.find((s) => s.name.toLowerCase() === name)
    if (score) {
      score.quit = true
      score.timeoutType = marker === 'timer' ? 'timer' : marker === 'idle' ? 'idle' : null
    }
  }

  if (scores.length >= 2 && maxWins > 0) {
    const topScorers = scores.filter((s) => s.wins === maxWins)
    if (topScorers.length === 1) {
      topScorers[0].isWinner = true
    }
  }

  return scores
}

function PlayerQuitTag({ score }: { score: ParsedPlayerScore }) {
  if (!score.quit) return null
  return (
    <span className="player-quit-tag">
      {score.timeoutType === 'timer'
        ? (<><Icon name="clock" size={11} /> {tStatic('lobby', 'match_quit_timeout')}</>)
        : score.timeoutType === 'idle'
        ? (<><Icon name="moon" size={11} /> {tStatic('lobby', 'match_quit_idle')}</>)
        : (<><Icon name="logout" size={11} /> {tStatic('lobby', 'match_quit_abandon')}</>)}
    </span>
  )
}

export function formatMatchDuration(startTime?: number | string, endTime?: number | string): string {
  if (!startTime || !endTime) return ''
  const start = typeof startTime === 'string' ? new Date(startTime).getTime() : startTime
  const end = typeof endTime === 'string' ? new Date(endTime).getTime() : endTime
  if (isNaN(start) || isNaN(end) || end <= start) return ''
  const diffSec = Math.floor((end - start) / 1000)
  const mins = Math.floor(diffSec / 60)
  const secs = diffSec % 60
  if (mins < 60) {
    return `${mins}m ${secs}s`
  }
  const hours = Math.floor(mins / 60)
  const remMins = mins % 60
  return `${hours}h ${remMins}m`
}

export function formatRelativeTime(timestamp?: number | string): string {
  if (!timestamp) return ''
  const time = typeof timestamp === 'string' ? new Date(timestamp).getTime() : timestamp
  if (isNaN(time)) return ''
  const diffSec = Math.floor((Date.now() - time) / 1000)
  if (diffSec < 60) return tStatic('lobby', 'time_just_now')
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return tStatic('lobby', 'time_ago_m', { count: String(diffMin) })
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return tStatic('lobby', 'time_ago_h', { count: String(diffHours) })
  const diffDays = Math.floor(diffHours / 24)
  return tStatic('lobby', 'time_ago_d', { count: String(diffDays) })
}

type ServerFilter = 'all' | 'mine' | 'ranked' | 'tournament'

const REFRESH_MS = 10_000

const timeOf = (value?: number | string) => (typeof value === 'string' ? new Date(value).getTime() : value) || 0

const endOf = (m: MatchView) => timeOf(m.endTime) || timeOf(m.startTime)

interface FinishedMatchesPanelProps {
  roomId?: string
  users?: Map<string, UsersView>
  username?: string
  onInspectUser?: (username: string) => void
}

export default function FinishedMatchesPanel({ roomId, users, username = '', onInspectUser = () => undefined }: FinishedMatchesPanelProps) {
  const { t, lang } = useTranslation()
  const [matches, setMatches] = useState<MatchView[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [filter, setFilter] = useState<ServerFilter>('all')
  const [replayingGameId, setReplayingGameId] = useState<string | null>(null)
  const [openKey, setOpenKey] = useState<string | null>(null)

  const fetchMatches = useCallback(async () => {
    setLoading(true)
    try {
      setMatches(await getFinishedMatches(roomId))
    } catch {
      setMatches((current) => current ?? [])
    } finally {
      setLoading(false)
    }
  }, [roomId])

  useEffect(() => {
    void fetchMatches()
    const interval = setInterval(() => void fetchMatches(), REFRESH_MS)
    return () => clearInterval(interval)
  }, [fetchMatches])

  const rows = useMemo(() => {
    const q = searchQuery.toLowerCase().trim()
    const me = username.toLowerCase()
    return (matches ?? [])
      .map((match, index) => ({
        key: match.matchId || match.tableId || `match-${index}`,
        match,
        scores: parseMatchResult(match.result, match.players),
      }))
      .filter(({ match, scores }) => {
        if (filter === 'ranked' && !match.rated) return false
        if (filter === 'tournament' && !match.isTournament) return false
        if (filter === 'mine' && !scores.some((s) => s.name.toLowerCase() === me)) return false
        return !q || [match.matchName, match.gameType, match.deckType, match.players, match.result].some((text) => text?.toLowerCase().includes(q))
      })
      .sort((a, b) => endOf(b.match) - endOf(a.match))
  }, [matches, filter, searchQuery, username])

  const handleReplay = async (gameId: string) => {
    setReplayingGameId(gameId)
    try {
      await replayGame(gameId)
    } finally {
      setTimeout(() => setReplayingGameId(null), 1000)
    }
  }

  const userOf = (name: string) => users?.get(name.toLowerCase())
  const titleOf = (scores: ParsedPlayerScore[], match: MatchView) => {
    const winner = scores.find((s) => s.isWinner)
    if (!winner) return <>{scores.map((s) => s.name).join(', ') || match.result || t('lobby', 'match_no_result')}</>
    const others = scores.filter((s) => s !== winner).map((s) => s.name).join(', ')
    return <>{winner.name} <span className="match-title-rest">{t('lobby', 'staging_vs').toLowerCase()} {others}</span></>
  }
  const resultOf = (scores: ParsedPlayerScore[]) => {
    if (scores.length === 2) return `${Math.max(scores[0].wins, scores[1].wins)}-${Math.min(scores[0].wins, scores[1].wins)}`
    return t('lobby', 'match_concluded')
  }
  const tagsOf = (match: MatchView) => [match.rated && t('lobby', 'tag_rated'), match.isTournament && t('lobby', 'tournament_badge')].filter((tag) => typeof tag === 'string')
  const open = rows.find((row) => row.key === openKey)

  return (
    <div className="finished-matches-panel">
      <div className="history-filters">
        <Tabs<ServerFilter>
          variant="segmented"
          label={t('lobby', 'history_server')}
          value={filter}
          onChange={setFilter}
          items={[
            { id: 'all', label: t('lobby', 'matches_filter_all', { count: matches?.length ?? 0 }) },
            { id: 'mine', label: t('lobby', 'history_filter_mine') },
            { id: 'ranked', label: t('lobby', 'tag_rated') },
            { id: 'tournament', label: t('lobby', 'tournament_badge') },
          ]}
        />
        <label className="menu-search history-search">
          <Icon name="search" size={15} />
          <input
            type="search"
            value={searchQuery}
            placeholder={t('lobby', 'history_search')}
            aria-label={t('lobby', 'history_search')}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </label>
        <IconButton icon="refresh" size="md" label={t('common', 'refresh')} disabled={loading} onClick={() => void fetchMatches()} />
      </div>

      {groupByDay(rows, (row) => endOf(row.match), lang).map((day) => (
        <section key={day.key} className="history-day">
          <h2>{day.label}</h2>
          <ul>
            {day.items.map(({ key, match, scores }) => (
              <MatchRow
                key={key}
                art={<MatchArt deckType={match.deckType} icon="swords" />}
                title={titleOf(scores, match)}
                line={(
                  <>
                    <MatchFormat deckType={match.deckType} />
                    <span>{[...tagsOf(match), formatMatchDuration(match.startTime, match.endTime)].filter(Boolean).join(' · ')}</span>
                  </>
                )}
                people={scores.map((s) => ({ name: s.name, avatarId: userOf(s.name)?.avatarId, won: s.isWinner }))}
                result={<span className="match-result">{resultOf(scores)}</span>}
                when={formatRelativeTime(match.endTime || match.startTime)}
                onOpen={() => setOpenKey(key)}
              />
            ))}
          </ul>
        </section>
      ))}

      {matches === null && <EmptyState>{t('common', 'loading')}</EmptyState>}
      {matches?.length === 0 && <EmptyState size="lg" icon="inbox" title={t('lobby', 'matches_empty')} />}
      {matches && matches.length > 0 && rows.length === 0 && <EmptyState>{t('lobby', 'history_no_match')}</EmptyState>}

      {open && (
        <MatchDetails
          title={open.match.matchName || open.match.gameType || t('lobby', 'history_details')}
          deckType={open.match.deckType}
          facts={[...tagsOf(open.match), formatMatchDuration(open.match.startTime, open.match.endTime), formatRelativeTime(open.match.endTime || open.match.startTime)]}
          players={open.scores.map((s) => ({
            name: s.name,
            avatarId: userOf(s.name)?.avatarId,
            user: userOf(s.name),
            won: s.isWinner,
            note: <PlayerQuitTag score={s} />,
            score: { value: s.wins },
          }))}
          actions={open.match.games?.length
            ? open.match.games.map((gameId, i) => (
              <Button key={gameId} icon="play" disabled={replayingGameId === gameId} onClick={() => void handleReplay(gameId)}>
                {replayingGameId === gameId ? t('common', 'loading') : plural('lobby', 'match_replay', open.match.games!.length, { number: String(i + 1) })}
              </Button>
            ))
            : undefined}
          onInspectUser={onInspectUser}
          onClose={() => setOpenKey(null)}
        />
      )}
    </div>
  )
}

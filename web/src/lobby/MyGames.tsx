import { useMemo, useState } from 'react'
import type { CardRef } from '../cards/scryfallCards'
import { DeckResults } from '../decks/DeckStats'
import type { UsersView } from '../net/types'
import { computeStats, type MatchRecord, type MatchResult } from '../system/matchHistory'
import { toBcp47Locale, useTranslation } from '../i18n'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import Select from '../ui/Select'
import Tabs from '../ui/Tabs'
import { formatDisplayName } from './formatFamily'
import MatchDetails, { type MatchDetailsPlayer } from './MatchDetails'
import { clockTime, groupByDay } from './matchDays'
import { MatchArt, MatchFormat, MatchRow } from './MatchRow'

const PAGE = 40
const STRIP = 20
const ANY = ''

function ResultTag({ result }: { result: MatchResult }) {
  const { t } = useTranslation()
  return <span className={`match-result is-${result}`}>{t('lobby', result === 'win' ? 'stats_result_win' : 'stats_result_loss')}</span>
}

export default function MyGames({
  records, coverOf, users, username, avatarId, onInspectUser, onShowServer,
}: {
  records: MatchRecord[]
  coverOf: (deckName: string | null) => CardRef | null
  users: Map<string, UsersView>
  username: string
  avatarId?: number | null
  onInspectUser: (username: string) => void
  onShowServer: () => void
}) {
  const { t, lang } = useTranslation()
  const [result, setResult] = useState<'all' | MatchResult>('all')
  const [format, setFormat] = useState(ANY)
  const [limit, setLimit] = useState(PAGE)
  const [openId, setOpenId] = useState<string | null>(null)

  const formats = useMemo(() => [...new Set(records.flatMap((r) => (r.format ? [r.format] : [])))].sort(), [records])
  const inFormat = useMemo(() => (format === ANY ? records : records.filter((r) => r.format === format)), [records, format])
  const shown = useMemo(() => (result === 'all' ? inFormat : inFormat.filter((r) => r.result === result)), [inFormat, result])
  const { overall } = useMemo(() => computeStats(inFormat), [inFormat])
  const turns = inFormat.flatMap((r) => (r.turns ? [r.turns] : []))
  const averageTurns = turns.length > 0 ? Math.round(turns.reduce((sum, n) => sum + n, 0) / turns.length) : null
  const open = records.find((r) => r.id === openId)
  const userOf = (name: string) => users.get(name.toLowerCase())
  const turnsText = (r: MatchRecord) => (r.turns ? t('lobby', 'history_turns', { count: r.turns }) : '')

  if (records.length === 0) {
    return (
      <EmptyState
        icon="history"
        size="lg"
        title={t('lobby', 'stats_empty')}
        action={<Button variant="subtle" onClick={onShowServer}>{t('lobby', 'history_see_server')}</Button>}
      >
        {t('lobby', 'history_kept_here')}
      </EmptyState>
    )
  }

  const playersOf = (r: MatchRecord): MatchDetailsPlayer[] => [
    {
      name: username,
      avatarId,
      user: userOf(username),
      deckName: r.deckName,
      won: r.result === 'win',
      score: r.life === null ? undefined : { value: r.life, label: t('game', 'life') },
    },
    ...r.opponents.map((name) => ({
      name,
      avatarId: userOf(name)?.avatarId,
      user: userOf(name),
      won: r.result === 'loss' && r.opponents.length === 1,
    })),
  ]

  return (
    <>
      <div className="history-summary">
        <div className="history-rate">
          <b>{`${Math.round(overall.winRate * 100)}%`}</b>
          <span>
            {t('lobby', 'stats_winrate')}
            <small>{t('decks', 'stats_record', { wins: overall.wins, losses: overall.losses })}</small>
          </span>
        </div>
        <div className="history-strip">
          <DeckResults results={inFormat.slice(0, STRIP).map((r) => r.result).reverse()} />
          <small>{t('lobby', 'history_last_games')}</small>
        </div>
        {averageTurns !== null && (
          <div className="history-rate">
            <span>{t('lobby', 'history_average')}<small>{t('lobby', 'history_turns', { count: averageTurns })}</small></span>
          </div>
        )}
      </div>

      <div className="history-filters">
        <Tabs<'all' | MatchResult>
          variant="segmented"
          label={t('lobby', 'match_result_label')}
          value={result}
          onChange={setResult}
          items={[
            { id: 'all', label: t('lobby', 'matches_filter_all', { count: inFormat.length }) },
            { id: 'win', label: t('lobby', 'stats_wins') },
            { id: 'loss', label: t('lobby', 'stats_losses') },
          ]}
        />
        {formats.length > 1 && (
          <Select
            className="history-format"
            aria-label={t('lobby', 'filter_format_label')}
            value={format}
            onChange={setFormat}
            options={[{ value: ANY, label: t('lobby', 'history_any_format') }, ...formats.map((f) => ({ value: f, label: formatDisplayName(f) }))]}
          />
        )}
      </div>

      {groupByDay(shown.slice(0, limit), (r) => r.endedAt, lang).map((day) => (
        <section key={day.key} className="history-day">
          <h2>{day.label}</h2>
          <ul>
            {day.items.map((r) => (
              <MatchRow
                key={r.id}
                art={<MatchArt card={coverOf(r.deckName)} deckType={r.format} />}
                title={r.deckName ?? t('lobby', 'stats_unknown_deck')}
                line={<><MatchFormat deckType={r.format} /><span>{turnsText(r)}</span></>}
                people={r.opponents.map((name) => ({ name, avatarId: userOf(name)?.avatarId }))}
                peopleText={r.opponents.join(', ')}
                result={<ResultTag result={r.result} />}
                when={clockTime(r.endedAt, lang)}
                onOpen={() => setOpenId(r.id)}
              />
            ))}
          </ul>
        </section>
      ))}
      {shown.length === 0 && <EmptyState>{t('lobby', 'history_none_here')}</EmptyState>}
      {shown.length > limit && (
        <Button variant="subtle" className="history-more" onClick={() => setLimit(limit + PAGE)}>{t('lobby', 'history_more')}</Button>
      )}

      {open && (
        <MatchDetails
          title={open.deckName ?? t('lobby', 'stats_unknown_deck')}
          deckType={open.format}
          card={coverOf(open.deckName)}
          facts={[turnsText(open), new Date(open.endedAt).toLocaleString(toBcp47Locale(lang), { dateStyle: 'medium', timeStyle: 'short' })]}
          result={<ResultTag result={open.result} />}
          players={playersOf(open)}
          onInspectUser={onInspectUser}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  )
}

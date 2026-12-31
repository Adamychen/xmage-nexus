import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Button from '../ui/Button'
import { readReplayFile, startReplay } from '../game/replayFile'
import Tabs from '../ui/Tabs'
import { useTranslation } from '../i18n'
import { matchHistoryStore, type MatchRecord } from '../system/matchHistory'
import type { UsersView } from '../net/types'
import FinishedMatchesPanel from './FinishedMatchesPanel'
import MyGames from './MyGames'
import WinRates from './WinRates'
import { useDeckCovers } from './useDeckCovers'
import '../menu/menuLayout.css'
import './History.css'

type Source = 'games' | 'rates' | 'server'

interface MatchesSectionProps {
  users: UsersView[]
  username: string
  avatarId?: number | null
  onInspectUser: (username: string) => void
}

export default function MatchesSection({ users, username, avatarId, onInspectUser }: MatchesSectionProps) {
  const { t } = useTranslation()
  const [source, setSource] = useState<Source>('games')
  const [records, setRecords] = useState<MatchRecord[] | null>(null)
  const [replayError, setReplayError] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const coverOf = useDeckCovers()
  const usersByName = useMemo(() => new Map(users.map((u) => [u.userName.toLowerCase(), u])), [users])

  const reload = useCallback(() => {
    matchHistoryStore.list().then(setRecords, () => setRecords([]))
  }, [])
  useEffect(reload, [reload])

  const openFile = async (file: File | undefined) => {
    if (!file) return
    const replay = await readReplayFile(file)
    setReplayError(!replay)
    if (replay) startReplay(replay)
  }

  return (
    <div className="history">
      <div className="menu-toolbar">
        <div className="menu-toolbar-row">
          <h1 className="menu-title">{t('lobby', 'nav_history')}</h1>
          <Tabs<Source>
            variant="segmented"
            label={t('lobby', 'nav_history')}
            value={source}
            onChange={setSource}
            className="history-tabs"
            items={[
              { id: 'games', label: t('lobby', 'history_games') },
              { id: 'rates', label: t('lobby', 'history_winrates') },
              { id: 'server', label: t('lobby', 'history_server') },
            ]}
          />
          <div className="menu-toolbar-end">
            {replayError && (
              <span className="history-replay-error" role="alert" data-testid="replay-invalid">{t('game', 'replay_invalid')}</span>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".json,.gz,application/json,application/gzip"
              hidden
              data-testid="replay-file-input"
              onChange={(e) => {
                void openFile(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            <Button variant="subtle" icon="upload" data-testid="replay-open" title={t('game', 'replay_open_hint')} onClick={() => fileRef.current?.click()}>
              {t('game', 'replay_open')}
            </Button>
          </div>
        </div>
      </div>
      <div className="history-scroll">
        <div className="history-column">
          {source === 'server' && <FinishedMatchesPanel users={usersByName} username={username} onInspectUser={onInspectUser} />}
          {source === 'games' && records && (
            <MyGames records={records} coverOf={coverOf} users={usersByName} username={username} avatarId={avatarId} onInspectUser={onInspectUser} onShowServer={() => setSource('server')} />
          )}
          {source === 'rates' && records && <WinRates records={records} coverOf={coverOf} users={usersByName} onCleared={reload} />}
        </div>
      </div>
    </div>
  )
}

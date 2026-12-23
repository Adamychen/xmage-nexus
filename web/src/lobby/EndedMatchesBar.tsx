import Button from '../ui/Button'
import Icon from '../ui/Icon'
import { switchToGame, useStore } from '../state/store'
import { matchLabel } from '../game/MatchSwitcher'
import { useTranslation } from '../i18n'
import './ActiveTablesBar.css'

/** Matches that ended while their player was in the lobby (GME-6). */
export default function EndedMatchesBar() {
  const { t } = useTranslation()
  const matches = useStore((s) => s.matches)
  const ended = Object.values(matches).filter((m) => m.ended)
  if (ended.length === 0) return null
  return (
    <div className="active-tables-bar" data-testid="ended-matches-bar" role="status">
      {ended.map((m) => (
        <div key={m.gameId} className="active-table-strip state-ready" data-testid={`ended-match-${m.gameId}`}>
          <div className="active-table-info">
            <div className="active-table-badge-row">
              <span className="active-status-badge state-ready">
                <Icon name="flag" size={12} /> {t('game', 'match_finished')}
              </span>
            </div>
            <div className="active-table-title-row">
              <span className="active-table-name">{matchLabel(m)}</span>
            </div>
          </div>
          <div className="active-table-actions">
            <Button variant="soft" size="sm" data-testid="btn-ended-match" onClick={() => void switchToGame(m.gameId)}>
              {t('game', 'go_to_match', { name: matchLabel(m) })}
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}

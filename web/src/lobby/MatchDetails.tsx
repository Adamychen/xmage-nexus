import type { ReactNode } from 'react'
import type { CardRef } from '../cards/scryfallCards'
import { useCardArtUrl } from '../decks/useCardArtUrl'
import type { UsersView } from '../net/types'
import { useTranslation } from '../i18n'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'
import Icon from '../ui/Icon'
import Modal from '../ui/Modal'
import AvatarImage from './AvatarImage'
import { formatDisplayName, formatFamily } from './formatFamily'
import type { MatchPerson } from './MatchRow'
import RankBadge from './RankBadge'
import { playerRankRating } from './ranking'
import { tableArtCard } from './tableArt'

export interface MatchDetailsPlayer extends MatchPerson {
  note?: ReactNode
  deckName?: string | null
  user?: UsersView
  score?: { value: number; label?: string }
}

export default function MatchDetails({
  title, deckType, card, facts, result, players, actions, onInspectUser, onClose,
}: {
  title: string
  deckType?: string | null
  card?: CardRef | null
  facts: string[]
  result?: ReactNode
  players: MatchDetailsPlayer[]
  actions?: ReactNode
  onInspectUser: (username: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const art = useCardArtUrl(card ?? tableArtCard(deckType))
  const limited = formatFamily({ deckType: deckType ?? '' }) === 'limited'

  return (
    <Modal
      backdropClassName="dlg-backdrop"
      dialogClassName="dlg-panel match-details"
      labelledBy="match-details-title"
      testId="match-details"
      onEscape={onClose}
      onBackdropClick={onClose}
    >
      <header className="match-details-head board-surface">
        {art && <img src={art} alt="" />}
        <CloseButton size="md" className="match-details-close" onClick={onClose} />
        {result}
        <h2 id="match-details-title">{title}</h2>
        <p>{[formatDisplayName(deckType ?? ''), ...facts].filter(Boolean).join(' · ')}</p>
      </header>
      <div className="match-details-body dlg-scroll-edge">
        <h3>{t('lobby', 'history_players')}</h3>
        <ul>
          {players.map((p, i) => {
            const rating = playerRankRating(p.user, limited)
            return (
              <li key={`${p.name}-${i}`} className={p.won ? 'is-winner' : ''}>
                <AvatarImage avatarId={p.avatarId} username={p.name} size="large" />
                <span className="match-details-player">
                  <span>
                    <Button variant="link" className="match-details-name" onClick={() => onInspectUser(p.name)}>{p.name}</Button>
                    {rating !== null && <RankBadge elo={rating} />}
                  </span>
                  {p.deckName && <small>{p.deckName}</small>}
                  {p.note}
                </span>
                {p.won && <span className="match-details-won"><Icon name="crown" size={15} /> {t('lobby', 'history_winner')}</span>}
                {p.score && (
                  <span className="match-details-score"><b>{p.score.value}</b>{p.score.label && <small>{p.score.label}</small>}</span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      {actions && <footer className="match-details-actions">{actions}</footer>}
    </Modal>
  )
}

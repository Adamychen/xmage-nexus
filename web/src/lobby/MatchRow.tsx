import type { ReactNode } from 'react'
import AvatarImage from './AvatarImage'
import { formatDisplayName, formatFamily } from './formatFamily'
import { tableArtCard } from './tableArt'
import { useCardArtUrl } from '../decks/useCardArtUrl'
import type { CardRef } from '../cards/scryfallCards'
import Icon from '../ui/Icon'

const SHOWN_AVATARS = 4

export interface MatchPerson {
  name: string
  avatarId?: number | null
  won?: boolean
}

export function MatchArt({ card, deckType, icon = 'layers' }: { card?: CardRef | null; deckType?: string | null; icon?: 'layers' | 'swords' }) {
  const url = useCardArtUrl(card ?? tableArtCard(deckType))
  return url
    ? <img className="match-art" src={url} alt="" loading="lazy" />
    : <span className="match-art match-art--none" aria-hidden="true"><Icon name={icon} size={20} /></span>
}

export function MatchFormat({ deckType }: { deckType?: string | null }) {
  if (!deckType) return null
  return (
    <span className={`match-format fmt-${formatFamily({ deckType })}`} title={deckType}>{formatDisplayName(deckType)}</span>
  )
}

export function MatchRow({
  art, title, line, people, peopleText, result, when, onOpen,
}: {
  art: ReactNode
  title: ReactNode
  line: ReactNode
  people: MatchPerson[]
  peopleText?: string
  result: ReactNode
  when: string
  onOpen: () => void
}) {
  return (
    <li>
      <button type="button" className="match-row" onClick={onOpen}>
        {art}
        <span className="match-main">
          <span className="match-title">{title}</span>
          <span className="match-line">{line}</span>
        </span>
        <span className="match-people">
          {people.slice(0, SHOWN_AVATARS).map((p, i) => (
            <AvatarImage key={`${p.name}-${i}`} avatarId={p.avatarId} username={p.name} className={p.won ? 'is-winner' : ''} />
          ))}
          {peopleText && <span className="match-people-names">{peopleText}</span>}
        </span>
        <span className="match-end">
          {result}
          <span className="match-when">{when}</span>
        </span>
        <span className="match-open"><Icon name="chevronRight" size={16} /></span>
      </button>
    </li>
  )
}

import type { TableView, UsersView } from '../net/types'
import Icon from '../ui/Icon'
import AvatarImage from './AvatarImage'
import CountryFlag from './CountryFlag'
import FriendMark from './FriendMark'
import RankBadge from './RankBadge'
import { useTranslation } from '../i18n'
import { clickableProps } from '../ui/clickable'
import { fallbackActionUser, formatSeatHistory, tableOwnerName } from './lobbyUtils'
import { listHas, usePlayerLists } from './playerLists'
import { aiName, isHumanSeat } from './tableModel'
import './TableSeats.css'

interface Props {
  table: TableView
  users: UsersView[]
  username?: string
  avatarId?: number
  onSelectUser: (u: UsersView) => void
}

export default function TableSeats({ table, users, username, avatarId, onSelectUser }: Props) {
  const { t } = useTranslation()
  const { friends } = usePlayerLists()
  const seats = table.seats ?? []
  const ownerName = tableOwnerName(table).toLowerCase()

  return (
    <div className={`seat-mats${seats.length > 4 ? ' is-many' : ''}`} style={{ ['--seat-cols' as string]: seats.length > 4 ? Math.ceil(seats.length / 2) : seats.length }}>
      {seats.map((s, i) => {
        const isHuman = isHumanSeat(s)
        if (!s.playerName) {
          return (
            <div key={i} className={`seat-badge empty${isHuman ? '' : ' is-ai'}`}>
              <span className="seat-disc"><Icon name={isHuman ? 'user' : 'bot'} size={24} /></span>
              <span className="seat-open-label">{isHuman ? t('lobby.open_seat') : `${t('lobby', 'ai_seat_open')} · ${aiName(s.playerType ?? '')}`}</span>
            </div>
          )
        }
        if (!isHuman) {
          return (
            <div key={i} className={`seat-badge occupied is-ai mat-${i % 7}`} title={s.playerName}>
              <span className="seat-disc"><Icon name="bot" size={24} /></span>
              <span className="seat-main">
                <span className="seat-player-name">{t('lobby.ai')} · {aiName(s.playerType ?? '')}</span>
              </span>
            </div>
          )
        }
        const user = users.find((u) => u.userName.toLowerCase() === s.playerName.toLowerCase())
        const rating = user?.constructedRating ?? s.constructedRating
        const history = formatSeatHistory(s.history, user?.matchHistory)
        const isOwner = s.playerName.toLowerCase() === ownerName
        const open = () => onSelectUser(user ?? {
          ...fallbackActionUser(s.playerName),
          flagName: s.flagName ?? '',
          constructedRating: s.constructedRating || 1500,
          matchHistory: s.history || '',
        })
        return (
          <div
            key={i}
            className={`seat-badge occupied interactive mat-${i % 7}${isOwner ? ' is-owner' : ''}`}
            title={[`${t('lobby', 'view_profile_hint')} ${s.playerName}`, rating ? `ELO ${rating}` : '', history.full].filter(Boolean).join('\n')}
            onClick={open}
            {...clickableProps(open)}
          >
            <AvatarImage avatarId={s.playerName === username ? avatarId : user?.avatarId} username={s.playerName} className="seat-disc" />
            <span className="seat-main">
              <span className="seat-name-line">
                <span className="seat-player-name">{s.playerName}</span>
                {listHas(friends, s.playerName) && <FriendMark />}
              </span>
              {rating ? <RankBadge elo={rating} className="seat-rank" /> : null}
              <span className="seat-meta-line">
                {s.flagName && <CountryFlag flagName={s.flagName} className="seat-flag" />}
                {isOwner && (
                  <span className="seat-crown">
                    <Icon name="crown" size={13} /> {t('lobby.host')}
                  </span>
                )}
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}

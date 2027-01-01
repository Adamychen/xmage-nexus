import Tabs from '../ui/Tabs'
import IconButton from '../ui/IconButton'
import Chip from '../ui/Chip'
import ChipButton from '../ui/ChipButton'
import EmptyState from '../ui/EmptyState'
import type { UsersView } from '../net/types'
import ChatBox from './ChatBox'
import AvatarImage from './AvatarImage'
import CountryFlag from './CountryFlag'
import FriendMark from './FriendMark'
import RankBadge from './RankBadge'
import PingBadge from './PingBadge'
import Icon from '../ui/Icon'
import { useTranslation } from '../i18n'
import { fallbackActionUser, isUserInGame } from './lobbyUtils'
import { listHas, usePlayerLists } from './playerLists'
import './FloatingChat.css'

export type ChatView = 'chat' | 'users' | 'friends'

interface Props {
  users: UsersView[]
  chatPrefill: string
  onPrefillUsed: () => void
  unreadChat: number
  onMessageRead: () => void
  onSelectUser: (u: UsersView) => void
  onOpenRanking: () => void
  view: ChatView
  onViewChange: (view: ChatView) => void
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function FloatingChat({
  users, chatPrefill, onPrefillUsed, unreadChat, onMessageRead,
  onSelectUser, onOpenRanking, view, onViewChange, open, onOpenChange,
}: Props) {
  const { t } = useTranslation()
  const friendsOnly = view === 'friends'
  const { friends } = usePlayerLists()
  const onlineFriends = users.filter((u) => listHas(friends, u.userName))
  const shownUsers = friendsOnly ? onlineFriends : users

  if (!open) return null

  return (
    <aside
      className="lobby-aside floating-chat"
      aria-label={t('lobby', 'global_chat')}
    >
      <div className="floating-chat-header">
        <Tabs
          size="sm"
          className="floating-chat-tabs"
          value={view === 'chat' ? 'chat' : 'users'}
          onChange={onViewChange}
          items={[
            {
              id: 'chat',
              icon: 'chat',
              label: t('lobby', 'global_chat'),
              badge: unreadChat > 0 && <span className="aside-unread-badge">{unreadChat > 9 ? '9+' : unreadChat}</span>,
            },
            { id: 'users', icon: 'users', label: users.length },
          ]}
        />
        <div className="floating-chat-actions">
          <button
            type="button"
            className="view-leaderboard-btn"
            onClick={onOpenRanking}
            title={t('lobby', 'nav_ranking')}
          >
            <Icon name="trophy" size={13} />
          </button>
          <IconButton label={t('common', 'close')} icon="x"
            onClick={() => onOpenChange(false)} />
        </div>
      </div>

      {view !== 'chat' && (
        <div className="floating-users-filter" role="group" aria-label={t('lobby', 'users_filter_label')}>
          <ChipButton active={!friendsOnly} onClick={() => onViewChange('users')}>
            {t('common', 'all')} <Chip size="xs">{users.length}</Chip>
          </ChipButton>
          <ChipButton icon="users" activeTone="ok" active={friendsOnly} onClick={() => onViewChange('friends')}>
            {t('lobby', 'users_filter_friends')} <Chip size="xs">{onlineFriends.length}</Chip>
          </ChipButton>
        </div>
      )}

      {view === 'chat' ? (
        <div className="aside-chat-body floating-chat-body">
          <ChatBox
            prefill={chatPrefill}
            onPrefillUsed={onPrefillUsed}
            onMessage={onMessageRead}
            onUserClick={(username) => {
              const found = users.find((u) => u.userName.toLowerCase() === username.toLowerCase())
              onSelectUser(found ?? fallbackActionUser(username))
            }}
          />
        </div>
      ) : (
        <ul className="users-list aside-users-list floating-users-list">
          {shownUsers.map((u) => (
            <li
              key={u.userName}
              className="user-list-item interactive"
              onClick={() => onSelectUser(u)}
              title={`${t('lobby', 'view_profile_hint')} ${u.userName}`}
            >
              <span className={`dot ${isUserInGame(u.infoGames) ? 'playing' : 'online'}`} />
              <AvatarImage avatarId={u.avatarId} username={u.userName} size="medium" />
              <div className="user-info-col">
                <div className="user-name-row">
                  {u.flagName && <CountryFlag flagName={u.flagName} className="user-list-flag" showTextFallback />}
                  <span className="user-name-text">{u.userName}</span>
                  {listHas(friends, u.userName) && <FriendMark />}
                </div>
                <div className="user-name-row">
                  <RankBadge elo={u.constructedRating} compact />
                  {u.infoPing && <PingBadge infoPing={u.infoPing} compact />}
                </div>
              </div>
              {isUserInGame(u.infoGames) ? (
                <Chip tone="gold" icon="swords" />
              ) : (
                <span className="lobby-idle-badge">{t('lobby.in_lobby')}</span>
              )}
            </li>
          ))}
          {shownUsers.length === 0 && (
            <li>
              <EmptyState size="sm">
                {!friendsOnly
                  ? t('lobby.waiting_players')
                  : t('lobby', friends.length === 0 ? 'friends_empty' : 'friends_none_online')}
              </EmptyState>
            </li>
          )}
        </ul>
      )}
    </aside>
  )
}

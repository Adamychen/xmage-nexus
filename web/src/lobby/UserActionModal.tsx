import CloseButton from '../ui/CloseButton'
import Chip from '../ui/Chip'
import type { UsersView, TableView } from '../net/types'
import { addIgnoredUser, removeIgnoredUser } from './ignoreList'
import { addFriend, removeFriend } from './friendsList'
import { listHas, usePlayerLists } from './playerLists'
import Icon, { type IconName } from '../ui/Icon'
import { appendLocalChatMessage } from '../state/store'
import RankBadge from './RankBadge'
import CountryFlag from './CountryFlag'
import FriendMark from './FriendMark'
import AvatarImage from './AvatarImage'
import PingBadge from './PingBadge'
import { isUserInGame } from './lobbyUtils'
import { useTranslation } from '../i18n'
import './UserActionModal.css'

interface UserActionModalProps {
  user: UsersView
  currentUsername: string
  tables?: TableView[]
  onWhisper: (username: string) => void
  onViewLeaderboard: (username: string) => void
  onWatchTable?: (tableId: string) => void
  onClose: () => void
}

interface ActionButtonProps {
  icon: IconName
  title: string
  desc: string
  className?: string
  onClick: () => void
}

function ActionButton({ icon, title, desc, className = '', onClick }: ActionButtonProps) {
  return (
    <button type="button" className={`user-action-btn ${className}`.trim()} onClick={onClick}>
      <span className="action-btn-icon"><Icon name={icon} size={16} /></span>
      <div className="action-btn-text">
        <span className="action-btn-title">{title}</span>
        <span className="action-btn-desc">{desc}</span>
      </div>
    </button>
  )
}

export default function UserActionModal({
  user,
  currentUsername,
  tables = [],
  onWhisper,
  onViewLeaderboard,
  onWatchTable,
  onClose,
}: UserActionModalProps) {
  const { t } = useTranslation()
  const { friends, ignored } = usePlayerLists()
  const isIgnored = listHas(ignored, user.userName)
  const isFriend = listHas(friends, user.userName)
  const isMe = user.userName.toLowerCase() === currentUsername.toLowerCase()

  // Find table where player is currently playing, if any
  const currentTable = tables.find((t) =>
    (t.seats ?? []).some((s) => s.playerName?.toLowerCase() === user.userName.toLowerCase())
  )

  const handleWhisper = () => {
    onWhisper(user.userName)
    onClose()
  }

  const handleToggleIgnore = () => {
    const res = isIgnored ? removeIgnoredUser(user.userName) : addIgnoredUser(user.userName)
    appendLocalChatMessage(res.message)
    onClose()
  }

  const handleToggleFriend = () => {
    appendLocalChatMessage(isFriend ? removeFriend(user.userName) : addFriend(user.userName))
    onClose()
  }

  const handleWatchGame = () => {
    if (currentTable && onWatchTable) {
      onWatchTable(currentTable.tableId)
      onClose()
    }
  }

  return (
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="dialog panel user-action-dialog">
        <div className="user-action-header">
          <div className="user-action-avatar-col">
            <AvatarImage avatarId={user.avatarId} username={user.userName} size="large" />
          </div>

          <div className="user-action-identity-col">
            <div className="user-action-title-row">
              <CountryFlag flagName={user.flagName} />
              <h3 className="user-action-name">{user.userName}</h3>
              {isFriend && <FriendMark size={14} />}
              {isMe && <span className="me-badge">{t('game', 'you')}</span>}
            </div>

            <div className="user-action-badges-row">
              <RankBadge elo={user.constructedRating} compact showElo />
              {user.matchHistory && (
                <Chip size="xs" icon="trophy">{user.matchHistory}</Chip>
              )}
              {user.infoPing && <PingBadge infoPing={user.infoPing} compact />}
            </div>

            <div className="user-action-status-row">
              {isUserInGame(user.infoGames) ? (
                <span className="user-status-playing"><Icon name="swords" size={12} /> {user.infoGames}</span>
              ) : (
                <span className="user-status-idle"><Icon name="userCheck" size={12} /> {t('lobby', 'user_status_available')}</span>
              )}
            </div>
          </div>

          <CloseButton variant="solid" size="lg" className="user-action-close-btn" onClick={onClose} />
        </div>

        {/* Action Buttons Grid */}
        <div className="user-action-body">
          {!isMe && (
            <ActionButton
              className="is-primary"
              icon="chat"
              title={t('lobby', 'useraction_whisper')}
              desc={t('lobby', 'useraction_whisper_hint', { username: user.userName })}
              onClick={handleWhisper}
            />
          )}

          {currentTable && currentTable.spectatorsAllowed && onWatchTable && (
            <ActionButton
              className="spectate-btn"
              icon="eye"
              title={t('lobby', 'useraction_spectate')}
              desc={t('lobby', 'useraction_spectate_hint', { tableName: currentTable.tableName })}
              onClick={handleWatchGame}
            />
          )}

          <ActionButton
            icon="trophy"
            title={t('lobby', 'useraction_profile_title')}
            desc={t('lobby', 'useraction_profile_desc')}
            onClick={() => {
              onViewLeaderboard(user.userName)
              onClose()
            }}
          />

          {!isMe && (
            <ActionButton
              className={isFriend ? 'unfriend-btn' : 'friend-btn'}
              icon="users"
              title={isFriend ? t('lobby', 'useraction_friend_remove') : t('lobby', 'useraction_friend_add')}
              desc={isFriend
                ? t('lobby', 'useraction_friend_remove_desc')
                : isIgnored
                ? t('lobby', 'useraction_friend_add_ignored_desc')
                : t('lobby', 'useraction_friend_add_desc')}
              onClick={handleToggleFriend}
            />
          )}

          {!isMe && (
            <ActionButton
              className={isIgnored ? 'unignore-btn' : 'ignore-btn'}
              icon={isIgnored ? 'unlock' : 'ban'}
              title={isIgnored ? t('lobby', 'useraction_unignore_title') : t('lobby', 'useraction_ignore_full')}
              desc={isIgnored
                ? t('lobby', 'useraction_unignore_desc')
                : isFriend
                ? t('lobby', 'useraction_ignore_friend_desc')
                : t('lobby', 'useraction_ignore_desc')}
              onClick={handleToggleIgnore}
            />
          )}
        </div>
      </div>
    </div>
  )
}

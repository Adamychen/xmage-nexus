import Icon from '../ui/Icon'
import { useTranslation } from '../i18n'

/** The mark a friend carries wherever the lobby shows their name. */
export default function FriendMark({ size = 12 }: { size?: number }) {
  const { t } = useTranslation()
  return (
    <span className="friend-mark" title={t('lobby', 'friend_badge')} aria-label={t('lobby', 'friend_badge')} role="img">
      <Icon name="users" size={size} />
    </span>
  )
}

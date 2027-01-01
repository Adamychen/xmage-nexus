import { useState } from 'react'
import { resolveAvatarPath } from './avatars'
import { useStore } from '../state/store'
import { t as tStatic } from '../i18n'
import './AvatarImage.css'

interface AvatarImageProps {
  avatarId?: number | null
  username?: string
  size?: 'small' | 'medium' | 'large' | 'huge'
  className?: string
  onClick?: () => void
}

export default function AvatarImage({
  avatarId,
  username = '',
  size = 'medium',
  className = '',
  onClick,
}: AvatarImageProps) {
  const [erroredPath, setErroredPath] = useState<string | null>(null)
  // My own choice is known here even when the proxy is too old to report anybody's.
  const ownAvatarId = useStore((s) =>
    username && s.conn?.username?.toLowerCase() === username.toLowerCase() ? s.conn.avatarId : undefined)
  const initial = username.trim().charAt(0).toUpperCase() || 'M'
  const path = resolveAvatarPath(avatarId ?? ownAvatarId, username)

  if (erroredPath === path) {
    return (
      <div
        className={`avatar-image-fallback avatar-size-${size} ${className}`}
        onClick={onClick}
        title={username || 'Avatar'}
      >
        <span>{initial}</span>
      </div>
    )
  }

  return (
    <img
      src={path}
      alt={username || tStatic('login', 'avatar')}
      title={username ? `${tStatic('login', 'avatar')} · ${username}` : tStatic('login', 'avatar')}
      className={`avatar-image avatar-size-${size} ${className}`}
      onError={() => setErroredPath(path)}
      onClick={onClick}
      loading="lazy"
    />
  )
}

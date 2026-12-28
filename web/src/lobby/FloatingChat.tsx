import Tabs from '../ui/Tabs'
import IconButton from '../ui/IconButton'
import Chip from '../ui/Chip'
import ChipButton from '../ui/ChipButton'
import EmptyState from '../ui/EmptyState'
import { useEffect, useRef, useState } from 'react'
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

interface Pos {
  left: number
  top: number
}

const POS_KEY = 'floating_chat_pos'

function loadPos(): Pos | null {
  try {
    const raw = localStorage.getItem(POS_KEY)
    if (!raw) return null
    const p = JSON.parse(raw)
    if (typeof p?.left === 'number' && typeof p?.top === 'number') return p
    return null
  } catch { return null }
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
  const [pos, setPos] = useState<Pos | null>(null)
  // Espejo síncrono de `pos`: endDrag corre en el mismo gesto que el último
  // pointermove y el estado aún no se ha volcado (stale) → se persistía la
  // posición anterior al drag. El ref siempre lleva la gota exacta.
  const posRef = useRef<Pos | null>(null)
  const setPosSync = (p: Pos | null) => {
    posRef.current = p
    setPos(p)
  }
  const panelRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{ startX: number; startY: number; origLeft: number; origTop: number } | null>(null)

  useEffect(() => {
    const raw = loadPos()
    if (!raw || !Number.isFinite(raw.left) || !Number.isFinite(raw.top)) return
    const apply = () => {
      const el = panelRef.current
      const w = el?.offsetWidth || 360
      const h = el?.offsetHeight || 480
      setPosSync({
        left: Math.min(Math.max(8, raw.left), Math.max(8, window.innerWidth - w - 8)),
        top: Math.min(Math.max(8, raw.top), Math.max(8, window.innerHeight - Math.min(h, 120) - 8)),
      })
    }
    apply()
    const raf = requestAnimationFrame(apply)
    return () => cancelAnimationFrame(raf)
  }, [])

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => {
        if (!prev) return prev
        const el = panelRef.current
        const w = el?.offsetWidth || 360
        const h = el?.offsetHeight || 480
        const next = {
          left: Math.min(Math.max(8, prev.left), Math.max(8, window.innerWidth - w - 8)),
          top: Math.min(Math.max(8, prev.top), Math.max(8, window.innerHeight - Math.min(h, 120) - 8)),
        }
        posRef.current = next
        return next
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const onHeaderPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    if (window.innerWidth <= 600) return
    const el = panelRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origLeft: rect.left,
      origTop: rect.top,
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }

  const onHeaderPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current
    const el = panelRef.current
    if (!drag || !el) return
    const w = el.offsetWidth || 360
    const h = el.offsetHeight || 480
    const left = Math.min(
      Math.max(8, drag.origLeft + (e.clientX - drag.startX)),
      Math.max(8, window.innerWidth - w - 8),
    )
    const top = Math.min(
      Math.max(8, drag.origTop + (e.clientY - drag.startY)),
      Math.max(8, window.innerHeight - Math.min(h, 120) - 8),
    )
    setPosSync({ left, top })
  }

  const endDrag = () => {
    if (dragRef.current && posRef.current) {
      try { localStorage.setItem(POS_KEY, JSON.stringify(posRef.current)) } catch {}
    } else if (dragRef.current) {
      try {
        const el = panelRef.current
        if (el) {
          const rect = el.getBoundingClientRect()
          localStorage.setItem(POS_KEY, JSON.stringify({ left: rect.left, top: rect.top }))
        }
      } catch {}
    }
    dragRef.current = null
  }

  if (!open) {
    return (
      <button
        type="button"
        className="floating-chat-fab"
        onClick={() => onOpenChange(true)}
        title={t('lobby', 'global_chat')}
        aria-label={t('lobby', 'global_chat')}
      >
        <Icon name="chat" size={18} />
        {unreadChat > 0 && (
          <span className="aside-unread-badge fab-unread">{unreadChat > 9 ? '9+' : unreadChat}</span>
        )}
      </button>
    )
  }

  return (
    <aside
      ref={panelRef}
      className="lobby-aside floating-chat"
      style={pos ? { left: pos.left, top: pos.top, right: 'auto', bottom: 'auto' } : undefined}
      aria-label={t('lobby', 'global_chat')}
    >
      <div
        className="floating-chat-header"
        onPointerDown={onHeaderPointerDown}
        onPointerMove={onHeaderPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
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
          <IconButton label={t('common', 'close')} icon="chevronDown"
            onClick={() => onOpenChange(false)} />
        </div>
      </div>

      {view !== 'chat' && (
        <div className="floating-users-filter" role="group" aria-label={t('lobby', 'users_filter_label')}>
          <ChipButton active={!friendsOnly} onClick={() => onViewChange('users')}>
            {t('common', 'all')} <Chip size="xs">{users.length}</Chip>
          </ChipButton>
          <ChipButton icon="heart" activeTone="ok" active={friendsOnly} onClick={() => onViewChange('friends')}>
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

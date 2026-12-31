import { useLayoutEffect, useRef, useState } from 'react'
import { reset } from '../state/store'
import IconButton from '../ui/IconButton'
import DropdownMenu from '../ui/DropdownMenu'
import MenuItem from '../ui/MenuItem'
import Button from '../ui/Button'
import type { ConnectionInfo } from '../state/persistence'
import type { UsersView } from '../net/types'
import AvatarImage from './AvatarImage'
import PingBadge from './PingBadge'
import RankBadge from './RankBadge'
import { useProxyPing } from './useProxyPing'
import Icon from '../ui/Icon'
import { useTranslation } from '../i18n'
import type { LobbyTab } from './lobbyUtils'
import WhatsNewButton from '../system/WhatsNew'
import { BrandCircle, BrandName } from '../menu/BrandMark'
import ConnectionStatus from './ConnectionStatus'
import './LobbyHeader.css'

interface Props {
  conn: ConnectionInfo | null
  myUser: UsersView | undefined
  onlineCount: number
  confirmDisconnect: boolean
  onConfirmDisconnect: (v: boolean) => void
  onOpenSettings: () => void
  onOpenReport: () => void
  onOpenProfile: (username: string) => void
  activeTab: LobbyTab
  onTabChange: (tab: LobbyTab) => void
  tableCount: number
  activeTableCount?: number
  onGoToActiveTable?: () => void
  onOpenAbout: () => void
  onOpenWiki: () => void
  hasNews: boolean
  onNewsSeen: () => void
  onlineFriendCount: number
  friendsOpen: boolean
  onToggleFriends: () => void
  chatOpen: boolean
  unreadChat: number
  onToggleChat: () => void
}

export default function LobbyHeader({
  conn, myUser, onlineCount, confirmDisconnect, onConfirmDisconnect,
  onOpenSettings, onOpenReport, onOpenProfile, activeTab, onTabChange,
  tableCount, activeTableCount = 0, onGoToActiveTable, onOpenAbout, onOpenWiki, hasNews, onNewsSeen,
  onlineFriendCount, friendsOpen, onToggleFriends, chatOpen, unreadChat, onToggleChat,
}: Props) {
  const { t, lang } = useTranslation()
  const ping = useProxyPing()
  const navRef = useRef<HTMLElement>(null)
  const [indicator, setIndicator] = useState<{ x: number; y: number; w: number; h: number } | null>(null)

  // The sliding bar tracks the active tab button. It is measured after layout
  // (labels change width with counts and language) and re-measured when the nav
  // itself resizes (wrapping at narrow widths).
  useLayoutEffect(() => {
    const nav = navRef.current
    if (!nav) return
    const measure = () => {
      const active = nav.querySelector<HTMLElement>('.top-nav-btn.active')
      if (!active) {
        setIndicator(null)
        return
      }
      setIndicator({ x: active.offsetLeft, y: active.offsetTop, w: active.offsetWidth, h: active.offsetHeight })
    }
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(nav)
    void document.fonts?.ready.then(measure)
    return () => ro?.disconnect()
  }, [activeTab, tableCount, activeTableCount, lang])

  return (
    <header className="lobby-topstrip">
      <div className="lobby-brand-col">
        <BrandCircle className="lobby-brand-logo" />
        <div className="lobby-brand-titles">
          <h1 className="lobby-main-heading"><BrandName /></h1>
          <ConnectionStatus
            conn={conn}
            onlineCount={onlineCount}
            ping={ping}
            onChangeServer={() => onConfirmDisconnect(true)}
          />
        </div>
      </div>

      <div className="lobby-top-center">
        <nav className="lobby-top-nav" aria-label={t('lobby', 'nav_aria_main')} ref={navRef}>
          {indicator && (
            <span
              className="top-nav-indicator"
              aria-hidden="true"
              style={{ transform: `translate(${indicator.x}px, ${indicator.y}px)`, width: indicator.w, height: indicator.h }}
              data-testid="top-nav-indicator"
            />
          )}
          <button
            type="button"
            className={`top-nav-btn ${activeTab === 'tables' ? 'active' : ''}`}
            onClick={() => onTabChange('tables')}
            title={`${t('lobby.nav_tables')} (${tableCount})`}
          >
            <span>{t('lobby.nav_tables')}</span>
            {tableCount > 0 && <span className="top-nav-count">{tableCount}</span>}
          </button>
          <button
            type="button"
            className={`top-nav-btn ${activeTab === 'decks' ? 'active' : ''}`}
            onClick={() => onTabChange('decks')}
            title={t('lobby.nav_decks')}
          >
            <span>{t('lobby.nav_decks')}</span>
          </button>
          <button
            type="button"
            className={`top-nav-btn ${activeTab === 'matches' ? 'active' : ''}`}
            onClick={() => onTabChange('matches')}
            title={t('lobby.nav_history')}
            data-testid="top-nav-matches"
          >
            <span>{t('lobby.nav_history')}</span>
          </button>
          <button
            type="button"
            className={`top-nav-btn ${activeTab === 'ranking' ? 'active' : ''}`}
            onClick={() => onTabChange('ranking')}
            title={t('lobby.nav_ranking')}
            data-testid="top-nav-ranking"
          >
            <span>{t('lobby.nav_ranking')}</span>
          </button>
        </nav>
      </div>

      <div className="lobby-user-actions">
        {activeTableCount > 0 && (
          <button
            type="button"
            className="top-nav-btn top-nav-active-table"
            onClick={onGoToActiveTable}
            title={t('lobby', 'active_table_header_hint')}
          >
            <span className="top-nav-active-pulse" />
            <Icon name="chair" size={14} />
            <span className="top-nav-active-label">{t('lobby', 'active_table_header_btn')}{activeTableCount > 1 ? ` (${activeTableCount})` : ''}</span>
          </button>
        )}
        <button
          type="button"
          className="lobby-user-badge"
          onClick={() => onOpenProfile(conn?.username ?? '')}
          title={`${t('lobby', 'view_profile_hint')} ${conn?.username ?? ''}`}
          aria-label={conn?.username}
          data-testid="open-profile"
        >
          <AvatarImage avatarId={conn?.avatarId ?? 10} username={conn?.username} size="medium" />
          <div className="lobby-user-col">
            <div className="lobby-user-name-line">
              <span className="lobby-username">{conn?.username}</span>
              {ping !== null && <PingBadge infoPing={`${ping}ms`} compact />}
            </div>
            <RankBadge elo={myUser?.constructedRating ?? 1500} />
          </div>
        </button>
        <Button
          variant="ghost"
          icon="chat"
          className="lobby-chat-btn"
          aria-expanded={chatOpen}
          aria-label={t('lobby', 'global_chat')}
          title={t('lobby', 'global_chat')}
          onClick={onToggleChat}
          data-testid="open-chat"
        >
          <span className="lobby-chat-label">{t('game', 'tab_chat')}</span>
          {unreadChat > 0 && <span className="aside-unread-badge">{unreadChat > 9 ? '9+' : unreadChat}</span>}
        </Button>
        <IconButton label={t('lobby', 'friends_button', { count: onlineFriendCount })} icon="users" size="lg" variant="ghost"
          className="lobby-appearance-btn"
          aria-expanded={friendsOpen}
          onClick={onToggleFriends}
          data-testid="open-friends">
          {onlineFriendCount > 0 && <span className="lobby-friend-count" aria-hidden="true">{onlineFriendCount > 9 ? '9+' : onlineFriendCount}</span>}
        </IconButton>
        <WhatsNewButton unseen={hasNews} onSeen={onNewsSeen} className="lobby-appearance-btn" />
        <IconButton label={t('common', 'settings')} icon="settings" size="lg" variant="ghost"
          className="lobby-appearance-btn"
          onClick={onOpenSettings}
          data-testid="open-settings" />
        <DropdownMenu
          label={<Icon name="ellipsis" size={16} />}
          hideChevron
          variant="ghost"
          align="end"
          aria-label={t('lobby', 'more_options')}
          className="lobby-more-menu"
          data-testid="lobby-more-menu"
        >
          <MenuItem icon="bug" onClick={onOpenReport} data-testid="open-report">
            {t('system', 'report_title')}
          </MenuItem>
          <MenuItem icon="bookOpen" onClick={onOpenWiki} data-testid="open-wiki">
            {t('wiki', 'title')}
          </MenuItem>
          <MenuItem icon="info" onClick={onOpenAbout} data-testid="open-about">
            {t('system', 'about_title')}
          </MenuItem>
          <MenuItem icon="logout" danger onClick={() => onConfirmDisconnect(true)}>
            {t('lobby', 'disconnect')}
          </MenuItem>
        </DropdownMenu>

        {confirmDisconnect ? (
          <div className="lobby-disconnect-confirm">
            <span className="lobby-disconnect-confirm-label">{t('lobby', 'disconnect_confirm')}</span>
            <Button variant="soft-danger" size="sm" onClick={reset}>{t('common', 'yes')}</Button>
            <Button variant="subtle" size="sm" onClick={() => onConfirmDisconnect(false)}>{t('common', 'no')}</Button>
          </div>
        ) : null}
      </div>
    </header>
  )
}

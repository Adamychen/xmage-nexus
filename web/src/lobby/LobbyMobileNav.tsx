import { useTranslation } from '../i18n'
import Icon from '../ui/Icon'
import type { LobbyTab } from './lobbyUtils'
import './LobbyMobileNav.css'

interface MobileNavProps {
  activeTab: LobbyTab
  onTabChange: (tab: LobbyTab) => void
  mobileChatOpen: boolean
  onToggleChat: () => void
  onCloseChat: () => void
  unreadChat: number
}

export default function LobbyMobileNav({
  activeTab, onTabChange, mobileChatOpen, onToggleChat, onCloseChat, unreadChat,
}: MobileNavProps) {
  const { t } = useTranslation()
  return (
    <nav className="lobby-mobile-bottom-nav" aria-label={t('lobby', 'nav_aria_mobile')}>
      <button type="button" className={`mobile-nav-btn ${activeTab === 'tables' ? 'active' : ''}`} onClick={() => { onTabChange('tables'); onCloseChat() }}>
        <span className="mobile-nav-icon"><Icon name="swords" size={16} /></span><span>{t('lobby.nav_tables')}</span>
      </button>
      <button type="button" className={`mobile-nav-btn ${activeTab === 'decks' ? 'active' : ''}`} onClick={() => { onTabChange('decks'); onCloseChat() }}>
        <span className="mobile-nav-icon"><Icon name="layers" size={16} /></span><span>{t('lobby.nav_decks')}</span>
      </button>
      <button type="button" className={`mobile-nav-btn ${activeTab === 'matches' ? 'active' : ''}`} onClick={() => { onTabChange('matches'); onCloseChat() }}>
        <span className="mobile-nav-icon"><Icon name="scrollText" size={16} /></span><span>{t('lobby.nav_history')}</span>
      </button>
      <button type="button" className={`mobile-nav-btn ${activeTab === 'ranking' ? 'active' : ''}`} onClick={() => { onTabChange('ranking'); onCloseChat() }}>
        <span className="mobile-nav-icon"><Icon name="trophy" size={16} /></span><span>{t('lobby.nav_ranking')}</span>
      </button>
      <button type="button" className={`mobile-nav-btn ${mobileChatOpen ? 'active' : ''}`} onClick={onToggleChat}>
        <span className="mobile-nav-icon"><Icon name="chat" size={16} /></span><span>{t('game', 'tab_chat')}{unreadChat > 0 ? ` (${unreadChat})` : ''}</span>
      </button>
    </nav>
  )
}

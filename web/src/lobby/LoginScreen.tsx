import { useEffect, useRef, useState } from 'react'
import IconButton from '../ui/IconButton'
import CloseButton from '../ui/CloseButton'
import { clearError, doConnect, useStore, loadConn, clearActiveGame, clearActiveDraft, clearActiveConstruct, isSameAccount, setStoreError } from '../state/store'
import CountryFlag from './CountryFlag'
import AvatarImage from './AvatarImage'
import AvatarPickerModal from './AvatarPickerModal'
import { guessDefaultFlag } from './defaultFlag'
import LanguageSelector from '../i18n/LanguageSelector'
import SettingsModal from '../settings/SettingsModal'
import AboutModal from '../system/AboutModal'
import { useNewsBadge } from '../system/useNewsBadge'
import Icon from '../ui/Icon'
import { clickableProps } from '../ui/clickable'
import { useTranslation } from '../i18n'
import { SETUP_CONN_EVENT, openSetupWizard } from '../setup/setupFlag'
import { parseAutoConnect } from './autoConnect'
import ServerPicker from './ServerPicker'
import { OFFICIAL_HOST, draftOf, parsePort, problemOf, rememberCustomServer, withAddress, withLink, type ServerDraft, type ServerProblem } from './serverPresets'
import { PUBLIC_RANKING_HASH } from './publicRankingRoute'
import type { ConnectionInfo } from '../state/persistence'
import ManaPips from './ManaPips'
import { usePointerVars } from './usePointerVars'
import './LoginScreen.css'

const MOTES = [
  { color: 'w', left: '8%', size: 10, duration: 19, delay: -4 },
  { color: 'u', left: '18%', size: 6, duration: 23, delay: -11 },
  { color: 'b', left: '29%', size: 8, duration: 17, delay: -2 },
  { color: 'r', left: '41%', size: 12, duration: 26, delay: -9 },
  { color: 'g', left: '53%', size: 7, duration: 21, delay: -15 },
  { color: 'w', left: '64%', size: 9, duration: 18, delay: -7 },
  { color: 'u', left: '75%', size: 11, duration: 24, delay: -13 },
  { color: 'r', left: '86%', size: 6, duration: 20, delay: -5 },
  { color: 'g', left: '94%', size: 8, duration: 27, delay: -17 },
  { color: 'b', left: '13%', size: 7, duration: 22, delay: -21 },
  { color: 'w', left: '36%', size: 5, duration: 16, delay: -10 },
  { color: 'u', left: '58%', size: 9, duration: 25, delay: -6 },
] as const

const TAGLINE_KEYS = ['tagline_1', 'tagline_2', 'tagline_3'] as const
const TAGLINE_MS = 4200

function usePrefersReducedMotion() {
  const [reduced] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  return reduced
}

import { sortedFlags, countryName } from './flags'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Select from '../ui/Select'
import WhatsNewButton from '../system/WhatsNew'

/**
 * LBY-16: who has worked on the client, with the commits each one has in this repository. The
 * numbers come from the repository itself and are a snapshot, taken with
 * `git shortlog -sn -- web Mage.Proxy scripts docs site` and adding up the names a person commits
 * under; refresh them the same way when somebody joins. The list is drawn in that order, so a name
 * appended at the end still lands where it belongs.
 *
 * One person commits under several names and emails, so the sum is per person and the identities
 * each name covers are written down here. Reading the output without this map is what put another
 * person's 746 commits under a name with 16: `git log --format='%an|%ae'` is the check, not
 * `shortlog` alone, and a name in the list is the GitHub login, not the name on a commit.
 *
 *   Adamychen          Adam <adam@MacBook-Pro-de-Adam.local>, Adam Chen <achenabolacio@gmail.com>,
 *                      Adam <achenabolacio@gmail.com>, Adam Chen <adamchen@adamymacbook.local>,
 *                      Adam Leiyi Chen Abolacio <…+Adamychen@users.noreply.github.com>,
 *                      Adamychen <Adamychen@users.noreply.github.com>
 *   DarioBarrabinoDev  DarioBarrabinoDev and Darío Barrabino <dariobarrabinoartero@gmail.com>
 *   NovaGlow           Dilyn Corbett <…+NovaGlow@users.noreply.github.com>,
 *                      NovaGlow <dilyncorbett@gmail.com>
 */
const CONTRIBUTORS: ReadonlyArray<{ name: string; commits: number }> = [
  { name: 'Adamychen', commits: 747 },
  { name: 'DarioBarrabinoDev', commits: 83 },
  { name: 'NovaGlow', commits: 16 },
]

export const contributorsByWork = (people: ReadonlyArray<{ name: string; commits: number }> = CONTRIBUTORS): string[] =>
  [...people].sort((a, b) => b.commits - a.commits || a.name.localeCompare(b.name)).map((p) => p.name)

export default function LoginScreen() {
  const { t, tError, lang } = useTranslation()
  const phase = useStore((s) => s.phase)
  const error = useStore((s) => s.error)
  const [server, setServer] = useState<ServerDraft>(() => draftOf(null))
  const [problem, setProblem] = useState<ServerProblem | null>(null)
  const [username, setUsername] = useState(import.meta.env.DEV ? 'player1' : '')
  const [password, setPassword] = useState(import.meta.env.DEV ? 'password' : '')
  const [flagName, setFlagName] = useState(() => loadConn()?.flagName ?? guessDefaultFlag())
  const [avatarId, setAvatarId] = useState(10)
  const [showAvatarPicker, setShowAvatarPicker] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showAbout, setShowAbout] = useState(false)
  const { unseen: unseenNews, refresh: refreshNews } = useNewsBadge()
  const pendingDeepLink = useStore((s) => s.pendingDeepLink)
  const wrapRef = useRef<HTMLDivElement>(null)
  const avatarRef = useRef<HTMLDivElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const reducedMotion = usePrefersReducedMotion()
  const [taglineIdx, setTaglineIdx] = useState(0)
  usePointerVars(wrapRef)
  usePointerVars(avatarRef)
  usePointerVars(submitRef)

  useEffect(() => {
    if (reducedMotion) return
    const id = window.setInterval(() => setTaglineIdx((i) => (i + 1) % TAGLINE_KEYS.length), TAGLINE_MS)
    return () => window.clearInterval(id)
  }, [reducedMotion])

  useEffect(() => {
    const url = parseAutoConnect(window.location.search)
    const saved = loadConn()
    setServer(withLink(draftOf(saved), url))
    if (saved || url.username) setUsername(url.username ?? saved?.username ?? '')
    if (saved?.flagName) setFlagName(saved.flagName)
    if (saved?.avatarId) setAvatarId(saved.avatarId)
    const applySetupConn = (e: Event) => {
      const conn = (e as CustomEvent<ConnectionInfo>).detail
      if (!conn) return
      // Whatever the link says wins, every field of it and not only the port: the wizard and the
      // saved connection fire this long after the form was filled from the URL, and a link that
      // names a proxy is a link meant to reach that proxy (the e2e use it for the FixtureServer,
      // and a shared link for a server someone else is on).
      const url = parseAutoConnect(window.location.search)
      setServer(withLink(draftOf(conn), url))
      setUsername(url.username ?? conn.username)
      setPassword(conn.password)
      if (conn.flagName) setFlagName(conn.flagName)
      if (conn.avatarId) setAvatarId(conn.avatarId)
    }
    window.addEventListener(SETUP_CONN_EVENT, applySetupConn)
    return () => window.removeEventListener(SETUP_CONN_EVENT, applySetupConn)
  }, [])

  const busy = phase === 'connecting'
  // U4-2: el servidor público (beta) no comprueba contraseñas (authenticationActivated=false):
  // el campo se deshabilita y no se envía nada.
  const passwordDisabledOnBeta = server.serverHost.trim() === OFFICIAL_HOST
  const passwordValue = passwordDisabledOnBeta ? '' : password

  useEffect(() => {
    if (passwordDisabledOnBeta && password) setPassword('')
  }, [passwordDisabledOnBeta, password])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    const target = server.preset === 'custom' ? withAddress(server, server.serverHost) : server
    const wsPort = parsePort(target.proxyPort)
    const serverPort = parsePort(target.port)
    const wrong = problemOf(target)
    setServer(target)
    setProblem(wrong)
    if (wrong || wsPort === null || serverPort === null) {
      setStoreError(t('errors', wrong === 'address' ? 'server_address_required' : 'invalid_port'))
      return
    }
    rememberCustomServer(target)
    const serverHost = target.serverHost.trim()
    // the same account logging in again (its session was lost) resumes its game
    if (!isSameAccount(loadConn(), serverHost, serverPort, username.trim())) {
      clearActiveGame()
      clearActiveDraft()
      clearActiveConstruct()
    }
    void doConnect(
      target.proxyHost.trim(),
      wsPort,
      serverHost,
      serverPort,
      username.trim(),
      passwordValue,
      flagName,
      avatarId,
    )
  }

  return (
    <div className="login-wrap" ref={wrapRef}>
      <div className="login-mana-clip" aria-hidden="true">
        <div className="login-mana-field">
          {MOTES.map((m, i) => (
            <span
              key={i}
              className="mana-mote"
              data-color={m.color}
              style={{
                left: m.left,
                width: `${m.size}px`,
                height: `${m.size}px`,
                animationDuration: `${m.duration}s`,
                animationDelay: `${m.delay}s`,
              }}
            />
          ))}
        </div>
      </div>
      <div className="login-top-bar">
        <LanguageSelector showCardLangToggle={true} />
        <IconButton label={t('lobby', 'public_open_link')} icon="trophy" size="lg"
          className="login-settings-btn"
          onClick={() => { window.location.hash = PUBLIC_RANKING_HASH }}
          data-testid="open-public-ranking" />
        <IconButton label={t('common', 'settings')} icon="settings" size="lg"
          className="login-settings-btn"
          onClick={() => setShowSettings(true)}
          data-testid="open-settings" />
        <WhatsNewButton unseen={unseenNews} onSeen={refreshNews} className="login-settings-btn" />
        <IconButton label={t('system', 'about_title')} icon="info" size="lg"
          className="login-settings-btn"
          onClick={() => setShowAbout(true)}
          data-testid="open-about" />
      </div>

      <div className="login-bg-glow login-bg-glow-1" />
      <div className="login-bg-glow login-bg-glow-2" />

      <div className="login-stage">
        <form className="login-card panel" onSubmit={submit}>
          <div className="login-header">
            <div className="login-hero" aria-hidden="true">
              <span className="hero-card hero-card-1" />
              <span className="hero-card hero-card-2" />
              <span className="hero-card hero-card-3" />
            </div>
            <img src="/logo.jpeg" alt="XMage Nexus" className="login-logo-img" />
            <p className="login-tagline" key={taglineIdx} data-testid="login-tagline">
              {t('login', TAGLINE_KEYS[taglineIdx])}
            </p>
            <p className="subtitle">{t('login.subtitle')}</p>
          </div>
  
          {pendingDeepLink && (
            <div className="login-invite-banner" data-testid="login-invite-banner">
              <span className="invite-icon"><Icon name="send" size={14} /></span>
              <span>{t('lobby', 'invite_login_hint')}</span>
            </div>
          )}
  
          {/* Server Preset Selector */}
          <div className="login-presets-container">
            <span className="login-presets-title">{t('login.server_target')}</span>
            <ServerPicker
              idPrefix="login"
              value={server}
              problem={problem}
              onChange={(next) => {
                setServer(next)
                setProblem(null)
              }}
            />
          </div>
  
          {/* User Identity Section */}
          <div className="login-user-section">
            <div
              ref={avatarRef}
              className="user-avatar-preview"
              onClick={() => setShowAvatarPicker(true)}
              title={t('lobby', 'avatar_pick_title')}
              {...clickableProps(() => setShowAvatarPicker(true))}
            >
              <AvatarImage avatarId={avatarId} username={username} size="large" />
              <div className="user-avatar-flag-pill">
                <CountryFlag flagName={flagName} />
              </div>
              <span className="user-avatar-badge-edit"><Icon name="pencil" size={12} /></span>
            </div>
            <div className="user-inputs-col">
              <div className="user-name-and-flag-grid">
                <Field className="login-field-username" label={t('login.username')}>
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    maxLength={14}
                    placeholder={t('login.username')}
                    autoComplete="username"
                    required
                  />
                </Field>
                <Field className="login-field-flag" label={t('login.flag')}>
                  <Select
                    value={flagName}
                    onChange={setFlagName}
                    options={sortedFlags(lang).map((f) => ({ value: f.code, label: `${f.emoji} ${countryName(f.code, lang)}`, text: countryName(f.code, lang) }))}
                    data-testid="login-flag"
                  />
                </Field>
              </div>
              <Field label={t('login.password')} hint={passwordDisabledOnBeta && t('login', 'password_disabled_beta')} hintTone="warn">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  type="password"
                  placeholder={t('login.password')}
                  autoComplete="current-password"
                  disabled={passwordDisabledOnBeta}
                  data-testid="login-password"
                />
              </Field>
            </div>
          </div>
  
          {error && (
            <div className="error-box">
              <span className="error-icon"><Icon name="alert" size={14} /></span>
              <span className="error-msg">{tError(error)}</span>
              <CloseButton variant="plain" size="sm" onClick={clearError} />
            </div>
          )}
  
          <Button ref={submitRef} variant="primary" className="login-submit-btn" disabled={busy} type="submit">
            {busy ? (
              <span className="btn-connecting-wrap">
                <ManaPips />
                <span>{t('login.connecting')}</span>
              </span>
            ) : (
              <span>{t('login.connect_btn')}</span>
            )}
          </Button>
          <Button variant="link" size="sm" onClick={openSetupWizard} data-testid="login-open-setup">
            {t('setup', 'first_time')}
          </Button>
          <div className="login-attribution">
            {t('login.attribution')}
          </div>
        </form>

        <aside className="login-contributors panel" data-testid="login-contributors">
          <h2 className="login-contributors-title">{t('login.contributors_title')}</h2>
          <ul className="login-contributors-list">
            {contributorsByWork().map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </aside>
      </div>

      {showAvatarPicker && (
        <AvatarPickerModal
          selectedAvatarId={avatarId}
          onSelect={(id) => setAvatarId(id)}
          onClose={() => setShowAvatarPicker(false)}
        />
      )}
      {showSettings && (
        <SettingsModal onClose={() => setShowSettings(false)} />
      )}
      {showAbout && (
        <AboutModal
          onClose={() => {
            setShowAbout(false)
            refreshNews()
          }}
        />
      )}
    </div>
  )
}

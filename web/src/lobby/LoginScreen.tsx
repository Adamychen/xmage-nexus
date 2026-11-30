import { useEffect, useRef, useState } from 'react'
import Tabs from '../ui/Tabs'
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

import { sortedFlags, countryName, type ServerPreset } from './flags'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Select from '../ui/Select'
import WhatsNewButton from '../system/WhatsNew'

// Deployment defaults baked at build time. When a public/hosted build bakes a
// remote proxy host, a stale "local" connection saved in localStorage must not
// override it (otherwise the browser tries ws://localhost:8787 and fails).
const BAKED_PROXY_HOST = (import.meta.env.VITE_DEFAULT_PROXY_HOST as string | undefined) ?? ''
const BAKED_PROXY_PORT = Number(import.meta.env.VITE_DEFAULT_PROXY_PORT) || 8787
const BAKED_SERVER_HOST = (import.meta.env.VITE_DEFAULT_SERVER_HOST as string | undefined) ?? 'localhost'
// XDHS flavor: hosted deployments expose the second proxy on its own tunnel
// (or the same host with another port); launcher/local builds use localhost.
const BAKED_XDHS_PROXY_HOST = (import.meta.env.VITE_DEFAULT_XDHS_PROXY_HOST as string | undefined) ?? ''
const BAKED_XDHS_PROXY_PORT = Number(import.meta.env.VITE_DEFAULT_XDHS_PROXY_PORT) || 8797
const XDHS_SERVER_HOST = 'mage.xdhs.net'
const isLoopbackHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '::1'
const REMOTE_PROXY = !!BAKED_PROXY_HOST && !isLoopbackHost(BAKED_PROXY_HOST)
function parsePort(raw: string): number | null {
  const value = raw.trim()
  if (!/^\d+$/.test(value)) return null
  const port = Number(value)
  return port >= 1 && port <= 65535 ? port : null
}

const presetOf = (host: string): ServerPreset =>
  host === 'beta.xmage.today' ? 'official' : host === XDHS_SERVER_HOST ? 'xdhs' : isLoopbackHost(host) ? 'local' : 'custom'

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
  const [proxyHost, setProxyHost] = useState(import.meta.env.VITE_DEFAULT_PROXY_HOST ?? 'localhost')
  const [proxyPort, setProxyPort] = useState(String(Number(import.meta.env.VITE_DEFAULT_PROXY_PORT) || 8787))
  const [serverHost, setServerHost] = useState(BAKED_SERVER_HOST)
  const [port, setPort] = useState(import.meta.env.VITE_DEFAULT_SERVER_PORT ?? '17171')
  const [username, setUsername] = useState(import.meta.env.DEV ? 'player1' : '')
  const [password, setPassword] = useState(import.meta.env.DEV ? 'password' : '')
  const [flagName, setFlagName] = useState(() => loadConn()?.flagName ?? guessDefaultFlag())
  const [avatarId, setAvatarId] = useState(10)
  const [showAvatarPicker, setShowAvatarPicker] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [showAbout, setShowAbout] = useState(false)
  const { unseen: unseenNews, refresh: refreshNews } = useNewsBadge()
  const [preset, setPreset] = useState<ServerPreset>(() => presetOf(BAKED_SERVER_HOST))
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
    const staleLocalConn = !!saved && REMOTE_PROXY && isLoopbackHost(saved.wsHost)
    if (saved && !staleLocalConn) {
      setProxyHost(url.proxyHost ?? saved.wsHost)
      setProxyPort(String(url.proxyPort ?? saved.proxyPort))
      setServerHost(url.serverHost ?? saved.serverHost)
      setPort(String(url.serverPort ?? saved.port))
      setUsername(url.username ?? saved.username)
      if (saved.flagName) setFlagName(saved.flagName)
      if (saved.avatarId) setAvatarId(saved.avatarId)

      const target = url.serverHost ?? saved.serverHost
      if (target === 'beta.xmage.today') {
        setPreset('official')
      } else if (target === XDHS_SERVER_HOST) {
        setPreset('xdhs')
      } else if (target === 'localhost' || target === '127.0.0.1') {
        setPreset('local')
      } else {
        setPreset('custom')
      }
    } else {
      if (url.proxyHost) setProxyHost(url.proxyHost)
      if (url.proxyPort != null) setProxyPort(String(url.proxyPort))
      if (url.serverHost) setServerHost(url.serverHost)
      if (url.serverPort != null) setPort(String(url.serverPort))
      if (url.username) setUsername(url.username)
      if (url.serverHost === 'beta.xmage.today') setPreset('official')
      else if (url.serverHost === XDHS_SERVER_HOST) setPreset('xdhs')
      else if (url.proxyHost || url.serverHost) setPreset('custom')
    }
    const applySetupConn = (e: Event) => {
      const conn = (e as CustomEvent<ConnectionInfo>).detail
      if (!conn) return
      // Whatever the link says wins, every field of it and not only the port: the wizard and the
      // saved connection fire this long after the form was filled from the URL, and a link that
      // names a proxy is a link meant to reach that proxy (the e2e use it for the FixtureServer,
      // and a shared link for a server someone else is on).
      const url = parseAutoConnect(window.location.search)
      setProxyHost(url.proxyHost ?? conn.wsHost)
      setProxyPort(String(url.proxyPort ?? conn.proxyPort))
      setServerHost(url.serverHost ?? conn.serverHost)
      setPort(String(url.serverPort ?? conn.port))
      setUsername(url.username ?? conn.username)
      setPassword(conn.password)
      if (conn.flagName) setFlagName(conn.flagName)
      if (conn.avatarId) setAvatarId(conn.avatarId)
      const target = url.serverHost ?? conn.serverHost
      if (target === 'beta.xmage.today') {
        setPreset('official')
      } else if (target === XDHS_SERVER_HOST) {
        setPreset('xdhs')
      } else if (target === 'localhost' || target === '127.0.0.1') {
        setPreset('local')
      } else {
        setPreset('custom')
      }
    }
    window.addEventListener(SETUP_CONN_EVENT, applySetupConn)
    return () => window.removeEventListener(SETUP_CONN_EVENT, applySetupConn)
  }, [])

  const handleSelectPreset = (nextPreset: ServerPreset) => {
    setPreset(nextPreset)
    if (nextPreset === 'local') {
      setProxyHost('localhost')
      setProxyPort('8787')
      setServerHost('localhost')
      setPort('17171')
    } else if (nextPreset === 'official') {
      setProxyHost(REMOTE_PROXY ? BAKED_PROXY_HOST : 'localhost')
      setProxyPort(String(REMOTE_PROXY ? BAKED_PROXY_PORT : 8787))
      setServerHost('beta.xmage.today')
      setPort('17171')
    } else if (nextPreset === 'xdhs') {
      setProxyHost(REMOTE_PROXY ? BAKED_XDHS_PROXY_HOST || BAKED_PROXY_HOST : 'localhost')
      setProxyPort(String(REMOTE_PROXY ? BAKED_XDHS_PROXY_PORT : 8797))
      setServerHost(XDHS_SERVER_HOST)
      setPort('17171')
    }
  }

  const busy = phase === 'connecting'
  // U4-2: el servidor público (beta) no comprueba contraseñas (authenticationActivated=false):
  // el campo se deshabilita y no se envía nada.
  const passwordDisabledOnBeta = serverHost.trim() === 'beta.xmage.today'
  const passwordValue = passwordDisabledOnBeta ? '' : password

  useEffect(() => {
    if (passwordDisabledOnBeta && password) setPassword('')
  }, [passwordDisabledOnBeta, password])

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    const wsPort = parsePort(proxyPort)
    const serverPort = parsePort(port)
    if (wsPort === null || serverPort === null) {
      setStoreError(t('errors', 'invalid_port'))
      return
    }
    // the same account logging in again (its session was lost) resumes its game
    if (!isSameAccount(loadConn(), serverHost.trim() || proxyHost.trim(), serverPort, username.trim())) {
      clearActiveGame()
      clearActiveDraft()
      clearActiveConstruct()
    }
    void doConnect(
      proxyHost.trim(),
      wsPort,
      serverHost.trim() || proxyHost.trim(),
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
            <Tabs
              variant="segmented"
              className="login-presets-row"
              value={preset}
              onChange={handleSelectPreset}
              items={[
                { id: 'local', icon: 'home', label: t('login.server_local'), title: t('login.server_local') },
                { id: 'official', icon: 'globe', label: t('login.server_official'), title: t('login.server_official') },
                { id: 'xdhs', icon: 'users', label: t('login.server_xdhs'), title: t('login.server_xdhs') },
                { id: 'custom', icon: 'settings', label: t('login.server_custom'), title: t('login.server_custom') },
              ]}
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
  
          {/* Network Connection Configuration Box */}
          <details className="login-network-box">
            <summary className="login-network-header">
              <span className="network-box-title" title={t('login.network_config')}>{t('login.network_config')}</span>
              <span className="network-box-hint">{serverHost}:{port}</span>
            </summary>
            <div className="login-network-fields">
              <div className="network-field-row">
                <Field className="network-field-proxy" label={t('login.proxy')}>
                  <input
                    value={proxyHost}
                    onChange={(e) => {
                      setProxyHost(e.target.value)
                      setPreset('custom')
                    }}
                  />
                </Field>
                <Field className="network-field-port" label={t('login.proxy_port')}>
                  <input
                    value={proxyPort}
                    onChange={(e) => {
                      setProxyPort(e.target.value)
                      setPreset('custom')
                    }}
                    type="number"
                  />
                </Field>
              </div>
              <div className="network-field-row">
                <Field className="network-field-host" label={t('login.xmage_server')}>
                  <input
                    value={serverHost}
                    onChange={(e) => {
                      setServerHost(e.target.value)
                      setPreset('custom')
                    }}
                  />
                </Field>
                <Field className="network-field-port" label={t('login.port')}>
                  <input
                    value={port}
                    onChange={(e) => {
                      setPort(e.target.value)
                      setPreset('custom')
                    }}
                    type="number"
                  />
                </Field>
              </div>
            </div>
          </details>
  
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

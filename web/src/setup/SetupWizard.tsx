import { useEffect, useState } from 'react'
import Button from '../ui/Button'
import Select from '../ui/Select'
import { useTranslation } from '../i18n'
import DialogShell from '../ui/DialogShell'
import { LanguageSection, InterfaceSection, BoardSection, SoundSection, GameplayQuickSection } from '../settings/sections'
import AvatarImage from '../lobby/AvatarImage'
import AvatarPickerModal from '../lobby/AvatarPickerModal'
import CountryFlag from '../lobby/CountryFlag'
import { guessDefaultFlag } from '../lobby/defaultFlag'
import { sortedFlags, countryName } from '../lobby/flags'
import ServerPicker from '../lobby/ServerPicker'
import { OFFICIAL_HOST, draftOf, parsePort, problemOf, rememberCustomServer, withAddress, type ServerDraft } from '../lobby/serverPresets'
import { loadConn, saveConn, type ConnectionInfo } from '../state/persistence'
import { markSetupDone, SETUP_CONN_EVENT } from './setupFlag'
import './SetupWizard.css'
import Field from '../ui/Field'

type StepId = 'language' | 'identity' | 'server' | 'board' | 'soundplay' | 'done'

const STEPS: StepId[] = ['language', 'identity', 'server', 'board', 'soundplay', 'done']

export default function SetupWizard({ onClose }: { onClose: () => void }) {
  const { t, lang } = useTranslation()
  const [step, setStep] = useState(0)
  const [username, setUsername] = useState(() => loadConn()?.username ?? (import.meta.env.DEV ? 'player1' : ''))
  const [password, setPassword] = useState(() => loadConn()?.password ?? (import.meta.env.DEV ? 'password' : ''))
  const [flagName, setFlagName] = useState(() => loadConn()?.flagName ?? guessDefaultFlag())
  const [avatarId, setAvatarId] = useState(() => loadConn()?.avatarId ?? 10)
  const [showAvatarPicker, setShowAvatarPicker] = useState(false)
  const [server, setServer] = useState<ServerDraft>(() => draftOf(loadConn()))
  const [identityError, setIdentityError] = useState(false)
  const [showProblem, setShowProblem] = useState(false)

  const stepId = STEPS[step]
  const isLast = stepId === 'done'
  // U4-2: el servidor público (beta) no usa contraseñas; el campo se
  // deshabilita, se limpia y no viaja en la conexión guardada.
  const passwordDisabledOnBeta = server.serverHost.trim() === OFFICIAL_HOST

  useEffect(() => {
    if (passwordDisabledOnBeta && password) setPassword('')
  }, [passwordDisabledOnBeta, password])

  const checkServer = (): boolean => {
    const target = server.preset === 'custom' ? withAddress(server, server.serverHost) : server
    const wrong = problemOf(target) !== null
    setServer(target)
    setShowProblem(wrong)
    return !wrong
  }

  const goNext = () => {
    if (stepId === 'identity' && !username.trim()) {
      setIdentityError(true)
      return
    }
    if (stepId === 'server' && !checkServer()) return
    setIdentityError(false)
    setStep(step + 1)
  }

  const buildConn = (): ConnectionInfo => ({
    wsHost: server.proxyHost.trim() || 'localhost',
    proxyPort: parsePort(server.proxyPort) ?? 8787,
    serverHost: server.serverHost.trim(),
    port: parsePort(server.port) ?? 17171,
    username: username.trim(),
    password: passwordDisabledOnBeta ? '' : password,
    flagName,
    avatarId,
  })

  const finish = () => {
    if (!username.trim()) {
      setStep(STEPS.indexOf('identity'))
      setIdentityError(true)
      return
    }
    if (!checkServer()) {
      setStep(STEPS.indexOf('server'))
      return
    }
    rememberCustomServer(server)
    const conn = buildConn()
    saveConn(conn)
    window.dispatchEvent(new CustomEvent(SETUP_CONN_EVENT, { detail: conn }))
    markSetupDone()
    onClose()
  }

  const skip = () => {
    // Omitir deja el login INTACTO: solo marca el setup como hecho. Persistir
    // una conexión por defecto (proxy 8787) pisaba el ?proxyPort= del e2e y
    // lanzaba los tests fake contra el proxy real (causa raíz de los 77 fallos
    // de staging/lobby del 2026-09-05→09-11).
    markSetupDone()
    onClose()
  }

  const serverLabel = server.preset === 'custom' ? `${server.serverHost}:${server.port}` : t('login', `server_${server.preset}`)

  return (
    <DialogShell
      labelledBy="setup-title"
      titleId="setup-title"
      size="lg"
      testId="setup-wizard"
      legacyPanelClass="setup-wizard"
      onClose={onClose}
      kickerIcon="sparkles"
      kickerLabel={t('setup', 'title')}
      title={t('setup', stepId === 'language' ? 'welcome_title' : stepId === 'done' ? 'done_title' : `step_${stepId}` as 'step_language')}
      topRight={<span className="setup-counter" data-testid="setup-counter">{t('setup', 'step_of', { current: step + 1, total: STEPS.length })}</span>}
      closeInCorner
    >
      {/* Keyed by step so every step opens at its top, not at the previous step's scroll. */}
      <div className="setup-body" key={stepId} data-testid="setup-body">
        {stepId === 'language' && (
          <>
            <p className="setup-lead">{t('setup', 'welcome_desc')}</p>
            <LanguageSection />
          </>
        )}
        {stepId === 'identity' && (
          <>
            <p className="setup-lead">{t('setup', 'step_identity_desc')}</p>
            <div className="setup-identity">
              <button
                type="button"
                className="setup-avatar"
                onClick={() => setShowAvatarPicker(true)}
                data-testid="setup-avatar"
                title={t('setup', 'avatar_change')}
              >
                <AvatarImage avatarId={avatarId} username={username} size="large" />
                <span className="setup-avatar-flag"><CountryFlag flagName={flagName} /></span>
              </button>
              <div className="setup-identity-fields">
                <Field
                  className="setup-field"
                  label={t('login', 'username')}
                  error={identityError && <span data-testid="setup-username-error">{t('setup', 'username_required')}</span>}
                >
                  <input value={username} onChange={(e) => { setUsername(e.target.value); setIdentityError(false) }} maxLength={14} required aria-invalid={identityError || undefined} data-testid="setup-username" autoComplete="username" />
                </Field>
                <Field
                  className="setup-field"
                  label={t('login', 'password')}
                  hint={passwordDisabledOnBeta && t('login', 'password_disabled_beta')}
                  hintTone="warn"
                >
                  <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" disabled={passwordDisabledOnBeta} data-testid="setup-password" />
                </Field>
                <Field className="setup-field" label={t('login', 'flag')}>
                  <Select
                    value={flagName}
                    onChange={setFlagName}
                    options={sortedFlags(lang).map((f) => ({ value: f.code, label: `${f.emoji} ${countryName(f.code, lang)}`, text: countryName(f.code, lang) }))}
                    data-testid="setup-flag"
                  />
                </Field>
              </div>
            </div>
          </>
        )}
        {stepId === 'server' && (
          <>
            <p className="setup-lead">{t('setup', 'step_server_desc')}</p>
            <ServerPicker
              idPrefix="setup"
              expanded
              explainProblem
              value={server}
              problem={showProblem ? problemOf(server) : null}
              onChange={(next) => {
                setServer(next)
                setShowProblem(false)
              }}
            />
          </>
        )}
        {stepId === 'board' && (
          <>
            <p className="setup-lead">{t('setup', 'step_board_desc')}</p>
            <InterfaceSection />
            <BoardSection />
          </>
        )}
        {stepId === 'soundplay' && (
          <>
            <p className="setup-lead">{t('setup', 'step_soundplay_desc')}</p>
            <SoundSection />
            <GameplayQuickSection />
          </>
        )}
        {stepId === 'done' && (
          <>
            <p className="setup-lead">{t('setup', 'done_desc')}</p>
            <ul className="setup-summary">
              <li><strong>{t('login', 'username')}:</strong> {username || '—'}</li>
              <li><strong>{t('login', 'server_target')}:</strong> {serverLabel}</li>
            </ul>
          </>
        )}
      </div>
      <div className="setup-footer">
        {!isLast
          ? <Button variant="link" size="sm" onClick={skip} data-testid="setup-skip">{t('setup', 'skip')}</Button>
          : <span />}
        <div className="setup-nav">
          {step > 0 && (
            <Button onClick={() => setStep(step - 1)} data-testid="setup-back">
              {t('lobby', 'wizard_back')}
            </Button>
          )}
          {!isLast && (
            <Button variant="primary" onClick={goNext} data-testid="setup-next">
              {t('lobby', 'wizard_next')}
            </Button>
          )}
          {isLast && (
            <Button variant="primary" onClick={finish} data-testid="setup-enter">
              {t('setup', 'enter')}
            </Button>
          )}
        </div>
      </div>
      {showAvatarPicker && (
        <AvatarPickerModal
          selectedAvatarId={avatarId}
          onSelect={(id) => setAvatarId(id)}
          onClose={() => setShowAvatarPicker(false)}
        />
      )}
    </DialogShell>
  )
}

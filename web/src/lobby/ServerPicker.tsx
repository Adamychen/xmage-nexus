import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '../i18n'
import Field from '../ui/Field'
import Icon, { type IconName } from '../ui/Icon'
import {
  hasOwnProxy, proxyLabel, parseServerAddress, selectPreset, serverPresets, withAddress,
  type ServerDraft, type ServerPreset, type ServerProblem,
} from './serverPresets'
import './ServerPicker.css'

const ICONS: Record<ServerPreset, IconName> = { official: 'globe', xdhs: 'users', custom: 'key', local: 'home' }

interface ServerPickerProps {
  value: ServerDraft
  onChange: (next: ServerDraft) => void
  /** The options stay on screen instead of folding into the chosen one. */
  expanded?: boolean
  problem?: ServerProblem | null
  /** Says what is wrong under the field; without it the field is only marked. */
  explainProblem?: boolean
  idPrefix: string
}

export default function ServerPicker({ value, onChange, expanded = false, problem = null, explainProblem = false, idPrefix }: ServerPickerProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [proxyEdited, setProxyEdited] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const addressRef = useRef<HTMLInputElement>(null)
  const proxyRef = useRef<HTMLDetailsElement>(null)
  const focusNext = useRef<'address' | 'chosen' | null>(null)

  useEffect(() => {
    const target = focusNext.current
    focusNext.current = null
    if (target === 'address') addressRef.current?.focus()
    else if (target === 'chosen') rootRef.current?.querySelector<HTMLElement>('[data-chosen]')?.focus()
  })

  useEffect(() => {
    if (problem === 'proxy' && proxyRef.current) proxyRef.current.open = true
  }, [problem])

  const listed = expanded || open
  const custom = value.preset === 'custom'
  const presets = listed ? serverPresets() : [value.preset]
  const patch = (part: Partial<ServerDraft>) => onChange({ ...value, ...part })
  const patchProxy = (part: Partial<ServerDraft>) => {
    setProxyEdited(true)
    patch(part)
  }

  const pick = (preset: ServerPreset) => {
    setOpen(false)
    setProxyEdited(false)
    focusNext.current = preset === 'custom' ? 'address' : 'chosen'
    onChange(selectPreset(value, preset))
  }

  const toggle = (next: boolean) => {
    focusNext.current = 'chosen'
    setOpen(next)
  }

  const portError = explainProblem && t('errors', 'invalid_port')

  return (
    <div
      className="server-picker"
      ref={rootRef}
      data-testid={`${idPrefix}-server`}
      data-preset={value.preset}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation()
        toggle(false)
      }}
    >
      <div className={`server-options${listed ? ' is-listed' : ''}`} role="group" aria-label={t('login', 'server_target')}>
        {presets.map((id) => {
          const chosen = id === value.preset
          return (
            <button
              key={id}
              type="button"
              className="server-option"
              data-chosen={chosen || undefined}
              data-testid={listed ? `${idPrefix}-preset-${id}` : `${idPrefix}-server-current`}
              aria-pressed={listed ? chosen : undefined}
              aria-expanded={listed ? undefined : false}
              onClick={() => (listed ? pick(id) : toggle(true))}
            >
              <span className="server-option-icon"><Icon name={ICONS[id]} size={16} /></span>
              <span className="server-option-text">
                <span className="server-option-name">{t('login', `server_${id}`)}</span>
                <span className="server-option-desc">{t('login', `server_${id}_desc`)}</span>
              </span>
              {listed
                ? <span className="server-option-mark" aria-hidden="true" />
                : <span className="server-option-change">{t('login', 'server_change')}</span>}
            </button>
          )
        })}
      </div>
      {custom && !open && (
        <div className="server-custom">
          <div className="server-row">
            <Field
              label={t('login', 'server_address')}
              error={explainProblem && problem === 'address' && <span data-testid={`${idPrefix}-server-host-error`}>{t('errors', 'server_address_required')}</span>}
            >
              <input
                ref={addressRef}
                value={value.serverHost}
                onChange={(e) => patch({ serverHost: e.target.value })}
                onPaste={(e) => {
                  const text = e.clipboardData.getData('text')
                  if (!parseServerAddress(text).port) return
                  e.preventDefault()
                  onChange(withAddress(value, text))
                }}
                onBlur={(e) => {
                  const next = withAddress(value, e.target.value)
                  if (next.serverHost !== value.serverHost || next.port !== value.port) onChange(next)
                }}
                placeholder="xmage.example.com"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={problem === 'address' || undefined}
                data-testid={`${idPrefix}-server-host`}
              />
            </Field>
            <Field
              className="server-port"
              label={t('login', 'port')}
              error={problem === 'port' && portError && <span data-testid={`${idPrefix}-server-port-error`}>{portError}</span>}
            >
              <input
                value={value.port}
                onChange={(e) => patch({ port: e.target.value })}
                inputMode="numeric"
                aria-invalid={problem === 'port' || undefined}
                data-testid={`${idPrefix}-port`}
              />
            </Field>
          </div>
          <p className="server-custom-hint">{t('login', 'server_address_hint')}</p>
        </div>
      )}
      {!open && (custom || proxyEdited || hasOwnProxy(value)) && (
        <details className="server-proxy" ref={proxyRef} data-testid={`${idPrefix}-proxy`}>
          <summary>
            <span className="server-proxy-title">{t('login', 'network_config')}</span>
            <span className="server-proxy-address">{proxyLabel(value)}</span>
          </summary>
          <div className="server-row">
            <Field label={t('login', 'proxy')}>
              <input
                value={value.proxyHost}
                onChange={(e) => patchProxy({ proxyHost: e.target.value })}
                autoCapitalize="none"
                spellCheck={false}
                data-testid={`${idPrefix}-proxy-host`}
              />
            </Field>
            <Field
              className="server-port"
              label={t('login', 'proxy_port')}
              error={problem === 'proxy' && portError && <span data-testid={`${idPrefix}-proxy-port-error`}>{portError}</span>}
            >
              <input
                value={value.proxyPort}
                onChange={(e) => patchProxy({ proxyPort: e.target.value })}
                inputMode="numeric"
                aria-invalid={problem === 'proxy' || undefined}
                data-testid={`${idPrefix}-proxy-port`}
              />
            </Field>
          </div>
        </details>
      )}
    </div>
  )
}

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Button from '../ui/Button'
import { useAnchoredPanel } from '../ui/anchoredPanel'
import { useEscape } from '../ui/useEscape'
import { useTranslation, plural } from '../i18n'
import type { ConnectionInfo } from '../state/persistence'
import { parsePing } from './PingBadge'

interface Props {
  conn: ConnectionInfo | null
  onlineCount: number
  infoPing?: string | null
  onChangeServer: () => void
}

export default function ConnectionStatus({ conn, onlineCount, infoPing, onChangeServer }: Props) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const close = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, [])
  useEscape(close, open)
  useAnchoredPanel(open, triggerRef, panelRef, { align: 'start', matchWidth: false })

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  const ping = parsePing(infoPing)
  const rows = [
    { label: t('lobby', 'conn_proxy'), value: `${conn?.wsHost ?? ''}:${conn?.proxyPort ?? ''}` },
    { label: t('lobby', 'conn_server'), value: `${conn?.serverHost ?? ''}:${conn?.port ?? ''}` },
    ...(ping.ms === null ? [] : [{ label: t('lobby', 'conn_ping'), value: `${ping.ms} ms` }]),
    { label: t('lobby', 'conn_players'), value: String(onlineCount) },
  ]

  return (
    <>
      <Button
        ref={triggerRef}
        variant="ghost"
        size="sm"
        className="conn-info"
        title={t('lobby', 'conn_details')}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        data-testid="conn-info"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="conn-status-dot" />
        <span className="conn-info-text">{conn?.wsHost}</span>
        <span className="conn-info-count">{onlineCount} {plural('lobby', 'online_count', onlineCount)}</span>
      </Button>
      {open && createPortal(
        <div ref={panelRef} id={panelId} role="dialog" aria-label={t('lobby', 'conn_details')} className="ui-popover ui-popover--fixed conn-panel" data-testid="conn-panel">
          <dl className="conn-panel-rows">
            {rows.map((row) => (
              <div key={row.label}>
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          <Button
            variant="ghost"
            icon="logout"
            onClick={() => {
              setOpen(false)
              onChangeServer()
            }}
          >
            {t('lobby', 'conn_change')}
          </Button>
        </div>,
        document.body,
      )}
    </>
  )
}

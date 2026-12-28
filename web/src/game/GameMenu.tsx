import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MenuItem from '../ui/MenuItem'
import CloseButton from '../ui/CloseButton'
import Checkbox from '../ui/Checkbox'
import {
  returnToLobby,
  parkGame,
  concedeGame,
  concedeMatch,
  openRollbackDialog,
  useGame,
  useSettings,
  setSetting,
  setState,
  useStore,
} from '../state/store'
import { useFullscreen } from '../utils/fullscreen'
import { useTranslation } from '../i18n'
import { soundManager } from '../audio/soundManager'
import Icon from '../ui/Icon'
import { sendTriggerAutoOrder, sendManaPaymentMode } from '../net/commands'
import { everyoneElseLeft, matchIsOver } from '../state/gameUtils'
import type { ManaPaymentAction } from '../net/commands'
import type { ManaPaymentStored } from '../state/persistence'
import { clearAutoAnswers, removeAutoAnswer } from './autoAnswers'
import { clearChoiceMemory, removeChoiceMemory } from './choiceMemory'
import { confirmDialog } from '../ui/confirmDialog'
import { useEscape } from '../ui/useEscape'
import { menuKeyDown, useAnchoredPanel, useMenuFocus } from '../ui/anchoredPanel'
import { inverseZoom } from '../appearance/zoom'
import './GameMenu.css'

const MENU_MAX_HEIGHT = 420

export default function GameMenu() {
  const { t } = useTranslation()
  const game = useGame()
  const gameId = useStore((s) => s.gameId)
  const settings = useSettings()
  const [open, setOpen] = useState(false)
  const [openedByKey, setOpenedByKey] = useState(false)
  const [isFullscreenActive, toggleFullscreen] = useFullscreen()

  const me = game?.players?.find((p) => p.controlled)
  const matchGoesOn = useStore((s) =>
    (s.gameEnd != null && !matchIsOver(s.gameEnd)) || s.sideboardScreen != null || s.pendingSideboardScreen != null)
  const matchOver = useStore((s) => matchIsOver(s.gameEnd))
  const alone = everyoneElseLeft(game?.players) && !matchGoesOn

  const toggleManaPayment = (key: keyof ManaPaymentStored) => {
    const next = { ...settings.manaPayment, [key]: !settings.manaPayment[key] }
    // the server half (confirm empty pool) goes with the stops, from setSetting (SET-11)
    setSetting('manaPayment', next)
    if (key === 'confirmEmptyPool' || key === 'smart') return
    if (!gameId) return
    const action: ManaPaymentAction | null =
      key === 'auto'
        ? next.auto
          ? 'MANA_AUTO_PAYMENT_ON'
          : 'MANA_AUTO_PAYMENT_OFF'
        : key === 'restricted'
          ? next.restricted
            ? 'MANA_AUTO_PAYMENT_RESTRICTED_ON'
            : 'MANA_AUTO_PAYMENT_RESTRICTED_OFF'
          : key === 'useFirstAbility'
            ? next.useFirstAbility
              ? 'USE_FIRST_MANA_ABILITY_ON'
              : 'USE_FIRST_MANA_ABILITY_OFF'
            : null
    if (action) void sendManaPaymentMode(action, gameId)
  }

  const manaRows: Array<{ key: keyof ManaPaymentStored; label: string; tip: string; testid: string }> = [
    { key: 'auto', label: t('game', 'mana_payment_auto'), tip: t('game', 'mana_payment_auto_tip'), testid: 'game-menu-mana-auto' },
    { key: 'restricted', label: t('game', 'mana_payment_restricted'), tip: t('game', 'mana_payment_restricted_tip'), testid: 'game-menu-mana-restricted' },
    { key: 'useFirstAbility', label: t('game', 'mana_payment_first'), tip: t('game', 'mana_payment_first_tip'), testid: 'game-menu-mana-first' },
    { key: 'confirmEmptyPool', label: t('game', 'mana_payment_confirm'), tip: t('game', 'mana_payment_confirm_tip'), testid: 'game-menu-mana-confirm' },
    { key: 'smart', label: t('game', 'mana_payment_smart'), tip: t('game', 'mana_payment_smart_tip'), testid: 'game-menu-mana-smart' },
  ]

  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const close = () => {
    setOpen(false)
  }
  const closeAndFocus = useCallback(() => {
    setOpen(false)
    triggerRef.current?.focus()
  }, [])
  useEscape(closeAndFocus, open)
  useAnchoredPanel(open, triggerRef, panelRef, { align: 'end', matchWidth: false, maxHeight: MENU_MAX_HEIGHT })
  useMenuFocus(open && openedByKey, panelRef)

  const toggleMenu = () => {
    soundManager.play('ui_click', 'ui')
    setOpen((prev) => !prev)
  }

  return (
    <div className="game-menu">
      <button
        ref={triggerRef}
        type="button"
        className={`game-menu-btn ${open ? 'is-open' : ''}`}
        data-testid="game-menu-btn"
        title={t('game', 'game_menu')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpenedByKey(false)
          toggleMenu()
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            setOpenedByKey(true)
            toggleMenu()
          }
        }}
      >
        ⋯
      </button>
      {/* DLG-15: the menu and the sheet that closes it are drawn on the body, together. Left in the
          strip, the panel is ranked inside whatever layer the board happens to be: a filter or a
          shake on any box above it is enough to put the sheet over the menu's own items. */}
      {open && createPortal(
        <>
          <div className="game-menu-overlay" data-testid="game-menu-overlay" onClick={close} />
          <div
            ref={panelRef}
            className="ui-popover ui-popover--fixed ui-menu-panel game-menu-panel board-surface"
            role="menu"
            data-testid="game-menu"
            style={{ zoom: inverseZoom(settings.uiScale) }}
            onKeyDown={(e) => menuKeyDown(e, panelRef.current, closeAndFocus)}
          >
            {me && !matchOver && (
              <MenuItem
                data-testid="game-menu-lobby"
                onClick={() => {
                  close()
                  parkGame()
                }}
              >
                <Icon name="home" size={13} /> {t('game', 'go_to_lobby_keep_playing')}
              </MenuItem>
            )}
            {me && (
              <MenuItem
                danger
                className="leave-game-btn"
                onClick={async () => {
                  close()
                  if (await confirmDialog(t('game', 'concede_confirm'), { danger: true })) {
                    if (gameId) await concedeGame(gameId)
                  }
                }}
                title={t('game', 'concede_confirm')}
              >
                <Icon name="flag" size={13} /> {t('game', 'concede')}
              </MenuItem>
            )}
            <MenuItem
              danger={!alone}
              className="leave-match-btn"
              onClick={async () => {
                close()
                if (alone) {
                  returnToLobby()
                  return
                }
                const msg = me ? t('game', 'concede_prompt') : t('game', 'leave_spectate_prompt')
                if (await confirmDialog(msg, { danger: !!me })) {
                  if (me && gameId) {
                    await concedeMatch(gameId)
                  } else {
                    returnToLobby()
                  }
                }
              }}
              title={!alone && me ? t('game', 'concede_prompt') : t('game', 'return_to_lobby')}
            >
              <Icon name="door" size={13} /> {t('game', 'leave')}
            </MenuItem>
            {game?.rollbackTurnsAllowed && !!me && (
              <MenuItem
                className="rollback-game-btn"
                onClick={() => {
                  openRollbackDialog()
                  close()
                }}
                title={t('game', 'rollback_title')}
              >
                <Icon name="undo" size={13} /> {t('game', 'rollback')}
              </MenuItem>
            )}
            {!!me && !!gameId && (
              <MenuItem
                data-testid="game-menu-trigger-reset"
                title={t('game', 'trigger_menu_reset')}
                onClick={() => {
                  void sendTriggerAutoOrder('TRIGGER_AUTO_ORDER_RESET_ALL', gameId)
                  close()
                }}
              >
                <Icon name="refresh" size={13} /> {t('game', 'trigger_menu_reset')}
              </MenuItem>
            )}
            {!!me && (
              <>
                <div className="game-menu-divider" />
                <div className="game-menu-section-label" data-testid="game-menu-mana-label">
                  {t('game', 'mana_payment_title')}
                </div>
                {manaRows.map((row) => (
                  <Checkbox
                    key={row.key}
                    className="game-menu-check"
                    title={row.tip}
                    data-testid={row.testid}
                    checked={settings.manaPayment[row.key]}
                    onChange={() => toggleManaPayment(row.key)}
                    label={row.label}
                  />
                ))}
              </>
            )}
            {!!me && (
              <>
                <div className="game-menu-divider" />
                <div className="game-menu-section-label" data-testid="game-menu-auto-answers-label">
                  {t('game', 'auto_answers_title', { count: settings.autoAnswers.length })}
                </div>
                {settings.autoAnswers.length === 0 && (
                  <div className="game-menu-auto-empty">{t('game', 'auto_answers_empty')}</div>
                )}
                {settings.autoAnswers.map((rule) => (
                  <div key={rule.id} className="game-menu-auto-row" data-testid={`game-menu-auto-rule-${rule.id}`}>
                    <span className="game-menu-auto-text" title={rule.pattern}>{rule.pattern}</span>
                    <span className={`game-menu-auto-badge ${rule.answer ? 'is-yes' : 'is-no'}`}>
                      {rule.answer ? t('common', 'yes') : t('common', 'no')}
                    </span>
                    <CloseButton
                      variant="danger"
                      size="sm"
                      title={t('common', 'delete') ?? ''}
                      label={t('game', 'auto_answers_delete', { pattern: rule.pattern })}
                      data-testid={`game-menu-auto-delete-${rule.id}`}
                      onClick={() => setSetting('autoAnswers', removeAutoAnswer(settings.autoAnswers, rule.id))}
                    />
                  </div>
                ))}
                {settings.autoAnswers.length > 0 && (
                  <MenuItem
                    data-testid="game-menu-auto-clear"
                    onClick={() => {
                      setSetting('autoAnswers', clearAutoAnswers())
                      close()
                    }}
                  >
                    <Icon name="trash" size={13} /> {t('game', 'auto_answers_clear')}
                  </MenuItem>
                )}
                <div className="game-menu-section-label" data-testid="game-menu-choice-memory-label">
                  {t('game', 'choice_memory_title', { count: settings.choiceMemory.length })}
                </div>
                {settings.choiceMemory.length === 0 && (
                  <div className="game-menu-auto-empty">{t('game', 'choice_memory_empty')}</div>
                )}
                {settings.choiceMemory.map((rule) => (
                  <div key={rule.id} className="game-menu-auto-row" data-testid={`game-menu-choice-rule-${rule.id}`}>
                    <span className="game-menu-auto-text" title={`${rule.pattern} → ${rule.value}`}>{rule.value}</span>
                    <CloseButton
                      variant="danger"
                      size="sm"
                      title={t('common', 'delete') ?? ''}
                      label={t('game', 'choice_memory_delete', { pattern: rule.pattern })}
                      data-testid={`game-menu-choice-delete-${rule.id}`}
                      onClick={() => setSetting('choiceMemory', removeChoiceMemory(settings.choiceMemory, rule.id))}
                    />
                  </div>
                ))}
                {settings.choiceMemory.length > 0 && (
                  <MenuItem
                    data-testid="game-menu-choice-clear"
                    onClick={() => {
                      setSetting('choiceMemory', clearChoiceMemory())
                      close()
                    }}
                  >
                    <Icon name="trash" size={13} /> {t('game', 'choice_memory_clear')}
                  </MenuItem>
                )}
              </>
            )}
            <div className="game-menu-divider" />
            <MenuItem
              data-testid="game-menu-settings"
              onClick={() => {
                setState({ gameModal: 'settings' })
                close()
              }}
            >
              <Icon name="settings" size={13} /> {t('common', 'settings')}
            </MenuItem>
            <MenuItem
              data-testid="game-menu-help"
              title={t('game', 'help_wiki')}
              onClick={() => {
                setState({ gameModal: 'help' })
                close()
              }}
            >
              <Icon name="bookOpen" size={13} /> {t('game', 'help_wiki')}
            </MenuItem>
            <MenuItem
              data-testid="game-menu-report"
              title={t('system', 'report_title')}
              onClick={() => {
                setState({ gameModal: 'report' })
                close()
              }}
            >
              <Icon name="bug" size={13} /> {t('system', 'report_title')}
            </MenuItem>
            <MenuItem
              data-testid="game-menu-fullscreen"
              title={isFullscreenActive ? t('game', 'exit_fullscreen') : t('game', 'enter_fullscreen')}
              onClick={() => void toggleFullscreen()}
            >
              <Icon name="maximize" size={13} /> {isFullscreenActive ? t('game', 'exit_fullscreen') : t('game', 'enter_fullscreen')}
            </MenuItem>
          </div>
        </>,
        document.body,
      )}
    </div>
  )
}

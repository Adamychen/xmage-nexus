import { useCallback, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MenuItem from '../ui/MenuItem'
import {
  returnToLobby,
  parkGame,
  concedeGame,
  concedeMatch,
  openRollbackDialog,
  useGame,
  useSettings,
  setState,
  useStore,
} from '../state/store'
import { useFullscreen } from '../utils/fullscreen'
import { useTranslation } from '../i18n'
import { soundManager } from '../audio/soundManager'
import Icon from '../ui/Icon'
import { everyoneElseLeft, matchIsOver } from '../state/gameUtils'
import { confirmDialog } from '../ui/confirmDialog'
import { useEscape } from '../ui/useEscape'
import { menuKeyDown, useAnchoredPanel, useMenuFocus } from '../ui/anchoredPanel'
import { inverseZoom } from '../appearance/zoom'
import './GameMenu.css'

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
  const canPark = !!me && !matchOver
  const canRewind = !!me && !!game?.rollbackTurnsAllowed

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
  useAnchoredPanel(open, triggerRef, panelRef, { align: 'end', matchWidth: false })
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
            {(canPark || canRewind) && (
              <div className="game-menu-group" role="group">
                {canPark && (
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
                {canRewind && (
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
              </div>
            )}
            <div className="game-menu-group" role="group">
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
            <div className="game-menu-group game-menu-exit" role="group">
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
            </div>
          </div>
        </>,
        document.body,
      )}
    </div>
  )
}

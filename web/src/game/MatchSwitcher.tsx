import { useLayoutEffect, useRef, useState } from 'react'
import Button from '../ui/Button'
import DropdownMenu from '../ui/DropdownMenu'
import Icon from '../ui/Icon'
import MenuItem from '../ui/MenuItem'
import { switchToGame, useStore } from '../state/store'
import type { MatchEntry } from '../state/state'
import type { GameView } from '../net/types'
import { useTranslation } from '../i18n'
import { useNarrowScreen } from './useNarrowScreen'
import './MatchSwitcher.css'

const MAX_STRIP_SHARE = 0.3

/** A duel is known by its opponent, a bigger game by its table. */
export function matchLabel(entry: MatchEntry, view: GameView | null = entry.view): string {
  const rivals = (view?.players ?? []).filter((p) => !p.controlled).map((p) => p.name)
  if (rivals.length === 1) return `vs ${rivals[0]}`
  return entry.tableName ?? (rivals.length > 0 ? rivals.join(', ') : '…')
}

export default function MatchSwitcher() {
  const { t } = useTranslation()
  const matches = useStore((s) => s.matches)
  const currentId = useStore((s) => s.gameId)
  const game = useStore((s) => s.game)
  const narrow = useNarrowScreen()
  const rootRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  const [crowded, setCrowded] = useState(false)

  const entries = Object.values(matches)
  const others = entries.filter((m) => m.gameId !== currentId)
  const shown = others.length > 0

  useLayoutEffect(() => {
    const strip = rootRef.current?.closest<HTMLElement>('.game-strip')
    const tabs = measureRef.current
    if (!strip || !tabs) return
    const measure = () => setCrowded(tabs.offsetWidth > strip.offsetWidth * MAX_STRIP_SHARE)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    observer.observe(tabs)
    return () => observer.disconnect()
  }, [shown])

  if (!shown) return null

  const label = (m: MatchEntry) => matchLabel(m, m.gameId === currentId ? game : m.view)
  const status = (m: MatchEntry) => {
    if (m.ended) return <span className="match-tab-status">{t('game', 'match_finished')}</span>
    if (!m.waiting) return null
    return (
      <span className="match-tab-status is-waiting">
        <Icon name="bell" size={11} /> {t('game', 'notify_your_turn')}
      </span>
    )
  }
  const content = (m: MatchEntry) => <>{label(m)} {status(m)}</>
  const go = (m: MatchEntry) => void switchToGame(m.gameId)
  const waiting = others.some((m) => m.waiting)
  const title = t('game', 'matches_in_progress')

  return (
    <div ref={rootRef} className="match-switcher" data-testid="match-switcher">
      <div ref={measureRef} className="match-switcher-measure" aria-hidden="true">
        {entries.map((m) => <span key={m.gameId} className="ui-btn ui-btn--sm match-tab">{content(m)}</span>)}
      </div>
      {narrow || crowded ? (
        <DropdownMenu
          className="match-switcher-menu"
          data-testid="match-switcher-btn"
          aria-label={`${title}: ${entries.length}${waiting ? ` · ${t('game', 'notify_your_turn')}` : ''}`}
          icon="swap"
          label={<>{entries.length}{waiting && <Icon name="bell" size={11} className="match-switcher-bell" />}</>}
        >
          {entries.map((m) => (
            <MenuItem
              key={m.gameId}
              role="menuitem"
              className="match-menu-item"
              data-testid={`match-tab-${m.gameId}`}
              selected={m.gameId === currentId}
              aria-current={m.gameId === currentId ? 'true' : undefined}
              onClick={() => go(m)}
            >
              {content(m)}
            </MenuItem>
          ))}
        </DropdownMenu>
      ) : (
        <div className="match-tabs" role="group" aria-label={title}>
          {entries.map((m) => (
            <Button
              key={m.gameId}
              size="sm"
              variant={m.gameId === currentId ? 'soft' : 'subtle'}
              className="match-tab"
              data-testid={`match-tab-${m.gameId}`}
              aria-current={m.gameId === currentId ? 'true' : undefined}
              onClick={() => go(m)}
            >
              {content(m)}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}

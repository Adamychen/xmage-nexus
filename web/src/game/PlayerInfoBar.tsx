import type { ReactNode } from 'react'
import type { CardView, GameView, PlayerView } from '../net/types'
import { useStore } from '../state/store'
import { formatTimer, isUnlimitedTime, useTickingTimer } from '../utils/timer'
import AvatarImage from '../lobby/AvatarImage'
import CountryFlag from '../lobby/CountryFlag'
import { useTweenNumber } from './useTweenNumber'
import { useCombatHeld } from '../board/useCombatHeld'
import { isPlayerDefeated, isPlayerOut } from '../board/boardShared'
import { useTranslation } from '../i18n'
import { t as tStatic } from '../i18n'
import Icon from '../ui/Icon'
import { clickableProps } from '../ui/clickable'
import CounterGlyph from '../board/CounterGlyph'
import { counterTip } from '../board/counterName'
import { counterArtUrl } from '../board/glyphs/counterArt'
import { useChangeFlag } from './useChangeFlag'
import { DamageNumbers } from '../board/DamageNumber'
import { counterPulseClass } from '../board/useCounterPulse'
import { POISON_LETHAL } from '../board/gameTransitionEngine'
import { usePlayerCounters } from './usePlayerCounters'
import CommanderDamageDropdown from './CommanderDamageDropdown'
import './PlayerInfoBar.css'

interface PlayerInfoBarProps {
  player: PlayerView
  side: 'opp' | 'my'
  compact?: boolean
  onClick?: () => void
  isTarget?: boolean
  onHover?: (card: CardView | null, rect?: DOMRect) => void
  onContextMenu?: (e: React.MouseEvent) => void
  pool?: ReactNode
  /** Cards of this player's hand the viewer can see, and how to open them. */
  /** Arena's own chip: photo, name and life with no frame, the floating mana beside it. */
  bare?: boolean
}

function renderCounterIcon(name: string): React.ReactNode {
  // BRD-53: the counter's own symbol where the game has one; the rest keep a glyph.
  if (counterArtUrl(name)) return <CounterGlyph name={name} />
  const n = name.toLowerCase()
  if (n.includes('commander')) return <Icon name="crown" size={13} />
  return <Icon name="sparkles" size={12} />
}

function getCounterTokenCard(name: string, count: number): CardView {
  const n = name.toLowerCase()
  if (n.includes('poison')) {
    return { name: 'Poison Counter', displayName: `Poison Counter (${count}/10)`, manaValue: 0 } as CardView
  }
  if (n.includes('energy')) {
    return { name: 'Energy Reserve', displayName: `Energy Reserve (${count})`, manaValue: 0 } as CardView
  }
  if (n.includes('rad')) {
    return { name: 'Rad Counter', displayName: `Rad Counter (${count})`, manaValue: 0 } as CardView
  }
  if (n.includes('experience')) {
    return { name: 'Experience Counter', displayName: `Experience Counter (${count})`, manaValue: 0 } as CardView
  }
  if (n.includes('ticket')) {
    return { name: 'Ticket Counter', displayName: `Ticket Counter (${count})`, manaValue: 0 } as CardView
  }
  if (n.includes('acorn')) {
    return { name: 'Acorn Counter', displayName: `Acorn Counter (${count})`, manaValue: 0 } as CardView
  }
  if (n.includes('speed')) {
    return { name: 'Speed', displayName: `Speed (${count})`, manaValue: 0 } as CardView
  }
  return { name: `${name} Counter`, displayName: `${name} (${count})`, manaValue: 0 } as CardView
}

function getCurseInfo(player: PlayerView, game: GameView | null): { count: number; firstCard: CardView } | null {
  if (!player.attachments || player.attachments.length === 0) return null
  const count = player.attachments.length

  let firstCard: CardView | null = null
  if (game?.players) {
    for (const p of game.players) {
      for (const [id, perm] of Object.entries(p.battlefield ?? {})) {
        if (player.attachments.includes(id)) {
          firstCard = perm as CardView
          break
        }
      }
      if (firstCard) break
    }
  }

  return {
    count,
    firstCard: firstCard ?? ({
      name: 'Curse',
      displayName: `${tStatic('game', 'curse')} (${count})`,
      manaValue: 0,
    } as CardView),
  }
}

export default function PlayerInfoBar({
  player,
  side,
  compact = false,
  onClick,
  isTarget = false,
  onHover,
  onContextMenu,
  pool,
  bare = false,
}: PlayerInfoBarProps) {
  const myConn = useStore((s) => s.conn)
  const game = useStore((s) => s.game)
  const { t } = useTranslation()
  const rawUserData = player.userData as
    | { avatarId?: number; flagName?: string; constructedRating?: number; limitedRating?: number; generalRating?: number }
    | undefined
  const avatarId =
    rawUserData?.avatarId ??
    (player.isHuman ? (player.controlled ? (myConn?.avatarId ?? 10) : 10) : 13)
  const flagName = rawUserData?.flagName
  // Real per-player rating from the wire (userData travels with every PlayerView);
  // null when absent → no badge (never a fabricated default).

  const hasPriority = !!player.hasPriority
  // Turno activo (quién juega ahora) ≠ prioridad (quién puede actuar).
  // Fuente: activePlayerId de la partida, con fallback al flag del jugador.
  const isTurnActive = game?.activePlayerId
    ? game.activePlayerId === player.playerId
    : !!player.isActive
  const timeLeft = useTickingTimer(player.priorityTimeLeftSecs, hasPriority)
  // BRD-90: a game without a limit sends 0 seconds, the same as a player who ran out. Only the
  // limit of the game (0 = none) tells them apart; timerActive follows priority, timed or not.
  const secsLeft = player.priorityTimeLeftSecs ?? 0
  const ranOut = (game?.priorityTime ?? 0) > 0 && !!player.timerActive
  const hasTimer = !isUnlimitedTime(secsLeft) && (secsLeft > 0 || ranOut)
  const isTimeLow = hasTimer && timeLeft > 0 && timeLeft <= 30
  const timerTier = !isTimeLow ? '' : timeLeft <= 5 ? 'critical' : timeLeft <= 10 ? 'urgent' : 'warn'
  const [turnStarted, clearTurnStarted] = useChangeFlag(isTurnActive)
  const turnGlow = turnStarted && isTurnActive
  const bufferTimeLeft = player.bufferTimeLeft ?? 0
  const hasBuffer = bufferTimeLeft > 0

  const winsNeeded = player.winsNeeded ?? (player.wins ? player.wins : 0)
  const wins = player.wins ?? 0
  const showMatchWins = winsNeeded > 1 || wins > 0

  const shownLife = useCombatHeld(player.playerId, player.life ?? 0)
  const life = useTweenNumber(shownLife)

  const { counters: activeCounters, pulses: counterPulses } = usePlayerCounters(player)
  const isDefeated = isPlayerOut(player)
  const wasDefeated = isPlayerDefeated(player)
  const showTurn = isTurnActive && !isDefeated

  const curseInfo = getCurseInfo(player, game)

  const handleMouseEnter = (card: CardView, e: React.MouseEvent) => {
    if (onHover) {
      onHover(card, e.currentTarget.getBoundingClientRect())
    }
  }

  const handleMouseLeave = () => {
    if (onHover) {
      onHover(null)
    }
  }

  const badgesEl = curseInfo && (
        <div className="player-badges">
          <span
            className="badge badge-curse interactive-badge"
            title={`${curseInfo.count} ${t('game', 'curse')}`}
            onMouseEnter={(e) => handleMouseEnter(curseInfo.firstCard, e)}
            onMouseLeave={handleMouseLeave}
          >
            <Icon name="skull" size={13} /><span className="badge-sub-level">{curseInfo.count}</span>
          </span>
        </div>
      )

  const bareChip = bare
  const timerEl = hasTimer ? (
    <span
      className={`player-timer-badge ${isTimeLow ? 'timer-low' : ''} ${timerTier} ${hasPriority ? 'timer-active' : ''}`}
      title={t('game', 'priority_time_left')}
    >
      <span className="timer-icon"><Icon name="timer" size={12} /></span>
      <span key={timeLeft} className="timer-value">{formatTimer(timeLeft)}</span>
      {hasBuffer && (
        <span className="timer-buffer" title={t('game', 'buffer_time_left')}>
          +{formatTimer(bufferTimeLeft)}
        </span>
      )}
    </span>
  ) : null

  const counterBadges = (
    <>
      {activeCounters.map((c) => {
            const tokenCard = getCounterTokenCard(c.name, c.count)
            const kind = c.name.toLowerCase()
            const pulse = counterPulses[c.name]
            const lethal = kind === 'poison' && c.count >= POISON_LETHAL
            return (
              <span
                key={c.name}
                className={`counter player-counter-badge counter-${kind} interactive-badge${counterPulseClass(pulse)}${lethal ? ' is-lethal' : ''}`}
                data-counter={kind}
                title={`${counterTip(c.name, c.count)}${kind === 'poison' ? '/10' : ''}`}
                onMouseEnter={(e) => handleMouseEnter(tokenCard, e)}
                onMouseLeave={handleMouseLeave}
              >
                <span className="counter-emoji">{renderCounterIcon(c.name)}</span>
                <span className={`counter-val${pulse?.tick ? ` counter-tick is-${pulse.direction}` : ''}`}>{c.count}</span>
                {pulse?.scale && <span key={`ring-${pulse.seq}`} className="counter-change-ring" aria-hidden="true" />}
              </span>
            )
          })}

    </>
  )

  const countersEl = (
    <>
      {!bareChip && counterBadges}
      {!bareChip && timerEl}
    </>
  )

  return (
    <div
      data-player-id={player.playerId}
      data-life={player.life != null ? String(player.life) : undefined}
      className={`player-info-bar ${side} ${compact ? 'compact' : ''} ${bare ? 'is-bare' : ''} ${isTarget ? 'targetable' : ''} ${hasPriority ? 'has-priority' : ''} ${showTurn ? 'is-turn' : ''} ${isDefeated ? 'player-defeated' : ''} ${turnGlow ? 'active-glow' : ''}`}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onAnimationEnd={(e) => {
        if (turnStarted && e.target === e.currentTarget) clearTurnStarted()
      }}
      {...clickableProps(onClick)}
    >
      <DamageNumbers targetKey={`player:${player.playerId}`} />
      <div
        className={`player-avatar ${hasPriority ? 'avatar-active' : ''}`}
        data-player-anchor={player.playerId}
      >
        <AvatarImage
          avatarId={avatarId}
          username={player.name}
          size={compact ? 'small' : 'medium'}
        />
        {flagName && <CountryFlag flagName={flagName} className="player-avatar-flag" />}
      </div>

      <div className="player-details">
        <div className="player-name-row">
          <span className="player-name" data-priority={player.hasPriority || undefined}>
            {player.name}
          </span>
          {isDefeated && (
            wasDefeated ? (
              <span className="player-status-badge status-defeated"><Icon name="skull" size={12} /> {t('game', 'status_defeated')}</span>
            ) : (
              <span className="player-status-badge status-left"><Icon name="door" size={12} /> {t('game', 'status_left')}</span>
            )
          )}
          {showMatchWins && (
            <span className="match-wins-dots" title={`${t('game', 'match_wins')}: ${wins}/${winsNeeded}`}>
              {Array.from({ length: Math.max(1, winsNeeded) }).map((_, i) => (
                <span key={i} className={`win-dot ${i < wins ? 'won' : 'pending'}`}>
                  {i < wins ? '●' : '○'}
                </span>
              ))}
            </span>
          )}
        </div>

        <div className="player-counters">
            <span className={`counter life-counter ${shownLife <= 5 ? 'low-life' : ''} ${shownLife <= 2 ? 'critical' : ''}`} title={t('game', 'life')}>
              <span className="counter-icon"><Icon name="heart" size={12} /></span>
              <span className="life-value" key={shownLife}>{life}</span>
              <CommanderDamageDropdown game={game} player={player} side={side} onHoverCard={onHover} />
            </span>
            {countersEl}
          </div>

      </div>

      {bare && pool && <div className="bare-pool" data-testid="bare-pool" onClick={(e) => e.stopPropagation()}>{pool}</div>}
      {bareChip && activeCounters.length > 0 && (
        <div
          className="bare-counters"
          data-testid="bare-counters"
        >
          {counterBadges}
        </div>
      )}
      {bareChip && timerEl && <div className="bare-timer" data-testid="bare-timer">{timerEl}</div>}

      {badgesEl}
    </div>
  )
}

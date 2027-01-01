import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { CardView, GameView } from '../net/types'
import type { FeedbackPrompt } from './feedback'
import { useTranslation } from '../i18n'
import PassMenu from './PassMenu'
import Icon, { type IconName } from '../ui/Icon'
import { activeSkipOf } from './skips'
import { controlInfo } from '../state/control'
import { useStore } from '../state/store'
import { formatTimer, useTickingTimer } from '../utils/timer'
import { stackTypeLabel } from '../board/stackEntries'
import { useLocalizedCardName } from '../cards/cardLocalization'
import { LADDER, ladderIndex, type LadderGlyph } from './ladderSteps'
import { nextStep } from './nextStep'
import { PhaseGlyph } from './PhaseGlyph'
import { LONG_WAIT_SECS, formatElapsed, useElapsedSeconds, waitingState, type WaitingState } from './waitingState'
import './ActionButton.css'

interface ActionButtonProps {
  game: GameView | null
  feedback: FeedbackPrompt | null
  gameId: string | null
  canPass: boolean
  onPass: () => void
  onSkip: (action: string) => void
  busy?: boolean
  /** PRM-25: the current phase is one a card added, so where it leads is not known. */
  inAdditionalPhase?: boolean
}

const SHORTCUT_HINT = /\s*[(（][^)）]*[)）]\s*$/
const NAME_SLOT = '\u0000'

function NamedLabel({ template, name }: { template: string; name: string }) {
  const at = template.indexOf(NAME_SLOT)
  if (!name || at < 0) return <>{template.replace(NAME_SLOT, name)}</>
  return (
    <>
      {template.slice(0, at)}
      <span className="action-btn-name" data-testid="action-btn-name">{name}</span>
      {template.slice(at + NAME_SLOT.length)}
    </>
  )
}

/** PRM-25: a name that gives way and a tail that does not: "Turno de BlackMag… · Bloqueadores". */
function NamedSubline({ template, name, tail }: { template: string; name: string; tail: string }) {
  const title = `${template.replace(NAME_SLOT, name)}${tail}`
  return (
    <span className="action-btn-sublabel action-btn-subline" title={title}>
      <NamedLabel template={template} name={name} />
      {tail && <span>{tail}</span>}
    </span>
  )
}

function StackSubline({ top, count }: { top: CardView; count: number }) {
  const { t } = useTranslation()
  const source = top.sourceCard ?? top
  const { displayName } = useLocalizedCardName(source)
  const name = source.name ? displayName : stackTypeLabel(top, t)
  return <NamedSubline template={NAME_SLOT} name={name} tail={` · ${t('game', 'stack')} (${count})`} />
}

function WaitingClock({ waiting }: { waiting: WaitingState | null }) {
  const { t } = useTranslation()
  const elapsed = useElapsedSeconds(waiting?.key ?? null)
  const timeLeft = useTickingTimer(waiting?.timeLeftSecs ?? 0, waiting?.timeLeftSecs != null)
  if (!waiting) return null
  const long = elapsed >= LONG_WAIT_SECS
  return (
    <span
      className={`action-btn-sublabel action-waiting-clock ${long ? 'is-long' : ''}`}
      data-testid="waiting-clock"
      data-elapsed={elapsed}
      title={long ? t('game', 'waiting_long_hint') : undefined}
    >
      <span className="action-waiting-thinking">{t('game', 'waiting_thinking', { time: formatElapsed(elapsed) })}</span>
      {waiting.timeLeftSecs != null && (
        <span className="action-waiting-left">
          <span className="action-waiting-sep">{' · '}</span>
          <Icon name="timer" size={10} /> {t('game', 'waiting_time_left', { time: formatTimer(timeLeft) })}
        </span>
      )}
    </span>
  )
}

export default function ActionButton({
  game,
  feedback,
  gameId: _gameId,
  canPass,
  onPass,
  onSkip,
  busy = false,
  inAdditionalPhase = false,
}: ActionButtonProps) {
  const { t } = useTranslation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuByKey, setMenuByKey] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const me = game?.players?.find((p) => p.controlled)
  const waitingFor = useStore((s) => s.waitingFor)
  const waiting = waitingState(game, feedback, waitingFor)
  const stackObjects = Object.values(game?.stack ?? {})
  const stackItems = stackObjects.length
  const activeSkip = activeSkipOf(me)
  const control = controlInfo(game)
  const combatChosen = useStore((s) => s.combat?.chosen) ?? []

  useEffect(() => {
    if (!menuOpen) return
    const handlePointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  const passLabel = t('game', 'pass_priority').replace(SHORTCUT_HINT, '')
  let label = passLabel
  let labelNode: ReactNode = null
  let sublabel: string | null = null
  let modeClass = 'action-pass'
  let modeIcon: IconName = 'play'
  let glyph: LadderGlyph | null = null
  let sublabelNode: ReactNode = null
  let hint = t('game', 'action_main_hint')

  if (waiting?.preGame) {
    label = waiting.name ? t('game', 'mulligan_waiting_for', { name: waiting.name }) : t('game', 'mulligan_waiting_others')
    if (waiting.name) labelNode = <NamedLabel template={t('game', 'mulligan_waiting_for', { name: NAME_SLOT })} name={waiting.name} />
    modeClass = 'action-waiting'
    modeIcon = 'hourglass'
  } else if (waiting) {
    label = t('game', 'waiting_for', { name: waiting.name })
    labelNode = <NamedLabel template={t('game', 'waiting_for', { name: NAME_SLOT })} name={waiting.name} />
    modeClass = 'action-waiting'
    modeIcon = 'hourglass'
  } else if (stackItems > 0) {
    label = t('game', 'resolve')
    sublabelNode = <StackSubline top={stackObjects[0]} count={stackItems} />
    hint = t('game', 'resolve_hint')
    modeClass = 'action-resolve'
    modeIcon = 'zap'
  } else if (feedback?.mode === 'combat') {
    // CMB-11, PRM-19: the button says what pressing it does right now. With nothing declared that
    // is "no attacks", and the count of what is declared is the sublabel, as the official client
    // reads: the player never confirms "attackers" when there are none.
    const isAtk = feedback.isDeclaringAttackers === true
    const picked = combatChosen.length
    label = picked === 0
      ? (isAtk ? t('game', 'combat_no_attacks') : t('game', 'combat_no_blocks'))
      : (isAtk ? t('game', 'confirm_attackers') : t('game', 'confirm_blockers'))
    if (picked > 0) {
      sublabel = isAtk
        ? t('game', 'combat_attackers_count', { count: picked })
        : t('game', 'combat_blockers_count', { count: picked })
    }
    modeClass = picked === 0 ? 'action-combat-empty' : 'action-combat'
    modeIcon = 'swords'
  } else if (me && (me.hasPriority || (me.isActive && canPass && !control.priorityIsControlled))) {
    modeClass = 'action-priority'
    if (me.isActive) {
      const next = nextStep(game!, inAdditionalPhase)
      label = t('game', next.labelKey)
      glyph = next.glyph
      sublabel = t('game', 'your_turn')
      hint = t('game', 'go_hint')
    } else {
      const active = game?.players?.find((p) => p.playerId === game.activePlayerId)?.name || game?.activePlayerName || ''
      const step = LADDER[ladderIndex(game?.step)]
      const stepName = step ? t('game', step.shortKey ?? step.nameKey) : ''
      label = t('game', 'pass_short')
      if (active) {
        sublabelNode = <NamedSubline template={t('game', 'turn_of', { name: NAME_SLOT })} name={active} tail={stepName && ` · ${stepName}`} />
      } else {
        sublabel = t('game', 'opponent_turn')
      }
      hint = t('game', 'pass_hint')
    }
  } else if (control.priorityIsControlled) {
    label = passLabel
    sublabel = t('game', 'controlling_turn', { name: control.actingName ?? '' })
    modeClass = 'action-priority'
    modeIcon = 'play'
  } else if (!canPass) {
    label = `${t('common', 'loading')}`
    modeClass = 'action-waiting'
    modeIcon = 'hourglass'
  }

  if (activeSkip && modeClass !== 'action-waiting') {
    if (modeClass === 'action-priority') {
      label = passLabel
      glyph = null
    }
    sublabelNode = null
    hint = t('game', 'action_main_hint')
    sublabel = t('game', 'skip_active_to', { dest: t('game', activeSkip.labelKey) })
  }

  const isInteractive = canPass && !busy && modeClass !== 'action-waiting'

  return (
    <div className="action-button-container" ref={containerRef}>
      <div className={`big-action-split ${activeSkip ? 'has-skip' : ''}`}>
        <button
          type="button"
          className={`big-action-btn ${modeClass} ${isInteractive ? 'interactive' : 'disabled'}`}
          disabled={!isInteractive}
          onClick={onPass}
          title={waiting?.preGame ? `${label}. ${t('game', 'mulligan_waiting_hint')}` : waiting ? label : hint}
          aria-keyshortcuts="Space"
        >
          <span className="action-btn-glow" aria-hidden="true" />
          <div className="action-btn-content">
            <span className="action-btn-icon" aria-hidden="true">{glyph && !busy ? <PhaseGlyph glyph={glyph} size={17} /> : <Icon name={modeIcon} size={15} />}</span>
            <span className="action-btn-label">
              {busy ? t('game', 'action_sending') : (labelNode ?? label)}
            </span>
            <kbd className="action-btn-shortcut" aria-hidden="true"><span className="action-btn-space" /></kbd>
            {!busy && (sublabelNode ?? (sublabel && <span className="action-btn-sublabel action-btn-line" title={sublabel}>{sublabel}</span>))}
            {waiting && !busy && <WaitingClock waiting={waiting} />}
          </div>
        </button>
        {!!me && (
          <button
            ref={toggleRef}
            type="button"
            className={`big-action-toggle ${menuOpen ? 'is-open' : ''}`}
            data-testid="pass-split-toggle"
            title={t('game', 'pass_options')}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuByKey(false)
              setMenuOpen((prev) => !prev)
            }}
            onKeyDown={(e) => {
              if (!menuOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault()
                setMenuByKey(true)
                setMenuOpen(true)
              }
            }}
          >
            ▾
          </button>
        )}
      </div>
      {menuOpen && (
        <PassMenu
          game={game}
          focusFirst={menuByKey}
          onSkip={(action) => {
            setMenuOpen(false)
            onSkip(action)
          }}
        />
      )}
    </div>
  )
}

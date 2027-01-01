import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, render, fireEvent } from '@testing-library/react'
import PlayerInfoBar from './PlayerInfoBar'
import type { GameView, PlayerView } from '../net/types'
import { setState } from '../state/store'

import { makePlayer, playerGameView } from '../__fixtures__/gameViews'
import landDropFrame from '../../fixtures/recorded/land-drop.json' with { type: 'json' }
import monarchFrame from '../../fixtures/recorded/monarch.json' with { type: 'json' }
import dayNightFrame from '../../fixtures/recorded/day-night.json' with { type: 'json' }
import commanderPodFrame from '../../fixtures/recorded/commander-4.json' with { type: 'json' }
import restartedFrame from '../../fixtures/recorded/karn-restart.json' with { type: 'json' }
import clockTimeoutFrame from '../../fixtures/recorded/game-clock-timeout.json' with { type: 'json' }

const basePlayer: PlayerView = makePlayer({
  playerId: 'p1',
  name: 'Alice',
  life: 20,
  handCount: 7,
  libraryCount: 40,
  manaPool: { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 },
  controlled: true,
  isHuman: true,
})

describe('PlayerInfoBar', () => {

  it('renders basic player info (avatar, name, life)', () => {
    const { container } = render(<PlayerInfoBar player={basePlayer} side="my" />)
    expect(container.querySelector('.player-name')?.textContent).toBe('Alice')
    expect(container.querySelector('.life-value')?.textContent).toBe('20')
  })

  it('BRD-58: a seat in a game never carries its rank, however the server rates it', () => {
    const withRating: PlayerView = {
      ...basePlayer,
      userData: { generalRating: 1620, constructedRating: 1620, limitedRating: 1500 },
    }
    const { container } = render(<PlayerInfoBar player={withRating} side="my" />)
    expect(container.querySelector('.rank-badge')).toBeNull()
    expect(container.textContent).not.toContain('1620')
  })

  it('BRD-78: the chip leaves emblems and mechanics to the plaques and keeps counters and curses', () => {
    const player: PlayerView = {
      ...basePlayer,
      monarch: true,
      initiative: true,
      designationNames: ["City's Blessing", 'Speed'],
      commandList: [{ id: 'ring-1', name: 'The Ring', rules: ['One'] }, { id: 'dungeon-1', name: 'Undercity', cardTypes: ['Dungeon'] }],
      counters: [{ name: 'Poison', count: 2 }],
      attachments: ['curse-1'],
    }
    const { container } = render(<PlayerInfoBar player={player} side="my" />)
    expect([...container.querySelectorAll('.badge')].map((el) => el.className)).toEqual([expect.stringContaining('badge-curse')])
    expect(container.querySelector('.counter-poison')).not.toBeNull()
  })

  it('renders player counters and triggers token preview on hover', () => {
    const onHover = vi.fn()
    const counterPlayer: PlayerView = {
      ...basePlayer,
      counters: [
        { name: 'Poison', count: 4 },
        { name: 'Energy', count: 3 },
      ],
    }
    const { container } = render(<PlayerInfoBar player={counterPlayer} side="my" onHover={onHover} />)
    const poisonBadge = container.querySelector('.counter-poison')
    expect(poisonBadge).toBeDefined()
    expect(poisonBadge?.textContent).toContain('4')

    if (poisonBadge) {
      fireEvent.mouseEnter(poisonBadge)
      expect(onHover).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Poison Counter' }),
        expect.any(Object),
      )
    }
  })

  it('renders priority timer badge when priorityTimeLeftSecs > 0', () => {
    const timedPlayer: PlayerView = {
      ...basePlayer,
      hasPriority: true,
      priorityTimeLeftSecs: 95,
    }
    const { container } = render(<PlayerInfoBar player={timedPlayer} side="my" />)
    const timerBadge = container.querySelector('.player-timer-badge')
    expect(timerBadge).toBeDefined()
    expect(timerBadge?.classList.contains('timer-active')).toBe(true)
    expect(timerBadge?.querySelector('.timer-value')?.textContent).toBe('01:35')
  })

  it('marks timer low when timeLeft <= 30', () => {
    const lowTimePlayer: PlayerView = {
      ...basePlayer,
      priorityTimeLeftSecs: 20,
    }
    const { container } = render(<PlayerInfoBar player={lowTimePlayer} side="my" />)
    const timerBadge = container.querySelector('.player-timer-badge')
    expect(timerBadge?.classList.contains('timer-low')).toBe(true)
  })

  it('marks the timer critical at 5 seconds', () => {
    const { container } = render(<PlayerInfoBar player={{ ...basePlayer, priorityTimeLeftSecs: 5 }} side="my" />)
    const timerBadge = container.querySelector('.player-timer-badge')
    expect(timerBadge?.classList.contains('critical')).toBe(true)
    expect(timerBadge?.classList.contains('urgent')).toBe(false)
    expect(timerBadge?.classList.contains('warn')).toBe(false)
  })

  it('marks the timer urgent at 10 seconds and warn at 30', () => {
    const { container: urgent } = render(<PlayerInfoBar player={{ ...basePlayer, priorityTimeLeftSecs: 10 }} side="my" />)
    expect(urgent.querySelector('.player-timer-badge')?.classList.contains('urgent')).toBe(true)
    const { container: warn } = render(<PlayerInfoBar player={{ ...basePlayer, priorityTimeLeftSecs: 30 }} side="my" />)
    expect(warn.querySelector('.player-timer-badge')?.classList.contains('warn')).toBe(true)
  })

  it('glows only when this player becomes the active turn', () => {
    setState({ game: { ...playerGameView, activePlayerId: 'p1' } } as never)
    const opp = { ...basePlayer, playerId: 'p2', name: 'Bob', controlled: false }
    const { container, rerender } = render(<PlayerInfoBar player={opp} side="opp" />)
    const bar = container.querySelector('.player-info-bar')!
    expect(bar.classList.contains('active-glow')).toBe(false)

    act(() => {
      setState({ game: { ...playerGameView, activePlayerId: 'p2' } } as never)
    })
    rerender(<PlayerInfoBar player={opp} side="opp" />)
    expect(bar.classList.contains('active-glow')).toBe(true)

    fireEvent.animationEnd(bar)
    expect(bar.classList.contains('active-glow')).toBe(false)

    act(() => {
      setState({ game: { ...playerGameView, activePlayerId: 'p1', life: 19 } } as never)
    })
    rerender(<PlayerInfoBar player={opp} side="opp" />)
    expect(bar.classList.contains('active-glow')).toBe(false)
    setState({ game: null } as never)
  })

  it('hides the timer badge when the server sends no time limit (Integer.MAX_VALUE)', () => {
    const timelessPlayer: PlayerView = {
      ...basePlayer,
      hasPriority: true,
      timerActive: true,
      priorityTimeLeftSecs: 2147483647,
    }
    const { container } = render(<PlayerInfoBar player={timelessPlayer} side="my" />)
    expect(container.querySelector('.player-timer-badge')).toBeNull()
  })

  it('renders buffer time when bufferTimeLeft > 0', () => {
    const bufferPlayer: PlayerView = {
      ...basePlayer,
      hasPriority: true,
      priorityTimeLeftSecs: 90,
      bufferTimeLeft: 30,
    }
    const { container } = render(<PlayerInfoBar player={bufferPlayer} side="my" />)
    const buf = container.querySelector('.timer-buffer')
    expect(buf).not.toBeNull()
    expect(buf?.textContent).toContain('00:30')
  })

  describe('the clock of a player', () => {
    const LOOKS = [{}, { compact: true }, { bare: true }]
    const frame = (recorded: unknown) => (recorded as { gameView: GameView }).gameView
    const clocks = (game: GameView | null, players: PlayerView[]) => {
      setState({ game } as never)
      return LOOKS.flatMap((look) =>
        players.map((player) => {
          const { container, unmount } = render(<PlayerInfoBar player={player} side="opp" {...look} />)
          const text = container.querySelector('.player-timer-badge')?.textContent ?? null
          const line = container.querySelector('[data-testid="bare-timer"]') !== null
          unmount()
          return line === (text !== null && 'bare' in look) ? text : 'clock line without a clock'
        }),
      )
    }

    afterEach(() => setState({ game: null } as never))

    it.each([
      ['land-drop', landDropFrame],
      ['monarch', monarchFrame],
      ['day-night', dayNightFrame],
      ['commander-4', commanderPodFrame],
      ['karn-restart', restartedFrame],
    ])('BRD-90: no clock is drawn for anybody in a game without a time limit (%s)', (_name, recorded) => {
      const game = frame(recorded)
      expect(game.priorityTime).toBe(0)
      expect(game.players!.filter((p) => p.hasPriority && p.timerActive)).toHaveLength(1)
      expect(clocks(game, game.players!).filter((text) => text !== null)).toEqual([])
    })

    it('BRD-90: no clock is drawn for a buffer time without a time limit', () => {
      const game = frame(landDropFrame)
      expect(clocks(game, game.players!.map((p) => ({ ...p, bufferTimeLeft: 15 }))).filter((text) => text !== null)).toEqual([])
    })

    it('BRD-90: the clock stays at 00:00 for the player who ran out, in a game with a time limit', () => {
      const game = frame(clockTimeoutFrame)
      expect(game.priorityTime).toBe(300)
      expect(clocks(game, game.players!)).toEqual(LOOKS.flatMap(() => ['00:00', '05:00']))
    })

    it.each([[95, '01:35', ''], [20, '00:20', 'warn'], [8, '00:08', 'urgent'], [4, '00:04', 'critical']])(
      'BRD-90: the clock keeps its time, its buffer and its low-time colours in a game with a time limit (%i s)',
      (secs, text, tier) => {
        setState({ game: frame(clockTimeoutFrame) } as never)
        const player = { ...basePlayer, hasPriority: true, timerActive: true, priorityTimeLeftSecs: secs, bufferTimeLeft: 15 }
        const { container } = render(<PlayerInfoBar player={player} side="my" bare />)
        const badge = container.querySelector('.player-timer-badge')!
        expect(badge.textContent).toBe(`${text}+00:15`)
        expect(['warn', 'urgent', 'critical'].filter((name) => badge.classList.contains(name)).join()).toBe(tier)
      },
    )

    it('BRD-90: the clock needs time left while the limit of the game is not known', () => {
      const running = { ...basePlayer, hasPriority: true, timerActive: true }
      expect(clocks(null, [{ ...running, priorityTimeLeftSecs: 0 }, { ...running, priorityTimeLeftSecs: 95 }])).toEqual(
        LOOKS.flatMap(() => [null, '01:35']),
      )
    })
  })

  it('renders Curses badge when player has attachments', () => {    const onHover = vi.fn()
    const cursePlayer: PlayerView = {
      ...basePlayer,
      attachments: ['curse-1', 'curse-2'],
    }
    const { container } = render(<PlayerInfoBar player={cursePlayer} side="my" onHover={onHover} />)
    const badge = container.querySelector('.badge-curse')
    expect(badge).toBeDefined()
    expect(badge?.querySelector('svg')).not.toBeNull()
    expect(badge?.textContent).toContain('2')

    if (badge) {
      fireEvent.mouseEnter(badge)
      expect(onHover).toHaveBeenCalledWith(
        expect.objectContaining({ displayName: 'Maldición (2)' }),
        expect.any(Object),
      )
    }
  })

  it('marks the active player with turn glow only (no badge)', () => {
    const activePlayer: PlayerView = { ...basePlayer, isActive: true }
    const { container } = render(<PlayerInfoBar player={activePlayer} side="my" />)
    expect(container.querySelector('.player-info-bar.is-turn')).not.toBeNull()
    expect(container.querySelector('.player-status-badge.status-turn')).toBeNull()
  })

  it('shows no turn mark on the inactive player', () => {
    const { container } = render(<PlayerInfoBar player={basePlayer} side="opp" />)
    expect(container.querySelector('.player-info-bar.is-turn')).toBeNull()
    expect(container.querySelector('.player-status-badge.status-turn')).toBeNull()
  })

  it('hides the turn mark on defeated players even if active', () => {
    const deadActive: PlayerView = { ...basePlayer, isActive: true, life: 0, hasLeft: true }
    const { container } = render(<PlayerInfoBar player={deadActive} side="my" />)
    expect(container.querySelector('.player-info-bar.is-turn')).toBeNull()
    expect(container.querySelector('.player-status-badge.status-turn')).toBeNull()
    expect(container.querySelector('.player-status-badge.status-defeated')).not.toBeNull()
  })

  it('keeps turn mark and life on a player at 0 life who is still in the game', () => {
    const cantLose: PlayerView = { ...basePlayer, isActive: true, life: -1 }
    const { container } = render(<PlayerInfoBar player={cantLose} side="my" />)
    expect(container.querySelector('.player-info-bar.is-turn')).not.toBeNull()
    expect(container.querySelector('.player-status-badge.status-defeated')).toBeNull()
    expect(container.querySelector('.player-status-badge.status-left')).toBeNull()
  })

  it('marks a player who left with life above 0 as left', () => {
    const leaver: PlayerView = { ...basePlayer, hasLeft: true }
    const { container } = render(<PlayerInfoBar player={leaver} side="my" />)
    expect(container.querySelector('.player-status-badge.status-left')).not.toBeNull()
    expect(container.querySelector('.player-status-badge.status-defeated')).toBeNull()
  })
})

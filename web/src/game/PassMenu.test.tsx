import { render, fireEvent } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import PassMenu from './PassMenu'
import { activeSkipOf, SKIPS, CANCEL_SKIP_ACTION } from './skips'
import { reset } from '../state/store'
import { getState, setState } from '../state/state'
import { sendPlayerAction } from '../net/commands'
import { setLanguage } from '../i18n'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'

vi.mock('../net/commands', () => ({
  sendPlayerAction: vi.fn().mockResolvedValue({ ok: true }),
  updatePreferences: vi.fn().mockResolvedValue({ ok: true }),
}))

describe('skips', () => {
  it('KEY-6: defines 6 one-shot skips and no F6', () => {
    expect(SKIPS.map((s) => s.shortcut)).toEqual(['F4', 'F5', 'F7', 'F9', 'F10', 'F11'])
  })

  it('activeSkipOf reads the server passed* flags', () => {
    expect(activeSkipOf(null)).toBeNull()
    expect(activeSkipOf({})).toBeNull()
    expect(activeSkipOf({ passedAllTurns: true })?.key).toBe('myTurn')
    expect(activeSkipOf({ passedUntilStackResolved: true })?.key).toBe('stack')
  })
})

describe('PassMenu', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
    setLanguage('es')
  })

  function gameWith(meFlags: Record<string, boolean> = {}) {
    return makeGameView({
      players: [
        makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, ...meFlags }),
        makePlayer({ playerId: 'p2', name: 'Bob' }),
      ],
    })
  }

  it('CTL-5: the pass menu takes the focus only when the keyboard opened it, so Space still passes priority', () => {
    const { container, unmount } = render(<PassMenu game={gameWith()} onSkip={() => {}} />)
    expect(container.querySelector('.pass-menu')?.classList.contains('ui-popover')).toBe(true)
    expect(container.querySelector('.pass-menu')?.contains(document.activeElement)).toBe(false)
    unmount()
    const keyed = render(<PassMenu game={gameWith()} onSkip={() => {}} focusFirst />)
    expect(document.activeElement).toBe(keyed.container.querySelector('[data-testid="skip-turn"]'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(keyed.container.querySelector('[data-testid="skip-endStep"]'))
  })

  it('KEY-6, KEY-8: renders the 6 skips with their shortcuts', () => {
    const { container } = render(<PassMenu game={gameWith()} onSkip={() => {}} />)
    for (const key of ['turn', 'endStep', 'nextMain', 'myTurn', 'stack', 'beforeMine']) {
      expect(container.querySelector(`[data-testid="skip-${key}"]`)).not.toBeNull()
    }
    const keys = Array.from(container.querySelectorAll('.pass-menu-key')).map((k) => k.textContent)
    expect(keys).toEqual(expect.arrayContaining(['F4', 'F5', 'F7', 'F9', 'F10', 'F11']))
  })

  it('KEY-6: hides the cancel button without an active skip', () => {
    const { container } = render(<PassMenu game={gameWith()} onSkip={() => {}} />)
    expect(container.querySelector('[data-testid="skip-cancel"]')).toBeNull()
  })

  it('KEY-6: marks the active skip and offers cancel', () => {
    const onSkip = vi.fn()
    const { container } = render(<PassMenu game={gameWith({ passedAllTurns: true })} onSkip={onSkip} />)
    expect(container.querySelector('[data-testid="skip-myTurn"]')?.classList.contains('ui-menu-item--selected')).toBe(true)
    const cancel = container.querySelector('[data-testid="skip-cancel"]')
    expect(cancel).not.toBeNull()
    fireEvent.click(cancel!)
    expect(onSkip).toHaveBeenCalledWith(CANCEL_SKIP_ACTION)
  })

  it('exposes skips as menuitems inside the menu', () => {
    const { container } = render(<PassMenu game={gameWith()} onSkip={() => {}} />)
    expect(container.querySelector('.pass-menu')?.getAttribute('role')).toBe('menu')
    const items = container.querySelectorAll('[data-testid^="skip-"]')
    expect(items.length).toBeGreaterThan(0)
    for (const item of Array.from(items)) {
      expect(item.getAttribute('role')).toBe('menuitem')
    }
  })

  it('sends the skip action on click', () => {
    const onSkip = vi.fn()
    const { container } = render(<PassMenu game={gameWith()} onSkip={onSkip} />)
    fireEvent.click(container.querySelector('[data-testid="skip-stack"]')!)
    expect(onSkip).toHaveBeenCalledWith('PASS_PRIORITY_UNTIL_STACK_RESOLVED')
  })

  it('keeps the hold-priority and smart-stops checks, with stops living only in the header bar', () => {
    const { container } = render(<PassMenu game={gameWith()} onSkip={() => {}} />)
    expect(container.querySelector('.hold-priority-toggle input')).not.toBeNull()
    expect(container.querySelector('[data-testid="smart-stops-toggle"]')).not.toBeNull()
    expect(container.querySelectorAll('.phase-stop-btn').length).toBe(0)
  })

  it('SET-20: the hold-priority check turns the setting on and sends nothing', () => {
    const game = gameWith()
    setState({ phase: 'game', gameId: 'g-1', game })
    const { container } = render(<PassMenu game={game} onSkip={() => {}} />)
    fireEvent.click(container.querySelector('.hold-priority-toggle input')!)
    expect(getState().settings.holdPriority).toBe(true)
    expect(sendPlayerAction).not.toHaveBeenCalled()
  })
})

import { render, fireEvent } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import GameMenu from './GameMenu'
import { reset, setSetting } from '../state/store'
import { getState, setState } from '../state/state'
import { upsertMatch } from '../state/matches'
import { quitMatch, sendPlayerAction } from '../net/commands'
import { confirmDialog } from '../ui/confirmDialog'
import { setLanguage } from '../i18n'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'

vi.mock('../ui/confirmDialog', () => ({ confirmDialog: vi.fn().mockResolvedValue(true) }))

vi.mock('../net/commands', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../net/commands')>()
  return {
    ...mod,
    sendPlayerAction: vi.fn().mockResolvedValue({ ok: true }),
    quitMatch: vi.fn().mockResolvedValue({ ok: true }),
    stopWatching: vi.fn().mockResolvedValue({ ok: true }),
    leaveChat: vi.fn().mockResolvedValue({ ok: true }),
    leaveTable: vi.fn().mockResolvedValue({ ok: true }),
  }
})

function openMenu(container: HTMLElement) {
  const btn = container.querySelector('[data-testid="game-menu-btn"]')
  expect(btn).not.toBeNull()
  fireEvent.click(btn!)
  return document.querySelector('[data-testid="game-menu"]')
}

describe('GameMenu', () => {
  beforeEach(() => {
    reset()
    vi.clearAllMocks()
    setLanguage('es')
  })

  it('renders closed with only the ⋯ button', () => {
    const { container } = render(<GameMenu />)
    expect(container.querySelector('[data-testid="game-menu-btn"]')).not.toBeNull()
    expect(document.querySelector('[data-testid="game-menu"]')).toBeNull()
  })

  /** What the open menu offers, group by group, named by what each item does. */
  const groupsOf = (menu: Element) => Array.from(menu.querySelectorAll('[role="group"]')).map((group) =>
    Array.from(group.querySelectorAll('button')).map((item) =>
      item.getAttribute('data-testid')?.replace('game-menu-', '') ?? item.className.match(/(rollback-game|leave-game|leave-match)-btn/)?.[1]))

  it('DLG-16: a player gets eight items in three groups, with the way out last, and nothing else', () => {
    setState({
      gameId: 'g-1',
      game: makeGameView({
        rollbackTurnsAllowed: true,
        players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true }), makePlayer({ playerId: 'p2', name: 'Bob' })],
      }),
    })
    setSetting('autoAnswers', [{ id: 'a1', pattern: 'draw a card?', answer: true }])
    setSetting('choiceMemory', [{ id: 'c1', pattern: 'choose a tactic', value: 'Alpha' }])
    const { container } = render(<GameMenu />)
    const menu = openMenu(container)!
    expect(groupsOf(menu)).toEqual([
      ['lobby', 'rollback-game'],
      ['settings', 'help', 'report', 'fullscreen'],
      ['leave-game', 'leave-match'],
    ])
    expect(menu.querySelectorAll('button')).toHaveLength(8)
    expect(menu.querySelectorAll('input')).toHaveLength(0)
    expect(menu.textContent).not.toContain('draw a card?')
  })

  it('DLG-16: a spectator gets no empty group, only the ones with something in them', () => {
    const { container } = render(<GameMenu />)
    expect(groupsOf(openMenu(container)!)).toEqual([
      ['settings', 'help', 'report', 'fullscreen'],
      ['leave-match'],
    ])
  })

  it('shows no concede or rollback without a controlled player', () => {
    const { container } = render(<GameMenu />)
    const menu = openMenu(container)
    expect(menu!.querySelector('.leave-game-btn')).toBeNull()
    expect(menu!.querySelector('.rollback-game-btn')).toBeNull()
  })

  it('shows concede and rollback for a player when rollbacks are allowed', () => {
    setState({
      game: makeGameView({
        rollbackTurnsAllowed: true,
        players: [
          makePlayer({ playerId: 'p1', name: 'Alice', controlled: true }),
          makePlayer({ playerId: 'p2', name: 'Bob' }),
        ],
      }),
    })
    const { container } = render(<GameMenu />)
    const menu = openMenu(container)
    expect(menu!.querySelector('.leave-game-btn')).not.toBeNull()
    expect(menu!.querySelector('.rollback-game-btn')).not.toBeNull()
  })

  it('DLG-11: the menu asks for a window and closes, and draws none of them itself', () => {
    const { container } = render(<GameMenu />)
    for (const [item, modal] of [['settings', 'settings'], ['help', 'help'], ['report', 'report']] as const) {
      setState({ gameModal: null })
      const menu = openMenu(container)
      fireEvent.click(menu!.querySelector(`[data-testid="game-menu-${item}"]`)!)
      expect(getState().gameModal, item).toBe(modal)
      expect(document.querySelector('[data-testid="game-menu"]'), 'the menu closes behind it').toBeNull()
      // The window hangs from the screen, never from the menu: the board swaps under it when the
      // side panel is switched, and it used to take the open window with it.
      expect(document.body.querySelector('[data-testid="settings-modal"]')).toBeNull()
    }
  })

  it('DLG-15: the menu is drawn on the body beside its sheet, so no layer of the board can rank it under it', () => {
    const { container } = render(<GameMenu />)
    const menu = openMenu(container)!
    const sheet = document.querySelector('[data-testid="game-menu-overlay"]')!
    expect(menu.parentElement).toBe(document.body)
    expect(sheet.parentElement).toBe(document.body)
    fireEvent.click(sheet)
    expect(document.querySelector('[data-testid="game-menu"]')).toBeNull()
  })

  it('CTL-5: the arrows open the menu on its first item, a click leaves the focus where it was, and Escape closes it', () => {
    const { container } = render(<GameMenu />)
    const btn = container.querySelector<HTMLButtonElement>('[data-testid="game-menu-btn"]')!
    fireEvent.click(btn)
    const menu = document.querySelector('[data-testid="game-menu"]')!
    expect(menu.classList.contains('ui-popover')).toBe(true)
    expect(menu.contains(document.activeElement)).toBe(false)
    fireEvent.click(btn)
    btn.focus()
    fireEvent.keyDown(btn, { key: 'ArrowDown' })
    expect(document.querySelector('[data-testid="game-menu"]')?.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.querySelector('[data-testid="game-menu"]')).toBeNull()
    expect(document.activeElement).toBe(btn)
  })

  it('GME-1: leaving a game where every opponent has left does not concede', async () => {
    const { sendPlayerAction, quitMatch } = await import('../net/commands')
    setState({
      phase: 'game',
      gameId: 'g-alone',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p1', name: 'Alice', controlled: true }),
          makePlayer({ playerId: 'p2', name: 'Bob', hasLeft: true }),
        ],
      }),
    })

    const { container } = render(<GameMenu />)
    const menu = openMenu(container)
    fireEvent.click(menu!.querySelector('.leave-match-btn')!)

    await vi.waitFor(() => expect(getState().phase).toBe('lobby'))
    expect(quitMatch).toHaveBeenCalledWith('g-alone')
    expect(sendPlayerAction).not.toHaveBeenCalledWith('CONCEDE', 'g-alone')
  })

  it('GME-1: leaving after winning a game of a match that goes on asks before giving the match up', async () => {
    const { confirmDialog } = await import('../ui/confirmDialog')
    vi.mocked(confirmDialog).mockClear()
    vi.mocked(confirmDialog).mockResolvedValueOnce(false)
    setState({
      phase: 'game',
      gameId: 'g-won',
      game: makeGameView({
        players: [
          makePlayer({ playerId: 'p1', name: 'Alice', controlled: true }),
          makePlayer({ playerId: 'p2', name: 'Bob', hasLeft: true }),
        ],
      }),
      sideboardScreen: {
        deckName: 'Bolt', maindeck: [], sideboard: [], tableId: 't-1', parentTableId: null, timeLeft: 180, limited: false,
      },
    })

    const { container } = render(<GameMenu />)
    const menu = openMenu(container)
    fireEvent.click(menu!.querySelector('.leave-match-btn')!)

    await vi.waitFor(() => expect(confirmDialog).toHaveBeenCalled())
    expect(getState().phase).toBe('game')
  })

  describe('going to the lobby', () => {
    const playing = (gameEnd: unknown = null) => setState({
      phase: 'game', gameId: 'A', gameEnd: gameEnd as never,
      game: makeGameView({ players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true }), makePlayer({ playerId: 'p2', name: 'Bob' })] }),
    })

    it('GME-7: Go to lobby keeps the game and asks nothing', () => {
      playing()
      upsertMatch('A', {})
      const { container } = render(<GameMenu />)
      fireEvent.click(openMenu(container)!.querySelector('[data-testid="game-menu-lobby"]')!)
      expect(getState().phase).toBe('lobby')
      expect(getState().matches.A).toBeDefined()
      expect(confirmDialog).not.toHaveBeenCalled()
      expect(quitMatch).not.toHaveBeenCalled()
      expect(sendPlayerAction).not.toHaveBeenCalled()
    })

    it('GME-7: a spectator and a player whose match is over have no such entry', () => {
      const spectator = render(<GameMenu />)
      expect(openMenu(spectator.container)!.querySelector('[data-testid="game-menu-lobby"]')).toBeNull()
      spectator.unmount()
      playing({ matchView: { endTime: 1 } })
      const over = render(<GameMenu />)
      expect(openMenu(over.container)!.querySelector('[data-testid="game-menu-lobby"]')).toBeNull()
    })
  })
})

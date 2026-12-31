import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TableDetails from './TableDetails'
import { setLanguage } from '../i18n'
import { addToPlayerList, resetPlayerListsForTest } from './playerLists'

afterEach(() => {
  cleanup()
  resetPlayerListsForTest()
  setLanguage('es')
})

const onSelectUser = vi.fn()
const onClose = vi.fn()

function show(over: Record<string, unknown> = {}) {
  const table = {
    tableId: 't-1', tableName: 'Mesa test', gameType: 'Two Player Duel', deckType: 'Freeform', controllerName: 'Alice',
    tableState: 'WAITING', tableStateText: '', seatsInfo: '', seats: [], games: [], isTournament: false, rated: true,
    passworded: false, spectatorsAllowed: true, createTime: Date.now(), skillLevel: 0, ...over,
  } as never
  const noop = () => {}
  return render(
    <TableDetails table={table} users={[]} stagingTableId={null} busy={false} onSelectUser={onSelectUser} onClose={onClose}
      onJoinHuman={noop} onJoinAi={noop} onStart={noop} onWatch={noop} onResume={noop} onOpenBracket={noop} />,
  ).container
}

describe('TableDetails', () => {
  it('LBY-23: draws every seat the server reports, open ones included', () => {
    const c = show({ seats: [{ playerName: 'Alice', seatIndex: 0, playerType: 'HUMAN' }, { playerName: '', seatIndex: 1, playerType: 'HUMAN' }] })
    expect(c.querySelectorAll('.seat-badge').length).toBe(2)
    expect(c.querySelectorAll('.seat-badge.empty').length).toBe(1)
    cleanup()
    const pod = show({ seats: Array.from({ length: 8 }, (_, i) => ({ playerName: i < 2 ? `P${i}` : '', seatIndex: i, playerType: 'HUMAN' })) })
    expect(pod.querySelectorAll('.seat-badge.empty').length).toBe(6)
  })

  it('LBY-23: an occupied seat shows its player and rank emblem, keeps the numbers in its tooltip, and an AI seat names its AI', () => {
    const c = show({
      seats: [
        { playerName: 'Alice', seatIndex: 0, playerType: 'HUMAN', flagName: 'es', constructedRating: 1617, history: 'Matches: 8390 (Q:12) (12%)' },
        { playerName: '', seatIndex: 1, playerType: 'COMPUTER_MAD' },
      ],
    })
    expect(c.querySelector('.seat-ready-indicator')).toBeNull()
    expect(c.querySelector('.seat-crown')).not.toBeNull()
    const seat = c.querySelector('.seat-badge.occupied') as HTMLElement
    expect(seat.querySelector('.seat-rank')).not.toBeNull()
    expect(seat.textContent).not.toContain('1617')
    expect(seat.getAttribute('title')).toContain('ELO 1617')
    expect(c.querySelector('.seat-badge.empty.is-ai')?.textContent).toContain('Mad')
    fireEvent.click(seat)
    expect(onSelectUser).toHaveBeenCalledWith(expect.objectContaining({ userName: 'Alice', constructedRating: 1617 }))
  })

  it('LBY-37: marks the seats of friends and never marks an AI', () => {
    addToPlayerList('friends', 'bora')
    addToPlayerList('friends', 'Computer')
    const c = show({
      seats: ['Alice', 'Bora'].map((playerName, seatIndex) => ({ playerName, seatIndex, playerType: 'HUMAN' }))
        .concat({ playerName: 'Computer', seatIndex: 2, playerType: 'COMPUTER_MAD' }),
    })
    const marked = Array.from(c.querySelectorAll('.seat-badge'))
      .filter((seat) => seat.querySelector('.friend-mark'))
      .map((seat) => seat.querySelector('.seat-player-name')?.textContent)
    expect(marked).toEqual(['Bora'])
  })

  it('LBY-23: a table closed to spectators says so and cannot be watched', () => {
    const closed = show({ spectatorsAllowed: false })
    expect(closed.querySelector('.table-tag-no-spectators')).not.toBeNull()
    expect((closed.querySelector('[data-testid="watch-btn"]') as HTMLButtonElement).disabled).toBe(true)
    cleanup()
    const open = show()
    expect(open.querySelector('.table-tag-no-spectators')).toBeNull()
    expect((open.querySelector('[data-testid="watch-btn"]') as HTMLButtonElement).disabled).toBe(false)
  })

  it('a rated table carries a labelled badge and an unrated one says so in its facts', () => {
    setLanguage('en')
    expect(show({ rated: true }).querySelector('.table-tag-rated')?.textContent).toBe('Rated')
    cleanup()
    const unrated = show({ rated: false })
    expect(unrated.querySelector('.table-tag-rated')).toBeNull()
    expect(unrated.querySelector('.table-facts')?.textContent).toContain('Unrated')
  })

  it('LBY-23: the X and Escape close the panel', () => {
    onClose.mockClear()
    fireEvent.click(show().querySelector('.table-details-close')!)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

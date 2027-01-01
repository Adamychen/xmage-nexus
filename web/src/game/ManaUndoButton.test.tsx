import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import ManaUndoButton from './ManaUndoButton'
import { captureRewind, clearRewind, getRewind, viewRewind } from './rewind'
import { setState } from '../state/state'
import { reset } from '../state/store'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import * as cmds from '../net/commands'

vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  sendPlayerAction: vi.fn().mockResolvedValue({ ok: true }),
}))

const game = makeGameView({
  turn: 3,
  players: [makePlayer({
    playerId: 'me', name: 'Me', controlled: true, hasPriority: true, statesSavedSize: 1,
    manaPool: { red: 0, green: 2, blue: 0, white: 0, black: 0, colorless: 0 },
  })],
})

beforeEach(() => {
  reset()
  clearRewind()
  vi.clearAllMocks()
  setState({ phase: 'game', gameId: 'g-1', game })
})
afterEach(cleanup)

describe('ManaUndoButton', () => {
  it('MNA-19: sends the undo and waits for the answer without disappearing', async () => {
    render(<ManaUndoButton />)
    const button = screen.getByTestId('mana-undo') as HTMLButtonElement
    await act(async () => { fireEvent.click(button) })
    expect(cmds.sendPlayerAction).toHaveBeenCalledWith('UNDO', 'g-1')
    expect(screen.getByTestId('mana-undo')).toBe(button)
    expect(button.disabled).toBe(true)
  })

  it('MNA-19: is not drawn when there is nothing to undo', () => {
    setState({ game: { ...game, players: [{ ...game.players![0], statesSavedSize: -1 }] } })
    render(<ManaUndoButton />)
    expect(screen.queryByTestId('mana-undo')).toBeNull()
  })

  it('MNA-19: is not drawn while looking at an earlier moment of the game', () => {
    captureRewind('g-1', game)
    render(<ManaUndoButton />)
    expect(screen.queryByTestId('mana-undo')).not.toBeNull()
    act(() => viewRewind(getRewind().snapshots[0].key))
    expect(screen.queryByTestId('mana-undo')).toBeNull()
  })
})

import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cmds from '../net/commands'
import GameScreen from './GameScreen'
import { getState, initialState, setState } from '../state/state'
import { playerGameView } from '../__fixtures__/gameViews'
import { captureRewind, clearRewind, viewRewind, getRewind } from './rewind'
import type { FeedbackPrompt } from './feedback'

vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  sendPlayerBoolean: vi.fn(async () => ({ ok: true })),
  sendPlayerAction: vi.fn(async () => ({ ok: true })),
  sendPlayerUUID: vi.fn(async () => ({ ok: true })),
}))

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, String(v)) },
  }
}

function press(key: string, code: string, repeat: boolean) {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, repeat, bubbles: true, cancelable: true }))
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' })))
  vi.mocked(cmds.sendPlayerBoolean).mockClear()
  vi.mocked(cmds.sendPlayerAction).mockClear()
  vi.mocked(cmds.sendPlayerUUID).mockClear()
  setState({
    ...initialState,
    settings: { ...initialState.settings },
    conn: { serverHost: 'localhost', port: 17171, username: 'tester', wsHost: 'localhost', proxyPort: 8787 },
    gameId: 'game-1',
    game: playerGameView,
    myPlayerId: playerGameView.myPlayerId,
  } as never)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  setState({ ...initialState } as never)
})

describe('GameScreen held keys', () => {
  it('KEY-1, KEY-5: a held Space sends one pass, not one per auto-repeat keydown', async () => {
    render(<GameScreen />)
    await act(async () => { press(' ', 'Space', false) })
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(1)
    await act(async () => { press(' ', 'Space', true) })
    await act(async () => { press(' ', 'Space', true) })
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(1)
  })

  it('KEY-5, KEY-6: a held skip key (F4) sends one skip, not one per auto-repeat keydown', async () => {
    render(<GameScreen />)
    await act(async () => { press('F4', 'F4', true) })
    expect(cmds.sendPlayerAction).not.toHaveBeenCalled()
    await act(async () => { press('F4', 'F4', false) })
    expect(cmds.sendPlayerAction).toHaveBeenCalledTimes(1)
    expect(cmds.sendPlayerAction).toHaveBeenCalledWith('PASS_PRIORITY_UNTIL_NEXT_TURN', 'game-1')
    await act(async () => { press('F4', 'F4', true) })
    expect(cmds.sendPlayerAction).toHaveBeenCalledTimes(1)
  })
})

const ask = (message: string): FeedbackPrompt => ({
  method: 'GAME_ASK',
  gameId: 'game-1',
  title: 'Confirm',
  message,
  mode: 'boolean',
  options: [
    { id: 'left', label: 'Yes', value: 'true' },
    { id: 'right', label: 'No', value: 'false' },
  ],
  min: 0,
  max: 0,
})

const modes: FeedbackPrompt = {
  method: 'GAME_CHOOSE_ABILITY',
  gameId: 'game-1',
  title: 'Choose',
  message: 'Choose mode',
  mode: 'uuid',
  options: [
    { id: 'm1', label: 'Draw a card', value: 'm1' },
    { id: 'm2', label: 'Gain 3 life', value: 'm2' },
  ],
  min: 0,
  max: 1,
  required: true,
}

async function digit(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, code: `Digit${key}`, bubbles: true, cancelable: true, ...init }))
  })
}

describe('GameScreen digits', () => {
  afterEach(() => clearRewind())

  it.each([['1', true], ['2', false]] as const)('KEY-7: %s answers a yes/no with the focus away from its bar', async (key, answer) => {
    setState({ feedback: ask('Pay 2 life?') })
    render(<GameScreen />)
    await digit(key)
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(1)
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledWith(answer, 'game-1')
  })

  it('KEY-7: a digit picks the numbered card after the focus left the dialog options', async () => {
    setState({ feedback: modes })
    render(<GameScreen />)
    ;(document.activeElement as HTMLElement | null)?.blur()
    await digit('2')
    expect(cmds.sendPlayerUUID).toHaveBeenCalledTimes(1)
    expect(cmds.sendPlayerUUID).toHaveBeenCalledWith('m2', 'game-1')
  })

  it('KEY-3, KEY-5, KEY-7: a held digit, a modifier or a digit being typed answers nothing', async () => {
    setState({ feedback: ask('Pay 2 life?') })
    render(<GameScreen />)
    await digit('1', { repeat: true })
    for (const mod of ['ctrlKey', 'metaKey', 'altKey']) await digit('1', { [mod]: true })
    for (const tag of ['input', 'textarea', 'select']) {
      const field = document.body.appendChild(document.createElement(tag))
      await digit('1', {}, field)
      field.remove()
    }
    expect(cmds.sendPlayerBoolean).not.toHaveBeenCalled()
  })

  it('KEY-7: a ticked checkbox keeps the focus and the digit still answers', async () => {
    setState({ feedback: ask('Pay 2 life?') })
    const { getByRole } = render(<GameScreen />)
    await digit('1', {}, getByRole('checkbox'))
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledWith(true, 'game-1')
  })

  it('KEY-5, KEY-7: one press answers one prompt, though the next one opens with the key still down', async () => {
    setState({ feedback: ask('First?') })
    render(<GameScreen />)
    await digit('1')
    expect(getState().feedback).toBeNull()
    await act(async () => { setState({ feedback: ask('Second?') }) })
    await digit('1', { repeat: true })
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(1)
    await digit('1')
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(2)
  })

  it('KEY-7: nothing is sent twice while the answer is on its way', async () => {
    let arrive = () => {}
    vi.mocked(cmds.sendPlayerBoolean).mockImplementationOnce(() => new Promise((done) => { arrive = () => done({ ok: true } as never) }))
    setState({ feedback: ask('Pay 2 life?') })
    render(<GameScreen />)
    await digit('1')
    await digit('2')
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(1)
    await act(async () => { arrive() })
  })

  it('KEY-4, KEY-7: the digits stand down in rewind, during a rollback vote and under a dialog or a viewer', async () => {
    setState({ feedback: ask('Pay 2 life?') })
    render(<GameScreen />)

    await act(async () => {
      captureRewind('game-1', playerGameView)
      captureRewind('game-1', { ...playerGameView, turn: playerGameView.turn + 1 })
      viewRewind(getRewind().snapshots[0].key)
    })
    await digit('1')
    await act(async () => { viewRewind(null) })

    await act(async () => { setState({ rollbackVote: { gameId: 'game-1', requester: 'Ana', turns: 1, requestedAtTurn: 3, outcome: 'voting', voters: [], hidden: false } } as never) })
    await digit('1')
    await act(async () => { setState({ rollbackVote: null }) })

    await act(async () => { setState({ gameModal: 'report' }) })
    await digit('1')
    await act(async () => { setState({ gameModal: null }) })

    const viewer = document.body.appendChild(document.createElement('div'))
    viewer.setAttribute('data-space-shortcut-off', 'true')
    await digit('1')
    viewer.remove()

    expect(cmds.sendPlayerBoolean).not.toHaveBeenCalled()
    await digit('1')
    expect(cmds.sendPlayerBoolean).toHaveBeenCalledTimes(1)
  })

  it('KEY-7, DLG-14: a question set aside to look at the board is not answered by a digit', async () => {
    setState({ feedback: modes })
    const { getByTestId } = render(<GameScreen />)
    await act(async () => { getByTestId('arena-prompt-peek').click() })
    await digit('1')
    expect(cmds.sendPlayerUUID).not.toHaveBeenCalled()
    await act(async () => { getByTestId('arena-prompt-peek').click() })
    await digit('1')
    expect(cmds.sendPlayerUUID).toHaveBeenCalledTimes(1)
  })
})

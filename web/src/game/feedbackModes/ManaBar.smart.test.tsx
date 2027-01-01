// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ManaBar from './ManaBar'
import { setSetting, setState } from '../../state/store'
import { DEFAULT_MANA_PAYMENT } from '../../state/persistence'
import { makeGameView, makePermanent, makePlayer } from '../../__fixtures__/gameViews'
import { endSmartPayment } from '../smartManaRun'
import type { UseFeedbackForm } from '../useFeedbackForm'
import type { FeedbackPrompt } from '../feedback/types'

const sendPlayerUUID = vi.fn()
const sendPlayerManaType = vi.fn()

vi.mock('../../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../net/commands')>()),
  sendPlayerUUID: (...args: unknown[]) => sendPlayerUUID(...args),
  sendPlayerManaType: (...args: unknown[]) => sendPlayerManaType(...args),
}))

const forest = () => makePermanent({ name: 'Forest', cardTypes: ['LAND'], rules: ['{T}: Add {G}.'] })

function gameWith(battlefield: Record<string, ReturnType<typeof forest>>) {
  return makeGameView({
    players: [makePlayer({ playerId: 'p1', name: 'Me', controlled: true, battlefield })],
    myPlayerId: 'p1',
  })
}

function prompt(message: string): FeedbackPrompt {
  return { method: 'GAME_PLAY_MANA', gameId: 'g1', title: 'Pay', message, mode: 'mana', options: [], min: 0, max: 0, playerId: 'p1' }
}

function form(p: FeedbackPrompt, busy = false): UseFeedbackForm {
  return {
    prompt: p,
    busy,
    amount: 0,
    setAmount: () => {},
    selected: [],
    setSelected: () => {},
    multiAmounts: {},
    setMultiAmounts: () => {},
    textValue: '',
    setTextValue: () => {},
    filteredStringOptions: [],
    send: () => Promise.resolve(),
    sendNow: () => Promise.resolve(true),
    cancel: () => {},
    finishOptionalTarget: () => {},
    selectOption: () => {},
    confirmSelected: () => {},
    confirmAmount: () => {},
    confirmMultiAmount: () => {},
  }
}

describe('ManaBar floating mana', () => {
  const original = window.matchMedia
  const screenIsNarrow = (matches: boolean) => {
    window.matchMedia = vi.fn().mockReturnValue({ matches, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as typeof window.matchMedia
  }

  beforeEach(() => {
    const pool = { white: 0, blue: 0, black: 0, red: 2, green: 0, colorless: 0 }
    setState({ game: makeGameView({ players: [makePlayer({ playerId: 'p1', name: 'Me', controlled: true, manaPool: pool })], myPlayerId: 'p1' }) as never })
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: false })
  })

  afterEach(() => {
    cleanup()
    window.matchMedia = original
    setState({ game: null })
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT })
  })

  it('MNA-12: a phone pays from the pool of its status row, with no second one over the cards', () => {
    screenIsNarrow(false)
    const { queryByTestId, unmount } = render(<ManaBar form={form(prompt('Pay {R}'))} />)
    expect(queryByTestId('mana-inline')).not.toBeNull()
    unmount()
    screenIsNarrow(true)
    expect(render(<ManaBar form={form(prompt('Pay {R}'))} />).queryByTestId('mana-inline')).toBeNull()
  })
})

describe('ManaBar smart mana payment', () => {
  beforeEach(() => {
    sendPlayerUUID.mockReset().mockResolvedValue({ ok: true })
    sendPlayerManaType.mockReset().mockResolvedValue({ ok: true })
    endSmartPayment()
    setState({ game: gameWith({ f1: forest(), f2: forest() }) as never })
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: true })
  })

  afterEach(() => {
    cleanup()
    setState({ game: null })
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT })
  })

  it('MNA-7: taps one source for a solvable prompt when the toggle is on', async () => {
    render(<ManaBar form={form(prompt('Pay {G}{1}'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
    expect(['f1', 'f2']).toContain(sendPlayerUUID.mock.calls[0][0])
    expect(sendPlayerUUID.mock.calls[0][1]).toBe('g1')
  })

  it('MNA-7: does nothing while the toggle is off (default)', async () => {
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: false })
    render(<ManaBar form={form(prompt('Pay {G}{1}'))} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(sendPlayerUUID).not.toHaveBeenCalled()
  })

  it('MNA-7: does nothing while the prompt form is busy', async () => {
    render(<ManaBar form={form(prompt('Pay {G}{1}'), true)} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(sendPlayerUUID).not.toHaveBeenCalled()
  })

  it('MNA-7: does nothing when the cost cannot be paid from known sources', async () => {
    render(<ManaBar form={form(prompt('Pay {R}'))} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(sendPlayerUUID).not.toHaveBeenCalled()
  })

  it('MNA-7: continues on the follow-up prompt when the cost dropped by exactly one', async () => {
    const view = render(<ManaBar form={form(prompt('Pay {G}{1}'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
    view.rerender(<ManaBar form={form(prompt('Pay {1}'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(2))
  })

  it('MNA-7: stops for the rest of the payment when its own tap did nothing', async () => {
    const view = render(<ManaBar form={form(prompt('Pay {G}{1}'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
    view.rerender(<ManaBar form={form(prompt('Pay {G}{1}'))} />)
    view.rerender(<ManaBar form={form(prompt('Pay {1}'))} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(sendPlayerUUID).toHaveBeenCalledTimes(1)
  })

  describe('with a Sol Ring', () => {
    const ring = () => makePermanent({ name: 'Sol Ring', cardTypes: ['ARTIFACT'], rules: ['{T}: Add {C}{C}.'] })
    const ringTapped = () => gameWith({ ring: { ...ring(), tapped: true }, f1: forest(), f2: forest() }) as never

    /** The engine spends both mana at once on {3}, so the next prompt asks for {1}. */
    async function payRingFirst() {
      setState({ game: gameWith({ ring: ring(), f1: forest(), f2: forest() }) as never })
      const view = render(<ManaBar form={form(prompt('Pay {3}'))} />)
      await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
      expect(sendPlayerUUID.mock.calls[0][0]).toBe('ring')
      setState({ game: ringTapped() })
      return view
    }

    it('MNA-7: goes on when one tap paid for two', async () => {
      const view = await payRingFirst()
      view.rerender(<ManaBar form={form(prompt('Pay {1}'))} />)
      await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(2))
      expect(['f1', 'f2']).toContain(sendPlayerUUID.mock.calls[1][0])
    })

    it('MNA-7: goes on when the engine took only one of the two', async () => {
      const view = await payRingFirst()
      view.rerender(<ManaBar form={form(prompt('Pay {2}'))} />)
      await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(2))
    })

    it('MNA-7: stops when the mana it made could not be spent on this', async () => {
      const view = await payRingFirst()
      const pool = { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 2 }
      const battlefield = { ring: { ...ring(), tapped: true }, f1: forest(), f2: forest() }
      setState({ game: makeGameView({ players: [makePlayer({ playerId: 'p1', name: 'Me', controlled: true, battlefield, manaPool: pool })], myPlayerId: 'p1' }) as never })
      view.rerender(<ManaBar form={form(prompt('Pay {3}'))} />)
      view.rerender(<ManaBar form={form(prompt('Pay {1}'))} />)
      await new Promise((r) => setTimeout(r, 20))
      expect(sendPlayerUUID).toHaveBeenCalledTimes(1)
    })
  })

  it('MNA-7: goes on when something made the tap add more than the land says', async () => {
    setState({ game: gameWith({ f1: forest(), f2: forest(), f3: forest() }) as never })
    const view = render(<ManaBar form={form(prompt('Pay {3}'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
    view.rerender(<ManaBar form={form(prompt('Pay {1}'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(2))
  })

  it('MNA-7: goes on after the engine has asked something else in the middle', async () => {
    const first = render(<ManaBar form={form(prompt('Pay {G}{1} Bear'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
    first.unmount()
    render(<ManaBar form={form(prompt('Pay {1} Bear'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(2))
  })

  it('MNA-7: stays stopped after the engine has asked something else in the middle', async () => {
    const pool = { white: 0, blue: 0, black: 0, red: 0, green: 1, colorless: 0 }
    const battlefield = { f1: forest(), f2: forest() }
    setState({ game: makeGameView({ players: [makePlayer({ playerId: 'p1', name: 'Me', controlled: true, battlefield, manaPool: pool })], myPlayerId: 'p1' }) as never })
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: false })
    const special = { ...prompt('Pay {G}{2} Bear'), special: true, specialButton: 'Special' } as FeedbackPrompt
    const first = render(<ManaBar form={form(special)} />)
    fireEvent.click(first.getByTestId('mana-inline').querySelector('button')!)
    setSetting('manaPayment', { ...DEFAULT_MANA_PAYMENT, smart: true })
    first.unmount()
    render(<ManaBar form={form(prompt('Pay {2} Bear'))} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(sendPlayerUUID).not.toHaveBeenCalled()
  })

  it('MNA-7: starts again once the engine has given priority', async () => {
    const pay = async (times: number) => {
      const view = render(<ManaBar form={form(prompt('Pay {R} Bolt'))} />)
      view.rerender(<ManaBar form={form(prompt('Pay {1} Bolt'))} />)
      await new Promise((r) => setTimeout(r, 20))
      expect(sendPlayerUUID).toHaveBeenCalledTimes(times)
      view.unmount()
    }
    await pay(0)
    setState({ priorityRequest: gameWith({ f1: forest() }) as never })
    const view = render(<ManaBar form={form(prompt('Pay {1} Bolt'))} />)
    await waitFor(() => expect(sendPlayerUUID).toHaveBeenCalledTimes(1))
    view.unmount()
    setState({ priorityRequest: null })
  })
})

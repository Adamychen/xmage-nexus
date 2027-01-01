import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as cmds from '../net/commands'
import type { GameView } from '../net/types'
import { getState, setState, useStore } from '../state/store'
import { parseFeedback } from './feedback'
import { chosenPicks } from './targetPicks'
import { useTargetPicks } from './useTargetPicks'

const pending: ((r: { ok: boolean; error?: string }) => void)[] = []
vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  sendPlayerUUID: vi.fn(() => new Promise((resolve) => { pending.push(resolve) })),
}))

const IDS = ['a', 'b', 'c', 'd']
const game = { stack: {} } as unknown as GameView
const ask = (chosen: string[]) => parseFeedback('GAME_TARGET', 'g1', {
  message: `Select tokens (selected ${chosen.length} of 3)`,
  options: { possibleTargets: IDS.filter((id) => !chosen.includes(id)), chosenTargets: chosen },
})
const sent = () => vi.mocked(cmds.sendPlayerUUID).mock.calls.map(([id]) => id)
const mount = (onError = vi.fn()) => renderHook(() => useTargetPicks('g1', useStore((s) => s.feedback), game, onError))

describe('useTargetPicks', () => {
  afterEach(() => {
    cleanup()
    setState({ feedback: null })
    pending.length = 0
    vi.mocked(cmds.sendPlayerUUID).mockClear()
  })

  it('TGT-13: clicks faster than the server go out one per prompt, each with another copy', async () => {
    setState({ feedback: ask([]) })
    const { result } = mount()
    await act(async () => {
      for (let i = 0; i < 5; i++) result.current.control!.pick(IDS)
    })
    expect(sent()).toEqual(['a'])
    await act(async () => pending.shift()?.({ ok: true }))
    expect(getState().feedback).toBeNull()
    expect(sent()).toEqual(['a'])
    expect([...chosenPicks(result.current.control!.picks)]).toEqual(['a', 'b', 'c'])

    await act(async () => setState({ feedback: ask(['a']) }))
    expect(sent()).toEqual(['a', 'b'])
    await act(async () => pending.shift()?.({ ok: true }))
    await act(async () => setState({ feedback: ask(['a', 'b']) }))
    expect(sent()).toEqual(['a', 'b', 'c'])
  })

  it('TGT-13: a rejected pick goes back to the pile with the ones behind it', async () => {
    setState({ feedback: ask([]) })
    const onError = vi.fn()
    const { result } = mount(onError)
    await act(async () => {
      result.current.control!.pick(IDS)
      result.current.control!.pick(IDS)
    })
    await act(async () => pending.shift()?.({ ok: false, error: 'nope' }))
    expect(onError).toHaveBeenCalledWith('nope')
    expect(chosenPicks(result.current.control!.picks).size).toBe(0)
    await act(async () => result.current.control!.pick(IDS))
    expect(sent()).toEqual(['a', 'a'])
  })
})

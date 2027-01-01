import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as cmds from '../net/commands'
import GameScreen from './GameScreen'
import { handleMessage, reset, setSetting } from '../state/store'
import { getState, setState } from '../state/state'
import { makeCard, makeGameView, makePlayer } from '../__fixtures__/gameViews'
import type { CardView, GameView } from '../net/types'

vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  sendPlayerBoolean: vi.fn(async () => ({ ok: true })),
  sendPlayerAction: vi.fn(async () => ({ ok: true })),
  sendPlayerUUID: vi.fn(async () => ({ ok: true })),
  updatePreferences: vi.fn(async () => ({ ok: true })),
}))

const tutor = { basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [{ id: 'c', value: 'Cast Infernal Tutor' }], other: [] }
// As the engine sends it: a mana ability that is not a basic one, cut at 50 characters.
const diamond = { basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [], other: [{ id: 'm', value: 'Discard your hand, Sacrifice {this}: Add three ma...' }] }

const spell = (id: string, controllerId = 'me', extra: Partial<CardView> = {}) =>
  makeCard({ id, name: id, controllerId, mageObjectType: 'SPELL', ...extra })

let messageId = 10

/** The engine gives the player priority with this on the stack. */
async function priority(stack: CardView[], objects: Record<string, unknown> = { led: diamond }) {
  const view = makeGameView({
    step: 'PRECOMBAT_MAIN',
    myPlayerId: 'me',
    players: [
      makePlayer({ playerId: 'me', name: 'Me', controlled: true, hasPriority: true, isActive: true }),
      makePlayer({ playerId: 'foe', name: 'Foe' }),
    ],
    myHand: { tutor: makeCard({ id: 'tutor', name: 'Infernal Tutor' }) },
    stack: Object.fromEntries(stack.map((card) => [card.id, card])),
    canPlayObjects: { objects },
  } as unknown as Partial<GameView>)
  await act(async () => {
    handleMessage({ type: 'event', method: 'GAME_SELECT', messageId: messageId++, objectId: 'g-1', data: { gameView: view, message: 'Play spells and abilities' } })
  })
}

const cardInHand = (container: HTMLElement) => container.querySelector<HTMLElement>('.hand-card')!
const passes = () => vi.mocked(cmds.sendPlayerBoolean).mock.calls.length

async function playTutor(modifier: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean } = {}) {
  await priority([], { tutor })
  const { container } = render(<GameScreen />)
  await act(async () => { fireEvent.click(cardInHand(container), modifier) })
  expect(cmds.sendPlayerUUID).toHaveBeenCalledWith('tutor', 'g-1')
  return container
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' })))
  reset()
  setSetting('smartStops', true)
  setState({
    phase: 'game',
    gameId: 'g-1',
    settings: { ...getState().settings, holdPriority: false, phaseStops: { yourTurn: {}, opponentTurn: {} } },
  } as never)
  vi.clearAllMocks()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  reset()
})

describe('KEY-10: a modifier click keeps priority after the play', () => {
  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }])('KEY-10: %o holds the window after the spell until the player passes', async (modifier) => {
    const container = await playTutor(modifier)
    await priority([spell('tutor-spell')])
    expect(passes()).toBe(0)

    // Cracking one mana source does not give the window away: there may be another one.
    await priority([spell('tutor-spell')])
    expect(passes()).toBe(0)

    await act(async () => { container.ownerDocument.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })) })
    expect(passes()).toBe(1)
    await priority([spell('tutor-spell'), spell('reply', 'foe')])
    expect(passes()).toBe(2)
  })

  it('KEY-10: a skip gives the window away too', async () => {
    const container = await playTutor({ ctrlKey: true })
    await priority([spell('tutor-spell')])
    await act(async () => { container.ownerDocument.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', code: 'F10', bubbles: true, cancelable: true })) })
    expect(passes()).toBe(0)
    await priority([spell('tutor-spell')])
    expect(passes()).toBe(1)
  })

  it('KEY-10: a click with no modifier is passed as always', async () => {
    await playTutor()
    await priority([spell('tutor-spell')])
    expect(passes()).toBe(1)
  })

  it('KEY-10: it asks the server for nothing', async () => {
    await playTutor({ ctrlKey: true })
    expect(cmds.sendPlayerAction).not.toHaveBeenCalled()
  })
})

describe('SET-20: the Hold priority switch does it for every play', () => {
  beforeEach(() => setSetting('holdPriority', true))

  it('SET-20: holds the window after a spell, with nothing left to play', async () => {
    await playTutor()
    await priority([spell('tutor-spell')], {})
    expect(passes()).toBe(0)
  })

  it('SET-20: holds the window after an activated ability', async () => {
    await playTutor()
    await priority([spell('draw', 'me', { mageObjectType: 'ABILITY_STACK_FROM_CARD', abilityType: 'ACTIVATED_NONMANA' } as Partial<CardView>)])
    expect(passes()).toBe(0)
  })

  it.each([
    ['a triggered ability of the player', [spell('landfall', 'me', { mageObjectType: 'ABILITY_STACK_FROM_CARD', abilityType: 'TRIGGERED_NONMANA' } as Partial<CardView>)]],
    ['a spell of an opponent', [spell('bolt', 'foe')]],
    ['nothing: the play was cancelled or was a mana ability', []],
  ])('SET-20: passes when what is new on the stack is %s', async (_, stack) => {
    await playTutor()
    await priority(stack)
    expect(passes()).toBe(1)
  })

  it('SET-20: passes a window the player played nothing for', async () => {
    render(<GameScreen />)
    await priority([spell('mine')])
    expect(passes()).toBe(1)
  })
})

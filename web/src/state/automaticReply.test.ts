import { beforeEach, describe, expect, it } from 'vitest'
import { makeCard, makeGameView, makePlayer } from '../__fixtures__/gameViews'
import { initialState } from './state'
import type { AppState } from './state'
import { automaticReply, priorityWindowStop } from './automaticReply'
import { endOwnPlay, noteOwnPlay, resetOwnPlays } from './ownPlay'

const cast = { basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [{ id: 'c', value: 'Cast Shock' }], other: [] }
const me = makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true })
const upkeep = makeGameView({ step: 'UPKEEP', players: [me], canPlayObjects: { objects: {} } })

let settings: AppState['settings']

beforeEach(() => {
  resetOwnPlays()
  settings = {
    ...initialState.settings,
    smartStops: true,
    autoStartingPlayer: true,
    phaseStops: { yourTurn: {}, opponentTurn: {} },
    autoAnswers: [{ id: 'a1', pattern: 'draw a card?', answer: true, key: 'k-draw' }],
    choiceMemory: [{ id: 'c1', pattern: 'choose a tactic', value: 'a' }],
  }
})

const choice = (choices: Record<string, string>) => ({
  choice: { message: 'Choose a tactic', keyChoices: choices, specialEnabled: true, specialText: 'Always' },
})

describe('automaticReply', () => {
  it('GME-5: picks the starting player when the player asked for it', () => {
    const data = { message: 'Select a starting player', targets: ['p1', 'p2'] }
    expect(automaticReply('GAME_TARGET', 'B', data, upkeep, settings)).toEqual({ kind: 'uuid', value: 'p1' })
    expect(automaticReply('GAME_TARGET', 'B', data, upkeep, { ...settings, autoStartingPlayer: false })).toBeNull()
  })

  it('GME-5: gives the remembered yes or no', () => {
    const data = { message: 'Draw a card?', options: { autoAnswerMessage: 'k-draw' } }
    expect(automaticReply('GAME_ASK', 'B', data, upkeep, settings)).toEqual({ kind: 'boolean', value: true })
  })

  it('GME-5: gives the remembered choice only while it is on offer', () => {
    const offered = automaticReply('GAME_CHOOSE_CHOICE', 'B', choice({ a: 'Alpha strike', b: 'Beta' }), upkeep, settings)
    expect(offered).toEqual({ kind: 'string', value: 'a' })
    expect(automaticReply('GAME_CHOOSE_CHOICE', 'B', choice({ b: 'Beta' }), upkeep, settings)).toBeNull()
  })

  it('GME-5: passes an empty priority window', () => {
    expect(automaticReply('GAME_SELECT', 'B', { message: 'Priority' }, upkeep, settings)).toEqual({ kind: 'boolean', value: false })
  })

  it.each([
    ['smart stops are off', () => ({ ...settings, smartStops: false }), upkeep, {}],
    ['a spell can be cast', () => settings, { ...upkeep, canPlayObjects: { objects: { shock: cast } } }, {}],
    ['the step is a stop', () => ({ ...settings, phaseStops: { yourTurn: {}, opponentTurn: { upkeep: true } } }), upkeep, {}],
    ['attackers can be declared', () => settings, upkeep, { options: { possibleAttackers: ['x'] } }],
  ])('GME-5: leaves the priority window to the player when %s', (_, s, view, data) => {
    expect(automaticReply('GAME_SELECT', 'B', { message: 'Priority', ...data }, view as typeof upkeep, s())).toBeNull()
  })

  describe('SET-17: the own upkeep with a spell in hand', () => {
    const mine = { ...upkeep, players: [{ ...me, isActive: true }], canPlayObjects: { objects: { shock: cast } } } as typeof upkeep
    const reply = (view: typeof upkeep, s = settings) => automaticReply('GAME_SELECT', 'B', { message: 'Priority' }, view, s)

    it('SET-17: is passed', () => {
      expect(reply(mine)).toEqual({ kind: 'boolean', value: false })
    })

    it('SET-17: is left to the player with smart stops off or the stop marked', () => {
      expect(reply(mine, { ...settings, smartStops: false })).toBeNull()
      expect(reply(mine, { ...settings, phaseStops: { yourTurn: { upkeep: true }, opponentTurn: {} } })).toBeNull()
    })

    it('SET-17: is left to the player while they control another player', () => {
      const controlling = { ...mine, priorityPlayerName: 'Bob', opponentHands: { Bob: {} } } as typeof upkeep
      expect(priorityWindowStop('B', controlling, settings)).toBe('controlled-priority')
      expect(reply(controlling)).toBeNull()
    })
  })

  describe('SET-20: the window after a play, with another table on screen', () => {
    const played = { ...upkeep, stack: { s1: makeCard({ id: 's1', name: 'Opt', controllerId: 'p1' }) } } as typeof upkeep
    const reply = (view: typeof upkeep, gameId = 'B', s = settings) => automaticReply('GAME_SELECT', gameId, { message: 'Priority' }, view, s)

    it('SET-20: is left to the player after a play that holds priority, and only in that game', () => {
      noteOwnPlay('B', upkeep, true)
      expect(reply(played)).toBeNull()
      expect(reply(played, 'C')).toEqual({ kind: 'boolean', value: false })
      endOwnPlay('B')
      expect(reply(played)).toEqual({ kind: 'boolean', value: false })
    })

    it('SET-20: follows the switch as it is when the window opens', () => {
      noteOwnPlay('B', upkeep, false)
      expect(reply(played)).toEqual({ kind: 'boolean', value: false })
      expect(reply(played, 'B', { ...settings, holdPriority: true })).toBeNull()
    })

    it('SET-20: a play cancelled with the modifier held does not hold the next one', () => {
      noteOwnPlay('B', upkeep, true)
      noteOwnPlay('B', upkeep, false)
      expect(reply(played)).toEqual({ kind: 'boolean', value: false })
    })

    it('SET-20: a mana source used in the held window keeps it held', () => {
      noteOwnPlay('B', upkeep, true)
      noteOwnPlay('B', played, false)
      expect(reply(played)).toBeNull()
    })
  })

  it.each(['Mulligan down to 6 cards?', 'Draw a card or not?'])('GME-5: leaves "%s" to the player', (message) => {
    expect(automaticReply('GAME_ASK', 'B', { message }, upkeep, settings)).toBeNull()
  })
})

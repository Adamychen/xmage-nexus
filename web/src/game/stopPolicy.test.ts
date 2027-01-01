import { describe, expect, it } from 'vitest'
import { decideStop } from './stopPolicy'
import { PHASES, DEFAULT_PHASE_STOPS, clonePhaseStops, serverPhaseStops } from './phaseStops'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'
import landDropFrame from '../../fixtures/recorded/land-drop.json'
import dayNightFrame from '../../fixtures/recorded/day-night.json'
import type { GameView } from '../net/types'
import type { PhaseStops } from '../net/commands'

const mana = { basicManaAbilities: [{ id: 'm', value: '{T}: Add {R}.' }], basicPlayAbilities: [], basicCastAbilities: [], other: [] }
const cast = { basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [{ id: 'c', value: 'Cast Shock' }], other: [] }
const land = { basicManaAbilities: [], basicPlayAbilities: [{ id: 'p', value: 'Play Forest' }], basicCastAbilities: [], other: [] }

const STEPS = ['UPKEEP', 'DRAW', 'PRECOMBAT_MAIN', 'BEGIN_COMBAT', 'END_COMBAT', 'POSTCOMBAT_MAIN', 'END_TURN']
const KEYS = ['upkeep', 'draw', 'main1', 'beginCombat', 'endCombat', 'main2', 'endStep']

const noStops = (): PhaseStops => {
  const row = () => Object.fromEntries(PHASES.map((p) => [p.key, false]))
  return { yourTurn: row(), opponentTurn: row() }
}

const view = (step: string, mine: boolean, objects: Record<string, unknown> = {}): GameView =>
  makeGameView({
    step,
    players: [makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true, isActive: mine })],
    canPlayObjects: { objects },
  } as never)

describe('decideStop', () => {
  for (const [i, step] of STEPS.entries()) {
    for (const mine of [true, false]) {
      const who = mine ? 'yourTurn' : 'opponentTurn'

      // SET-17: the own upkeep and draw step have their own cases below.
      const onTheWay = mine && (step === 'UPKEEP' || step === 'DRAW')

      if (!onTheWay) it(`${step} (${who}): a playable land drop stops with every stop off`, () => {
        expect(decideStop(view(step, mine, { forest: land }), noStops())).toEqual({ action: 'stop', reason: 'playable' })
      })

      if (!onTheWay) it(`${step} (${who}): a castable spell stops with every stop off`, () => {
        expect(decideStop(view(step, mine, { shock: cast, bf: mana }), noStops())).toEqual({ action: 'stop', reason: 'playable' })
      })

      it(`${step} (${who}): only mana sources and no stop passes`, () => {
        expect(decideStop(view(step, mine, { bf: mana }), noStops())).toEqual({ action: 'pass', reason: 'nothing-to-do' })
      })

      it(`${step} (${who}): a marked stop holds an empty window`, () => {
        const stops = noStops()
        stops[who][KEYS[i]] = true
        expect(decideStop(view(step, mine), stops)).toEqual({ action: 'stop', reason: 'user-stop' })
      })

      it(`${step} (${who}): a stop on the other side of the table does not hold it`, () => {
        const stops = noStops()
        stops[mine ? 'opponentTurn' : 'yourTurn'][KEYS[i]] = true
        expect(decideStop(view(step, mine), stops).action).toBe('pass')
      })
    }
  }

  it('steps without a configurable stop never hold an empty window', () => {
    for (const step of ['DECLARE_ATTACKERS', 'DECLARE_BLOCKERS', 'COMBAT_DAMAGE', 'CLEANUP']) {
      expect(decideStop(view(step, true), clonePhaseStops(DEFAULT_PHASE_STOPS)).action).toBe('pass')
    }
  })

  it('real frame: land in hand on the first main phase stops even with every stop off', () => {
    const game = (landDropFrame as unknown as { gameView: GameView }).gameView
    expect(decideStop(game, noStops())).toEqual({ action: 'stop', reason: 'playable' })
  })

  it('real frame: an opponent-turn window with only untapped lands passes with every stop off', () => {
    const game = (dayNightFrame as unknown as { gameView: GameView }).gameView
    expect(decideStop(game, noStops()).action).toBe('pass')
  })
})

/** As `PlayableObjectStats` writes an ability: cut at 49 characters, without the name of the card. */
const wire = (rule: string) => (rule.length > 50 ? `${rule.slice(0, 49)}...` : rule)
const ability = (...rules: string[]) => ({
  basicManaAbilities: [], basicPlayAbilities: [], basicCastAbilities: [],
  other: rules.map((r, i) => ({ id: `a${i}`, value: wire(r) })),
})

const FORECAST = 'Forecast &mdash; {1}{W}{U}, Reveal {this} from your hand: Tap up to two target creatures without flying. <i>(Activate only during your upkeep and only once each turn)</i>'
const CLOCKWORK = '{X}, {T}: Put up to X +1/+0 counters on {this}. This ability can\'t cause the total number of +1/+0 counters on {this} to be greater than seven. Activate only during your upkeep.'
const GHOUL = '{B}: Return {this} from your graveyard to the battlefield. Activate only during your upkeep and only if three or more creature cards are above {this}.'
const ANY_UPKEEP = '{4}: Remove a doom counter from {this}. Any player may activate this ability but only during any upkeep step.'
const DRAW_ONLY = '{2}: Draw a card. Any player may activate this ability but only during their draw step.'
const ANY_TIME = '{2}, {T}: Draw a card, then discard a card. You gain 1 life for each card in your hand.'

interface Where {
  hand?: string[]
  battlefield?: string[]
  graveyard?: string[]
  opponentBattlefield?: string[]
  stack?: boolean
}

/** My own turn, with one object `x` whose rules are where the case says. */
const ownTurn = (step: string, objects: Record<string, unknown>, where: Where = {}): GameView => {
  const zone = (rules?: string[]) => (rules ? { x: { id: 'x', name: 'Test Card', rules } } : {})
  return makeGameView({
    step,
    players: [
      makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true, isActive: true, battlefield: zone(where.battlefield), graveyard: zone(where.graveyard) } as never),
      makePlayer({ playerId: 'p2', name: 'Bob', battlefield: zone(where.opponentBattlefield) } as never),
    ],
    myHand: zone(where.hand),
    stack: where.stack ? { s: { id: 's', name: 'Trigger' } } : {},
    canPlayObjects: { objects },
  } as never)
}

describe('SET-17 · the own upkeep and draw step', () => {
  for (const [step, key] of [['UPKEEP', 'upkeep'], ['DRAW', 'draw']]) {
    it(`SET-17: ${step} passes with a castable spell and an ability that can wait`, () => {
      const objects = { shock: cast, x: ability(ANY_TIME) }
      expect(decideStop(ownTurn(step, objects, { battlefield: [ANY_TIME] }), noStops())).toEqual({ action: 'pass', reason: 'nothing-to-do' })
    })

    it(`SET-17: ${step} stops with a castable spell when the player marked it`, () => {
      const stops = noStops()
      stops.yourTurn[key] = true
      expect(decideStop(ownTurn(step, { shock: cast }), stops)).toEqual({ action: 'stop', reason: 'user-stop' })
    })

    it(`SET-17: ${step} passes when the mark is on the opponent's row`, () => {
      const stops = noStops()
      stops.opponentTurn[key] = true
      expect(decideStop(ownTurn(step, { shock: cast }), stops).action).toBe('pass')
    })

    it(`SET-17: ${step} stops to answer what is on the stack`, () => {
      expect(decideStop(ownTurn(step, { shock: cast }, { stack: true }), noStops())).toEqual({ action: 'stop', reason: 'playable' })
    })

    it(`SET-17: ${step} passes with something on the stack and only mana to answer it`, () => {
      expect(decideStop(ownTurn(step, { bf: mana }, { stack: true }), noStops()).action).toBe('pass')
    })

    it(`SET-17: ${step} of an opponent's turn still stops for a castable spell`, () => {
      expect(decideStop(view(step, false, { shock: cast }), noStops())).toEqual({ action: 'stop', reason: 'playable' })
    })
  }

  it('SET-17: main 1 is offered with the spell the upkeep and the draw step let by', () => {
    expect(decideStop(ownTurn('PRECOMBAT_MAIN', { shock: cast }), noStops())).toEqual({ action: 'stop', reason: 'playable' })
  })

  it.each([
    ['forecast in hand', FORECAST, 'hand'],
    ['an upkeep-only ability of a permanent', CLOCKWORK, 'battlefield'],
    ['an upkeep-only ability from the graveyard', GHOUL, 'graveyard'],
    ['an opponent\'s permanent any player may use in an upkeep', ANY_UPKEEP, 'opponentBattlefield'],
  ])('SET-17: the upkeep stops for %s, and the draw step does not', (_, rule, zone) => {
    expect(wire(rule)).not.toMatch(/upkeep/)
    const named = rule.replaceAll('{this}', 'Test Card')
    for (const shown of [rule, named]) {
      const at = (step: string) => decideStop(ownTurn(step, { x: ability(rule) }, { [zone]: ['Flying', shown] }), noStops())
      expect(at('UPKEEP')).toEqual({ action: 'stop', reason: 'playable' })
      expect(at('DRAW').action).toBe('pass')
    }
  })

  it('SET-17: the draw step stops for what can only be used in it, and the upkeep does not', () => {
    const at = (step: string) => decideStop(ownTurn(step, { x: ability(DRAW_ONLY) }, { battlefield: [DRAW_ONLY] }), noStops())
    expect(at('DRAW')).toEqual({ action: 'stop', reason: 'playable' })
    expect(at('UPKEEP').action).toBe('pass')
  })

  it('SET-17: another ability of a card with an upkeep-only one does not hold the upkeep', () => {
    expect(decideStop(ownTurn('UPKEEP', { x: ability(ANY_TIME) }, { battlefield: [ANY_TIME, CLOCKWORK] }), noStops()).action).toBe('pass')
  })

  it('SET-17: casting a card does not hold the upkeep because of a forecast that cannot be used', () => {
    expect(decideStop(ownTurn('UPKEEP', { x: cast }, { hand: [FORECAST] }), noStops()).action).toBe('pass')
  })

  it('SET-17: an ability that matches no rule of a card with an upkeep-only one holds the upkeep', () => {
    expect(decideStop(ownTurn('UPKEEP', { x: ability('{9}: Something else') }, { battlefield: [CLOCKWORK] }), noStops()).action).toBe('stop')
  })

  it('SET-17: a short ability says it by itself, without the card', () => {
    expect(decideStop(ownTurn('UPKEEP', { x: ability('{W}: Untap. Activate only during your upkeep.') }), noStops()).action).toBe('stop')
  })
})

describe('serverPhaseStops', () => {
  it('keeps every server stop on while smart stops decide, so the engine never skips a main phase on its own', () => {
    expect(serverPhaseStops(true, noStops())).toEqual(DEFAULT_PHASE_STOPS)
  })

  it('hands the user stops to the engine when smart stops are off', () => {
    const custom = noStops()
    custom.yourTurn.main1 = true
    expect(serverPhaseStops(false, custom)).toEqual(custom)
  })

  it('returns an independent copy', () => {
    const out = serverPhaseStops(true, noStops())
    out.yourTurn.main1 = false
    expect(DEFAULT_PHASE_STOPS.yourTurn.main1).toBe(true)
  })
})

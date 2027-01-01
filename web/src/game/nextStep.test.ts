import { describe, expect, it } from 'vitest'
import type { GameView } from '../net/types'
import { makeGameView } from '../__fixtures__/gameViews'
import { nextStep, trackPhase, type PhaseTrack } from './nextStep'

const ATTACK = [{ attackers: { c1: { id: 'c1', name: 'Grizzly Bears' } }, blockers: {} }] as unknown as GameView['combat']
const at = (step: string, extra: Partial<GameView> = {}) =>
  makeGameView({ step, turn: 4, activePlayerId: 'p1', ...extra })

describe('PRM-25: the step a pass leads to', () => {
  it.each([
    ['UPKEEP', 'go_draw'],
    ['DRAW', 'go_main1'],
    ['PRECOMBAT_MAIN', 'go_combat'],
    ['BEGIN_COMBAT', 'go_attackers'],
    ['COMBAT_DAMAGE', 'go_end_combat'],
    ['END_COMBAT', 'go_main2'],
    ['POSTCOMBAT_MAIN', 'go_end_turn'],
    ['END_TURN', 'go_end_turn'],
    ['CLEANUP', 'go_end_turn'],
  ])('PRM-25: %s leads to %s', (step, key) => {
    expect(nextStep(at(step), false).labelKey).toBe(key)
  })

  it.each([
    ['DECLARE_ATTACKERS', 'go_blockers'],
    ['DECLARE_BLOCKERS', 'go_damage'],
    ['FIRST_COMBAT_DAMAGE', 'go_regular_damage'],
  ])('PRM-25: %s leads to %s with an attacker, and to the end of combat without one', (step, key) => {
    expect(nextStep(at(step, { combat: ATTACK }), false).labelKey).toBe(key)
    expect(nextStep(at(step, { combat: [] }), false).labelKey).toBe('go_end_combat')
    const emptied = [{ attackers: {}, blockers: {} }] as unknown as GameView['combat']
    expect(nextStep(at(step, { combat: emptied }), false).labelKey).toBe('go_end_combat')
  })

  it('PRM-25: what the view cannot tell is "Next phase"', () => {
    expect(nextStep(at('UPKEEP', { turn: 1 }), false).labelKey).toBe('go_next')
    expect(nextStep(at('SOMETHING_NEW'), false).labelKey).toBe('go_next')
    for (const step of ['DRAW', 'PRECOMBAT_MAIN', 'END_COMBAT', 'POSTCOMBAT_MAIN']) {
      expect(nextStep(at(step), true).labelKey, step).toBe('go_next')
    }
    // inside an added combat the steps still follow each other
    expect(nextStep(at('BEGIN_COMBAT'), true).labelKey).toBe('go_attackers')
  })
})

describe('PRM-25: a phase a card added', () => {
  const walk = (steps: string[], extra: Partial<GameView> = {}) =>
    steps.reduce<PhaseTrack | null>((track, step) => trackPhase(track, at(step, extra), 'g-1'), null)

  it('PRM-25: a normal turn has none', () => {
    const turn = ['UPKEEP', 'DRAW', 'PRECOMBAT_MAIN', 'BEGIN_COMBAT', 'DECLARE_ATTACKERS', 'DECLARE_BLOCKERS', 'FIRST_COMBAT_DAMAGE', 'COMBAT_DAMAGE', 'END_COMBAT', 'POSTCOMBAT_MAIN', 'END_TURN', 'CLEANUP']
    for (let i = 1; i <= turn.length; i++) expect(walk(turn.slice(0, i))?.additional, turn[i - 1]).toBe(false)
  })

  it('PRM-25: a turn that goes backwards is in one until it moves to a later phase', () => {
    expect(walk(['END_COMBAT', 'BEGIN_COMBAT'])?.additional).toBe(true)
    expect(walk(['POSTCOMBAT_MAIN', 'BEGIN_COMBAT', 'DECLARE_ATTACKERS', 'END_COMBAT'])?.additional).toBe(true)
    expect(walk(['POSTCOMBAT_MAIN', 'BEGIN_COMBAT', 'END_COMBAT', 'POSTCOMBAT_MAIN'])?.additional).toBe(false)
  })

  it('PRM-25: another turn, another player or another game starts clean', () => {
    const last = walk(['POSTCOMBAT_MAIN', 'BEGIN_COMBAT'])
    expect(trackPhase(last, at('UPKEEP', { turn: 5 }), 'g-1')?.additional).toBe(false)
    expect(trackPhase(last, at('UPKEEP', { activePlayerId: 'p2' }), 'g-1')?.additional).toBe(false)
    expect(trackPhase(last, at('UPKEEP'), 'g-2')?.additional).toBe(false)
    expect(trackPhase(last, null, 'g-1')).toBeNull()
  })

  it('PRM-25: the same step keeps the same object, so following the turn costs no render', () => {
    const track = walk(['DRAW'])
    expect(trackPhase(track, at('DRAW'), 'g-1')).toBe(track)
  })
})

import { describe, expect, it } from 'vitest'
import type { GameView } from '../net/types'
import { parseFeedback, type FeedbackPrompt } from './feedback'
import { advanceTargetPicks, chosenPicks, nextAnswer, pickOneOf, returnOneOf, type TargetPicks } from './targetPicks'

const IDS = ['a', 'b', 'c', 'd', 'e']
const view = (stack: Record<string, unknown> = {}) => ({ stack }) as unknown as GameView

const ask = (chosen: string[], message = `Select untapped tokens (selected ${chosen.length} of 3, min 3)`): FeedbackPrompt =>
  parseFeedback('GAME_TARGET', 'g1', {
    message,
    flag: true,
    options: { possibleTargets: IDS.filter((id) => !chosen.includes(id)), chosenTargets: chosen },
  })!

const start = (feedback = ask([]), game = view()) => advanceTargetPicks(null, feedback, game)!
const sendNext = (picks: TargetPicks): TargetPicks => ({ ...picks, sent: picks.queue[0], queue: picks.queue.slice(1) })
const chosenOf = (picks: TargetPicks) => [...chosenPicks(picks)].sort()

describe('targetPicks', () => {
  it('TGT-13: every click takes another copy, and none past the most the question takes', () => {
    let picks = start()
    for (let i = 0; i < 6; i++) picks = pickOneOf(picks, IDS)
    expect(picks.queue).toEqual(['a', 'b', 'c'])
  })

  it('TGT-13: what was clicked ahead goes out one answer per prompt', () => {
    const game = view()
    let picks = start(ask([]), game)
    const first = picks.prompt
    picks = pickOneOf(pickOneOf(picks, IDS), IDS)
    expect(nextAnswer(picks, first)).toBe('a')
    picks = sendNext(picks)
    expect(nextAnswer(picks, first)).toBeNull()

    picks = advanceTargetPicks(picks, null, game)!
    expect(nextAnswer(picks, null)).toBeNull()
    expect(chosenOf(picks)).toEqual(['a', 'b'])

    const second = ask(['a'])
    picks = advanceTargetPicks(picks, second, view())!
    expect(nextAnswer(picks, second)).toBe('b')
    expect(chosenOf(picks)).toEqual(['a', 'b'])
  })

  it('TGT-13: a chosen copy is given back to the server, and one not sent yet is only forgotten', () => {
    let picks = start(ask(['a']))
    picks = returnOneOf(picks, IDS)
    expect(picks.queue).toEqual(['a'])
    expect(chosenOf(picks)).toEqual([])

    picks = pickOneOf(start(ask(['a'])), IDS)
    expect(chosenOf(picks)).toEqual(['a', 'b'])
    picks = returnOneOf(picks, IDS)
    expect(picks.queue).toEqual([])
    expect(chosenOf(picks)).toEqual(['a'])
  })

  it('TGT-13: a server that did not do what was asked ends the clicks that counted on it', () => {
    let picks = sendNext(pickOneOf(pickOneOf(start(), IDS), IDS))
    picks = advanceTargetPicks(picks, ask([]), view())!
    expect(picks.queue).toEqual([])
    expect(chosenOf(picks)).toEqual([])
  })

  it('TGT-13: the picks outlive the gap between two prompts and end with the next view or another question', () => {
    const game = view()
    const picks = sendNext(pickOneOf(start(ask([]), game), IDS))
    expect(advanceTargetPicks(picks, null, game)).toBe(picks)
    expect(advanceTargetPicks(picks, null, view())).toBeNull()
    expect(advanceTargetPicks(picks, parseFeedback('GAME_ASK', 'g1', { message: 'Pay?' }), game)).toBeNull()
    const other = advanceTargetPicks(picks, ask([], 'Select a creature'), game)!
    expect(chosenOf(other)).toEqual([])
    expect(other.max).toBe(1)
  })

  it('TGT-13: an amount to share out is not picked from piles', () => {
    expect(advanceTargetPicks(null, ask([], 'Select creatures (selected 0 of 3) to divide 3 damage'), view())).toBeNull()
    expect(advanceTargetPicks(null, ask([], 'Select creatures (selected 0 of 2) to distribute 2 counters'), view())).toBeNull()
  })

  it('TGT-13: a copy something on the stack points at is known from the first prompt', () => {
    const picks = start(ask([]), view({ bolt: { id: 'bolt', name: 'Shock', targets: ['c'] } }))
    expect([...picks.aimedAt]).toEqual(['c'])
  })
})

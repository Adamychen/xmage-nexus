import { describe, expect, it } from 'vitest'
import { parseFeedback } from './feedback'

const VIAL_2 = '2b7c1f1e-8a52-4c1b-9d0e-3f6a5b4c2d11'
const logName = (id: string, name: string) => `<font color='#B0C4DE' object_id='${id}'>${name}</font> [${id.slice(0, 3)}]`

describe('prompt source object', () => {
  it('PRM-18: a yes/no ask names the exact permanent it comes from', () => {
    const prompt = parseFeedback('GAME_ASK', 'game-1', {
      message: 'Put a charge counter on Aether Vial?',
      options: { secondMessage: logName(VIAL_2, 'Aether Vial'), autoAnswerMessage: 'Put a charge counter on {this}?' },
    })
    expect(prompt?.sourceId).toBe(VIAL_2)
    expect(prompt?.sourceName).toContain('Aether Vial')
  })

  it('PRM-18: a target prompt names its source too', () => {
    const prompt = parseFeedback('GAME_TARGET', 'game-1', {
      message: 'Select target creature',
      targets: ['card-1'],
      cardsView1: { 'card-1': { id: 'card-1', name: 'Grizzly Bears' } },
      options: { secondMessage: logName(VIAL_2, 'Flametongue Kavu'), possibleTargets: ['card-1'] },
    })
    expect(prompt?.sourceId).toBe(VIAL_2)
  })

  it('PRM-18: an amount prompt takes it from the "(source: …)" suffix', () => {
    const prompt = parseFeedback('GAME_GET_AMOUNT', 'game-1', {
      message: `How many? (source: ${logName(VIAL_2, 'Aether Vial')})`,
      min: 0,
      max: 3,
    })
    expect(prompt?.sourceId).toBe(VIAL_2)
  })

  it('PRM-18: a prompt that names no object has no source', () => {
    const prompt = parseFeedback('GAME_ASK', 'game-1', { message: 'Keep your hand or mulligan?' })
    expect(prompt?.sourceId).toBeUndefined()
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { getState } from './state'
import { setState, sniffDungeonEntry, sniffSpeedLevel } from './store'

describe('what the server only says in the chat', () => {
  beforeEach(() => {
    setState({ dungeonProgress: {}, speedLevels: {} })
  })

  it('tracks the rooms of any player from "has entered"', () => {
    sniffDungeonEntry('Rival has entered Sandfall Cell (dungeon: Tomb of Annihilation)', 'g')
    sniffDungeonEntry('Rival draws a card.', 'g')
    expect(getState().dungeonProgress['g‖rival‖tomb']).toEqual(['Sandfall Cell'])
  })

  it('tracks the speed level', () => {
    sniffSpeedLevel("<font color='#FF0000'>Rival</font>'s speed is now 1.", 'g')
    expect(getState().speedLevels['g‖rival']).toBe(1)
    sniffSpeedLevel("Rival's speed has increased to 3.", 'g')
    sniffSpeedLevel('Rival draws a card.', 'g')
    expect(getState().speedLevels['g‖rival']).toBe(3)
  })
})

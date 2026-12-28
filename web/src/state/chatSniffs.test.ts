import { beforeEach, describe, expect, it } from 'vitest'
import { getState } from './state'
import { setState, sniffDungeonEntry, sniffRoomDoor, sniffSpeedLevel } from './store'

describe('what the server only says in the chat', () => {
  beforeEach(() => {
    setState({ dungeonProgress: {}, speedLevels: {}, roomDoors: {} })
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

  it('tracks the doors of a Room', () => {
    sniffRoomDoor('Bob unlocked the left door of Dollhouse of Horrors.', 'g')
    expect(getState().roomDoors['g‖dollhouse of horrors']).toEqual({ left: true, right: false })
    sniffRoomDoor('Bob unlocked the right door of Dollhouse of Horrors (source: Torch the Tower).', 'g')
    expect(getState().roomDoors['g‖dollhouse of horrors']).toEqual({ left: true, right: true })
  })
})

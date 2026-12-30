import { describe, expect, it } from 'vitest'
import { cardShapesGameView } from '../__fixtures__/cardShapes'
import type { CardView, PermanentView } from '../net/types'
import { roomDoorsOf } from './rooms'

const room = Object.values(cardShapesGameView().players![0].battlefield!).find((p) => p.name === 'Walk-In Closet')!
const [reminder, leftRule, unlockRight] = room.rules!
const unlockLeft = unlockRight.replace(/right half/g, 'left half').replace('{3}{G}{G}', '{2}{G}')
const as = (over: Partial<PermanentView>): PermanentView => ({ ...room, ...over })

describe('roomDoorsOf', () => {
  it('BRD-83: a door with an ability to unlock it is locked, and the other one is open', () => {
    expect(roomDoorsOf(room)).toEqual({ left: true, right: false })
    expect(roomDoorsOf(as({ name: 'Forgotten Cellar', rules: [reminder, unlockLeft] }))).toEqual({ left: false, right: true })
  })

  it('BRD-83: both doors open join the two names, and a Room that was not cast has both locked', () => {
    expect(roomDoorsOf(as({ name: 'Walk-In Closet // Forgotten Cellar', rules: [reminder, leftRule] }))).toEqual({ left: true, right: true })
    expect(roomDoorsOf(as({ name: '', rules: [reminder, unlockLeft, unlockRight] }))).toEqual({ left: false, right: false })
  })

  it('BRD-83: a rival\'s Room says the same, with no original to read', () => {
    expect(roomDoorsOf(as({ original: undefined, controlled: false }))).toEqual({ left: true, right: false })
  })

  it('BRD-83: nothing is said of a Room off the battlefield, one without abilities or another card', () => {
    expect(roomDoorsOf(room.original as unknown as CardView)).toBeNull()
    expect(roomDoorsOf(as({ rules: [] }))).toBeNull()
    expect(roomDoorsOf(as({ subTypes: ['SHRINE'] as never }))).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'
import { aimedHandCard, type HandAimFan, type HandAimSlot } from './handAim'
import { computeHandArc, computeHandBarSizing, handRestStripWidth, HAND_BAR_PEEK_RATIO, HAND_CARD_ASPECT, HAND_TRAILING_GAP_RATIO, HAND_TRAILING_W_RATIO, handTrailingRatio } from './handSizing'

const FLOOR = 760

/** The fan as the bar lays it out: whole slots in a row, each over the one before it. */
function fanOf(count: number, { availW = 900, commander = false } = {}): HandAimFan {
  const { cardW, gap } = computeHandBarSizing(availW, count, handTrailingRatio(commander ? 1 : 0))
  const pitch = handRestStripWidth(cardW, gap)
  const sink = cardW * HAND_CARD_ASPECT * HAND_BAR_PEEK_RATIO
  const slots: HandAimSlot[] = computeHandArc(count, cardW).map((arc, i) => ({
    id: `h-${i}`, left: 200 + i * pitch, top: FLOOR - sink, width: cardW, bottom: FLOOR, ...arc, upright: false,
  }))
  if (commander) {
    const left = slots[count - 1].left + cardW * (1 + HAND_TRAILING_GAP_RATIO)
    const width = cardW * HAND_TRAILING_W_RATIO
    slots.push({ id: 'cmd', left, top: FLOOR - (width * 88) / 63 / 2, width, bottom: FLOOR, rot: 0, rise: 0, upright: true })
  }
  return { slots, cardW, sink }
}

/** Every card met while the pointer crosses the whole hand at one height, in order, without repeats. */
function sweep(fan: HandAimFan, y: number): (string | null)[] {
  const met: (string | null)[] = []
  const end = fan.slots[fan.slots.length - 1]
  for (let x = fan.slots[0].left - fan.cardW; x < end.left + end.width + fan.cardW; x += 1) {
    const id = aimedHandCard(fan, x, y)
    if (met[met.length - 1] !== id) met.push(id)
  }
  return met.slice(1, -1)
}

describe('HND-3: the card a pointer over the hand aims at', () => {
  for (const count of [1, 4, 7, 15]) {
    for (const commander of [false, true]) {
      it(`HND-3: a sweep along ${count} cards${commander ? ' and the commander' : ''} meets each one once, in order, with no hole`, () => {
        const fan = fanOf(count, { commander })
        const all = fan.slots.map((slot) => slot.id)
        for (const y of [FLOOR - fan.sink, FLOOR - 20, FLOOR + 8]) expect(sweep(fan, y), `at y ${y}`).toEqual(all)
      })
    }
  }

  it('HND-3: one card of distance is always enough to reach the next one, both ways', () => {
    for (const count of [4, 7, 15]) {
      const fan = fanOf(count)
      const pitch = fan.slots[1].left - fan.slots[0].left
      const y = FLOOR - 20
      for (let i = 0; i < count - 1; i++) {
        const x = fan.slots[i].left + pitch / 2
        expect(aimedHandCard(fan, x, y)).toBe(`h-${i}`)
        expect(aimedHandCard(fan, x + pitch, y)).toBe(`h-${i + 1}`)
      }
    }
  })

  it('HND-3: a tilted card is aimed at along its own slanted edge', () => {
    const fan = fanOf(7)
    const last = fan.slots[6]
    const edgeAt = (y: number) => {
      let x = last.left + fan.cardW / 2
      while (aimedHandCard(fan, x, y) === 'h-6') x += 1
      return x
    }
    expect(edgeAt(FLOOR - fan.cardW), 'the card leans outwards').toBeGreaterThan(edgeAt(FLOOR) + 5)
  })

  it('HND-3: above the lifted fan there is no card to aim at', () => {
    const fan = fanOf(7)
    expect(aimedHandCard(fan, fan.slots[3].left + 20, FLOOR - fan.cardW * 2)).toBeNull()
  })

  it('HND-3: the gap before the commander belongs to the nearer of the two', () => {
    const fan = fanOf(7, { commander: true })
    const end = fan.slots[6].left + fan.cardW
    const start = fan.slots[7].left
    expect(start - end).toBeGreaterThan(20)
    expect(aimedHandCard(fan, start - 2, FLOOR)).toBe('cmd')
    expect(aimedHandCard(fan, (start + end) / 2 - 2, FLOOR)).toBe('h-6')
  })

  it('HND-3: an empty hand aims at nothing but its commander', () => {
    const cmd: HandAimSlot = { id: 'cmd', left: 100, top: 660, width: 180, bottom: FLOOR, rot: 0, rise: 3, upright: true }
    const fan = { slots: [cmd], cardW: 156, sink: 109 }
    expect(aimedHandCard(fan, 150, 658)).toBe('cmd')
    expect(aimedHandCard(fan, 90, 700)).toBeNull()
    expect(aimedHandCard({ ...fan, slots: [] }, 150, 700)).toBeNull()
  })
})

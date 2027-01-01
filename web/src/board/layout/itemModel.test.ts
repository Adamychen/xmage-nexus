import { describe, expect, it } from 'vitest'
import { itemModel, pickedPileRoom, type ItemKind, type ItemOpts } from './itemModel'

const CLASSIC: ItemOpts = { compact: false, tilted: false }
const CLASSIC_TILTED: ItemOpts = { compact: false, tilted: true }
const COMPACT: ItemOpts = { compact: true, tilted: false }
const COMPACT_TILTED: ItemOpts = { compact: true, tilted: true }

const card = (over: Partial<Extract<ItemKind, { kind: 'card' }>> = {}): ItemKind => ({
  kind: 'card',
  tapped: false,
  attachments: 0,
  ...over,
})

function expectLinear(item: ItemKind, opts: ItemOpts, a: number, b: number): void {
  const model = itemModel(item, opts)
  expect(model.a).toBeCloseTo(a, 9)
  expect(model.b).toBeCloseTo(b, 9)
  for (const c of [44, 100, 160]) {
    expect(model.a * c + model.b).toBeCloseTo(a * c + b, 6)
  }
}

describe('itemModel: single cards (CardSlot.css)', () => {
  it('BRD-28: a classic untapped card is c wide (width: var(--card-w))', () => {
    expectLinear(card(), CLASSIC, 1, 0)
  })

  it('BRD-28: a classic tapped card is c + 0.4c wide (margin 0.2c each side, .card-slot.tapped)', () => {
    expectLinear(card({ tapped: true }), CLASSIC, 1.4, 0)
  })

  it('BRD-28: a classic tapped card tilted 45deg keeps the 90deg footprint, c + 0.4c (transform does not change layout)', () => {
    expectLinear(card({ tapped: true }), CLASSIC_TILTED, 1.4, 0)
  })

  it('BRD-28: a compact untapped tile is c wide (--card-h-ratio only changes its height)', () => {
    expectLinear(card(), COMPACT, 1, 0)
  })

  it('BRD-28: a compact tapped tile is 0.5625c wide (margin -0.21875c each side, .card-slot.is-compact.tapped)', () => {
    expectLinear(card({ tapped: true }), COMPACT, 0.5625, 0)
  })

  it('BRD-28: a compact tapped tile tilted is 0.75c wide (margin -0.125c each side under .tap-tilted)', () => {
    expectLinear(card({ tapped: true }), COMPACT_TILTED, 0.75, 0)
  })

  it('BRD-81: a card that lies down is as wide as a card is tall, and tapped it stands up', () => {
    expectLinear(card({ sideways: true }), CLASSIC, 680 / 488, 0)
    expectLinear(card({ sideways: true, tapped: true }), CLASSIC, 1, 0)
    expectLinear(card({ sideways: true, tapped: true }), CLASSIC_TILTED, 680 / 488, 0)
    expectLinear(card({ sideways: true, attachments: 1 }), CLASSIC, 680 / 488, 28)
  })

  it('BRD-28: a card with one attachment is c + 28px wide (.card-attachment-group, --attach-step)', () => {
    expectLinear(card({ attachments: 1 }), CLASSIC, 1, 28)
    expectLinear(card({ attachments: 1 }), COMPACT_TILTED, 1, 28)
  })

  it('BRD-88: a tapped card with attachments takes the width of a tapped card, never less than the upright one behind it', () => {
    expectLinear(card({ attachments: 1, tapped: true }), CLASSIC, 1.4, 28)
    expectLinear(card({ attachments: 2, tapped: true }), CLASSIC_TILTED, 1.4, 56)
    expectLinear(card({ attachments: 1, tapped: true }), COMPACT, 1, 28)
    expectLinear(card({ attachments: 1, tapped: true }), COMPACT_TILTED, 1, 28)
    expectLinear(card({ sideways: true, tapped: true, attachments: 1 }), CLASSIC, 1, 28)
    expectLinear(card({ sideways: true, tapped: true, attachments: 1 }), CLASSIC_TILTED, 680 / 488, 28)
  })

  it('BRD-28: a card with two attachments is c + 56px wide', () => {
    expectLinear(card({ attachments: 2 }), CLASSIC, 1, 56)
  })

  it('BRD-28: a mutated card with two parts and one attachment is c + 2 x 14px + 28px wide (.card-mutate-pile)', () => {
    expectLinear(card({ mutateParts: 2, attachments: 1 }), CLASSIC, 1, 56)
  })

  it('BRD-85: a tapped mutated pile turns whole, so it is as wide as a tapped card plus the cards that peek', () => {
    expectLinear(card({ mutateParts: 2, tapped: true }), CLASSIC, 1.4, 28)
    expectLinear(card({ mutateParts: 1, tapped: true, attachments: 1 }), CLASSIC_TILTED, 1.4, 42)
    expectLinear(card({ mutateParts: 1, tapped: true }), COMPACT, 0.5625, 14)
    expectLinear(card({ mutateParts: 1, tapped: true }), COMPACT_TILTED, 0.75, 14)
    expectLinear(card({ mutateParts: 1, tapped: true, attachments: 1 }), COMPACT, 1, 42)
  })
})

describe('itemModel: land piles (.land-group, overlap .stack-group .card-slot + .card-slot)', () => {
  const land = (count: number, tapped = 0) => ({ kind: 'pile' as const, pile: 'land' as const, count, tapped })

  it('BRD-28: a classic land pile of 3 untapped is c + 2 x 0.28c (overlap -0.72c)', () => {
    expectLinear(land(3), CLASSIC, 1 + 2 * 0.28, 0)
  })

  it('BRD-28: a classic land pile of 3 tapped is 1.4c + 2 x 0.48c (tapped margins 0.2c on the right)', () => {
    expectLinear(land(3, 3), CLASSIC, 1.4 + 2 * 0.48, 0)
  })

  it('BRD-28: a compact land pile of 3 untapped is c + 2 x 0.14c (overlap -0.86c)', () => {
    expectLinear(land(3), COMPACT, 1 + 2 * 0.14, 0)
  })

  it('BRD-28: a compact land pile of 3 tapped is 0.5625c + 2 x 0.12125c (overlap -0.66c, margin -0.21875c)', () => {
    expectLinear(land(3, 3), COMPACT, 0.5625 + 2 * 0.12125, 0)
  })

  it('BRD-28: a compact tilted land pile of 3 tapped is 0.75c + 2 x 0.15c (overlap -0.725c, margin -0.125c)', () => {
    expectLinear(land(3, 3), COMPACT_TILTED, 0.75 + 2 * 0.15, 0)
  })
})

describe('itemModel: token and creature-token piles (.token-pile, --pile-edge = --sp-1h = 6px)', () => {
  const tokens = (count: number, tapped = 0) => ({ kind: 'pile' as const, pile: 'token' as const, count, tapped })

  it('BRD-28: a classic token pile of 5 untapped is c + 4 x 6px (overlap -c + 6px)', () => {
    expectLinear(tokens(5), CLASSIC, 1, 4 * 6)
  })

  it('BRD-28: a classic token pile of 3 tapped is 1.4c + 2 x 6px (tapped overlap -1.2c + 6px)', () => {
    expectLinear(tokens(3, 3), CLASSIC, 1.4, 2 * 6)
  })

  it('BRD-28: a compact token pile of 5 untapped is c + 4 x 6px', () => {
    expectLinear(tokens(5), COMPACT, 1, 4 * 6)
  })

  it('BRD-28: a compact token pile of 3 tapped is 0.5625c + 2 x 6px (tapped overlap -0.78125c, margin -0.21875c)', () => {
    expectLinear(tokens(3, 3), COMPACT, 0.5625, 2 * 6)
  })

  it('BRD-28: a compact tilted token pile of 4 tapped is 0.75c + 3 x 6px (tapped overlap -0.875c, margin -0.125c)', () => {
    expectLinear(tokens(4, 4), COMPACT_TILTED, 0.75, 3 * 6)
  })
})

describe('itemModel: a pile copies are picked from', () => {
  const shapes = [CLASSIC, CLASSIC_TILTED, COMPACT, COMPACT_TILTED]
  const widthAt = (model: { a: number; b: number }, c: number) => model.a * c + model.b
  const drawn = (pile: 'land' | 'token', count: number, tapped: boolean, opts: ItemOpts) => {
    const shown = Math.min(count, 5)
    return shown === 0 ? { a: 0, b: 0 } : itemModel({ kind: 'pile', pile, count: shown, tapped: tapped ? shown : 0 }, opts)
  }

  it('TGT-13: the pile and the copies picked from it take the same room from the first pick to the last', () => {
    for (const opts of shapes) for (const pile of ['land', 'token'] as const) for (const tapped of [false, true]) {
      const halves = (picked: number) => {
        const room = pickedPileRoom(pile, { total: 8, picked, most: 8 }, tapped, opts)
        return [
          widthAt(drawn(pile, 8 - picked, tapped, opts), 100) + widthAt(room.after, 100),
          widthAt(room.before, 100) + widthAt(drawn(pile, picked, tapped, opts), 100) + widthAt(room.rest, 100),
        ]
      }
      const [source] = halves(0)
      for (let picked = 0; picked <= 8; picked++) {
        expect(halves(picked)[0]).toBeCloseTo(source, 6)
        expect(halves(picked)[1]).toBeCloseTo(0, 6)
      }
    }
  })

  it('TGT-13: the solver sizes the row with the room the picked copies are going to need', () => {
    const whole = { kind: 'pile' as const, pile: 'token' as const, count: 5, tapped: 0 }
    expectLinear({ ...whole, picks: 4 }, CLASSIC, 2, 4 * 6 + 10 + 3 * 6)
  })
})

describe('itemModel: command zone (.command-zone, CommandZone.css)', () => {
  const zone = (commanders: number, compactPod = false): ItemKind => ({ kind: 'commander', commanders, compactPod })

  it('BRD-28: one commander is c + 14px (padding 6px, 1px border each side)', () => {
    expectLinear(zone(1), CLASSIC, 1, 14)
  })

  it('BRD-28: two commanders outside a compact pod are 2c + 14px (padding 4px, gap 4px)', () => {
    expectLinear(zone(2), CLASSIC, 2, 4 * 2 + 2 + 4)
  })

  it('BRD-28: two commanders in a compact pod are 2 x 0.88c + 14px (.commander-slot --card-w = 0.88 of --cz-card-w, CommandZone.css:28-29)', () => {
    expectLinear(zone(2, true), COMPACT, 2 * 0.88, 14)
  })

  it('CMB-14: the gap a combat column opens is part of the item it opens before', () => {
    expectLinear(card({ gapBefore: 0.34 }), CLASSIC, 1.34, 0)
    // It adds to whatever the card itself takes: a tapped card keeps its own side room.
    expectLinear(card({ tapped: true, gapBefore: 0.34 }), CLASSIC, 1.74, 0)
    // And to a card carrying attachments, whose width is a card plus pixels per attachment.
    expectLinear(card({ attachments: 2, gapBefore: 0.34 }), CLASSIC, 1.34, 56)
  })
})

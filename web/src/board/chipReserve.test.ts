// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { CHIP_RESERVE_OVERLAP, chipReserve, chipSignature, restingTop } from './chipReserve'

describe('chipReserve', () => {
  it('BRD-32: creatures reaching the chip in height make room for it, creatures below it do not', () => {
    expect(chipReserve({ reservedFor: null, signature: 'a', cardsTop: 60, chipBottom: 90 })).toBe('a')
    expect(chipReserve({ reservedFor: null, signature: 'a', cardsTop: 95, chipBottom: 90 })).toBeNull()
    expect(chipReserve({ reservedFor: null, signature: 'a', cardsTop: Infinity, chipBottom: 90 })).toBeNull()
  })

  it('BRD-21: cards that only graze the chip leave the row alone, however the board was drawn', () => {
    const board = { reservedFor: null, signature: 'a', chipBottom: 90 }
    // The chip sits against the top of the first line of cards, so the two edges meet and a font
    // or an avatar landing late moves the reading from one side of the line to the other.
    expect(chipReserve({ ...board, cardsTop: 89.55 })).toBeNull()
    expect(chipReserve({ ...board, cardsTop: 90.45 })).toBeNull()
    expect(chipReserve({ ...board, cardsTop: 90 - CHIP_RESERVE_OVERLAP })).toBeNull()
    // Cards that really run up beside the chip still make room for it.
    expect(chipReserve({ ...board, cardsTop: 90 - CHIP_RESERVE_OVERLAP - 1 })).toBe('a')
  })

  it('BRD-21: while the zone keeps its size the reserve holds, even when the cards it shrank no longer reach the chip', () => {
    expect(chipReserve({ reservedFor: 'a', signature: 'a', cardsTop: 120, chipBottom: 90 })).toBe('a')
    expect(chipReserve({ reservedFor: 'a', signature: 'a', cardsTop: null, chipBottom: 90 })).toBe('a')
  })

  it('BRD-21: a reserve made for one board is dropped before the next is solved, so the reading is of the board without it', () => {
    const dropped = chipReserve({ reservedFor: 'a', signature: 'b', cardsTop: null, chipBottom: 90 })
    expect(dropped).toBeNull()
    expect(chipReserve({ reservedFor: dropped, signature: 'b', cardsTop: 95, chipBottom: 90 })).toBeNull()
    expect(chipReserve({ reservedFor: dropped, signature: 'b', cardsTop: 60, chipBottom: 90 })).toBe('b')
  })

  it('BRD-21: a card is read where it rests, whatever its animation is drawing', () => {
    const zone = document.createElement('div')
    const band = document.createElement('div')
    const card = document.createElement('div')
    zone.append(band)
    band.append(card)
    const place = (el: HTMLElement, parent: HTMLElement, top: number) => {
      Object.defineProperty(el, 'offsetParent', { value: parent })
      Object.defineProperty(el, 'offsetTop', { value: top })
    }
    place(band, zone, 12)
    place(card, band, 40)
    // A frame of an animation: the painted box is away from the place the card was given.
    card.getBoundingClientRect = () => new DOMRect(0, 300, 100, 140)
    expect(restingTop(card, zone)).toBe(52)
  })

  const board = { seat: 'p1', zoneW: 1200, zoneH: 420, rowH: 190, chipW: 136, chipH: 64, cards: 6 }

  it('BRD-21: a clock tick inside the chip does not change the signature, so the row never jumps a chip wide', () => {
    // A tick re-renders the timer and its measured width moves by a pixel or two.
    expect(chipSignature({ ...board, chipW: 137 })).toBe(chipSignature(board))
    expect(chipSignature({ ...board, chipW: 134 })).toBe(chipSignature(board))
    expect(chipSignature({ ...board, chipH: 65 })).toBe(chipSignature(board))
    // A scrollbar or a sub-pixel reflow of the zone is not a new board either.
    expect(chipSignature({ ...board, zoneW: 1202 })).toBe(chipSignature(board))
  })

  it('BRD-21: a real change still asks the question again', () => {
    expect(chipSignature({ ...board, cards: 7 })).not.toBe(chipSignature(board))
    expect(chipSignature({ ...board, zoneW: 1000 })).not.toBe(chipSignature(board))
    expect(chipSignature({ ...board, zoneH: 300 })).not.toBe(chipSignature(board))
    expect(chipSignature({ ...board, chipW: 180 })).not.toBe(chipSignature(board))
    // The hand under the board grows and takes height from the row, with the zone as it was.
    expect(chipSignature({ ...board, rowH: 160 })).not.toBe(chipSignature(board))
    // The zone of the main area is reused for the next player, who may have as many cards.
    expect(chipSignature({ ...board, seat: 'p2' })).not.toBe(chipSignature(board))
  })
})

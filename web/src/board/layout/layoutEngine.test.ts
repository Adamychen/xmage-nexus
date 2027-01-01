// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { BoardLayoutEngine, balancedLineWidth, bandColumns, registrationSignature, settledCardW, type SeatRegistration } from './layoutEngine'
import type { ItemKind } from './itemModel'

function sized(el: HTMLElement, width: number, height: number): HTMLElement {
  Object.defineProperty(el, 'clientWidth', { value: width, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: height, configurable: true })
  return el
}

function card(): ItemKind {
  return { kind: 'card', tapped: false, attachments: 0, mutateParts: 0 }
}

function seatFixture(items: { creatures: ItemKind[]; permanents: ItemKind[] }, width = 900, height = 420) {
  const seat = document.createElement('div')
  seat.className = 'board-zone'
  const creaturesRow = sized(document.createElement('div'), width, Math.floor(height / 2))
  const creaturesBand = document.createElement('div')
  creaturesRow.appendChild(creaturesBand)
  const permanentsRow = sized(document.createElement('div'), width, Math.ceil(height / 2))
  const permanentsBand = document.createElement('div')
  permanentsRow.appendChild(permanentsBand)
  seat.append(creaturesRow, permanentsRow)
  const reg: SeatRegistration = {
    seat,
    creaturesRow,
    permanentsRow,
    own: true,
    compactPod: false,
    compact: false,
    tilted: false,
    rows: {
      creatures: items.creatures.length ? [{ id: 'creatures', el: creaturesBand, items: items.creatures }] : [],
      permanents: items.permanents.length ? [{ id: 'permanents', el: permanentsBand, items: items.permanents }] : [],
    },
  }
  return { reg, creaturesBand, permanentsBand, seat }
}

describe('BoardLayoutEngine', () => {
  it('BRD-25: the first solve writes the zone and band sizes, a second solve with the same inputs writes nothing', () => {
    const { reg, creaturesBand, permanentsBand, seat } = seatFixture({
      creatures: Array.from({ length: 7 }, card),
      permanents: [card(), card()],
    })
    const engine = new BoardLayoutEngine({ layout: 'standard', opponentsCappedByOwn: false })
    engine.register('seat', reg)
    expect(engine.flush()).toBe(true)
    expect(seat.style.getPropertyValue('--zone-card-w')).toMatch(/^\d+px$/)
    expect(seat.style.getPropertyValue('--card-w')).toBe(seat.style.getPropertyValue('--zone-card-w'))
    expect(creaturesBand.style.flexBasis).toMatch(/^\d+px$/)
    expect(creaturesBand.style.getPropertyValue('--card-w')).toMatch(/^\d+px$/)
    expect(permanentsBand.style.flexBasis).toMatch(/^\d+px$/)
    expect(engine.flush()).toBe(false)
  })

  it('BRD-26: a band whose items leave the seat is cleared on the next solve', () => {
    const { reg, creaturesBand } = seatFixture({ creatures: [card()], permanents: [card()] })
    const engine = new BoardLayoutEngine({ layout: 'standard', opponentsCappedByOwn: false })
    engine.register('seat', reg)
    engine.flush()
    expect(creaturesBand.style.flexBasis).not.toBe('')
    const emptied = { ...reg, rows: { ...reg.rows, creatures: [{ ...reg.rows.creatures[0], items: [] }] } }
    engine.register('seat', emptied)
    expect(engine.flush()).toBe(true)
    expect(creaturesBand.style.flexBasis).toBe('')
    expect(creaturesBand.style.getPropertyValue('--card-w')).toBe('')
  })

  it('BRD-26: a band taken out of flow (a docked command zone) takes no room in its row and is cleared', () => {
    const { reg, creaturesBand } = seatFixture({ creatures: [card(), card()], permanents: [card()] })
    const docked = document.createElement('div')
    reg.rows.creatures.unshift({ id: 'commander', el: docked, items: [{ kind: 'commander', commanders: 1, compactPod: false }], maxLines: 1 })
    docked.style.position = 'absolute'
    reg.seat.appendChild(docked)
    const engine = new BoardLayoutEngine({ layout: 'arena', opponentsCappedByOwn: true })
    engine.register('seat', reg)
    engine.flush()
    expect(docked.style.flexBasis).toBe('')
    expect(creaturesBand.style.flexBasis).toBe('900px')
  })

  it('BRD-2: a marquee band is as wide as its card and its padding, and the spare its line leaves never counts as a frame', () => {
    const { reg, creaturesBand } = seatFixture({ creatures: [card(), card()], permanents: [card()] })
    const marquee = document.createElement('div')
    marquee.style.paddingLeft = '2px'
    marquee.style.paddingRight = '2px'
    marquee.style.borderStyle = 'solid'
    marquee.style.borderLeftWidth = '20px'
    marquee.style.borderRightWidth = '20px'
    creaturesBand.parentElement!.appendChild(marquee)
    reg.rows.creatures.push({ id: 'marquee', el: marquee, items: [card()], minWidthCards: 1, maxWidthNeed: true })
    const engine = new BoardLayoutEngine({ layout: 'arena', opponentsCappedByOwn: true })
    engine.register('seat', reg)
    engine.flush()
    const cardW = parseFloat(marquee.style.getPropertyValue('--card-w'))
    expect(parseFloat(marquee.style.flexBasis)).toBe(Math.ceil(cardW + 4))
  })

  it('BRD-27: a band that overflows in several lines says how many cards each line holds, so it can scroll them', () => {
    const { reg, permanentsBand } = seatFixture({ creatures: [card()], permanents: Array.from({ length: 60 }, card) }, 400, 420)
    const engine = new BoardLayoutEngine({ layout: 'arena', opponentsCappedByOwn: true })
    engine.register('seat', reg)
    engine.flush()
    expect(permanentsBand.hasAttribute('data-band-overflow')).toBe(true)
    expect(Number(permanentsBand.dataset.bandLines)).toBeGreaterThan(1)
    expect(permanentsBand.style.getPropertyValue('--band-cols')).toBe(permanentsBand.dataset.bandCols)
    engine.register('seat', { ...reg, rows: { ...reg.rows, permanents: [{ ...reg.rows.permanents[0], items: [card()] }] } })
    engine.flush()
    expect(permanentsBand.style.getPropertyValue('--band-cols')).toBe('')
  })

  it('BRD-25: a seat without a size is left out and writes nothing', () => {
    const { reg, seat } = seatFixture({ creatures: [card()], permanents: [] }, 0, 0)
    const engine = new BoardLayoutEngine({ layout: 'standard', opponentsCappedByOwn: false })
    engine.register('seat', reg)
    expect(engine.flush()).toBe(false)
    expect(seat.style.getPropertyValue('--zone-card-w')).toBe('')
  })

  it('BRD-25: the own seat card width is reported to the owner', () => {
    const { reg } = seatFixture({ creatures: [card()], permanents: [card()] })
    const engine = new BoardLayoutEngine({ layout: 'standard', opponentsCappedByOwn: false })
    let reported: number | undefined = -1
    engine.onSolved = (w) => {
      reported = w
    }
    engine.register('seat', reg)
    engine.flush()
    expect(reported).toBeGreaterThan(0)
    expect(reported).toBe(parseFloat(reg.seat.style.getPropertyValue('--zone-card-w')))
  })

  it('BRD-25: the registration signature changes with the items and stays put otherwise', () => {
    const { reg } = seatFixture({ creatures: [card()], permanents: [card()] })
    const same = { ...reg, rows: { ...reg.rows } }
    expect(registrationSignature(same)).toBe(registrationSignature(reg))
    const more = { ...reg, rows: { ...reg.rows, creatures: [{ ...reg.rows.creatures[0], items: [card(), card()] }] } }
    expect(registrationSignature(more)).not.toBe(registrationSignature(reg))
  })
})

describe('BRD-21: the room beside the chip', () => {
  function withChip(reaches: () => boolean) {
    const { reg, creaturesBand, seat } = seatFixture({ creatures: Array.from({ length: 10 }, card), permanents: [card()] })
    const calls: string[] = []
    let made = false
    reg.chip = {
      el: document.createElement('div'),
      owner: 'p1',
      room: (phase) => {
        calls.push(`${phase}:${creaturesBand.style.getPropertyValue('--card-w') === '' ? 'unwritten' : 'written'}`)
        if (phase === 'unsolved' || made || !reaches()) return false
        made = true
        sized(reg.creaturesRow, 600, 210)
        return true
      },
    }
    const engine = new BoardLayoutEngine({ layout: 'standard', opponentsCappedByOwn: false })
    engine.register('seat', reg)
    return { engine, reg, seat, creaturesBand, calls }
  }

  it('BRD-21: a flush leaves the sizes of the row with its room, with no frame of the ones without it', () => {
    const { engine, creaturesBand, calls } = withChip(() => true)
    let events = 0
    const count = () => { events += 1 }
    window.addEventListener('board-relayout', count)
    expect(engine.flush()).toBe(true)
    window.removeEventListener('board-relayout', count)
    expect(calls).toEqual(['unsolved:unwritten', 'solved:written'])
    const narrow = seatFixture({ creatures: Array.from({ length: 10 }, card), permanents: [card()] }, 600)
    const alone = new BoardLayoutEngine({ layout: 'standard', opponentsCappedByOwn: false })
    alone.register('seat', narrow.reg)
    alone.flush()
    expect(creaturesBand.style.getPropertyValue('--card-w')).toBe(narrow.creaturesBand.style.getPropertyValue('--card-w'))
    expect(events, 'the board is announced once, with its last sizes').toBe(1)
    expect(engine.flush(), 'a room that is held writes nothing again').toBe(false)
  })

  it('BRD-21: another player with the same items in the same zone is another board', () => {
    const { reg } = withChip(() => false)
    const signature = registrationSignature(reg)
    expect(registrationSignature({ ...reg, chip: { ...reg.chip!, owner: 'p2' } })).not.toBe(signature)
    expect(registrationSignature({ ...reg, chip: { ...reg.chip! } })).toBe(signature)
  })
})

describe('BRD-35: even lines', () => {
  it('BRD-35: a band in several lines holds the same count on each line', () => {
    expect(bandColumns(10, 2)).toBe(5)
    expect(bandColumns(10, 3)).toBe(4)
    expect(bandColumns(7, 3)).toBe(3)
    expect(bandColumns(8, 1)).toBe(0)
  })

  it('BRD-35: the line width is the widest even line, gaps included', () => {
    expect(balancedLineWidth([100, 100, 100, 100], 2, 10)).toBe(210)
    expect(balancedLineWidth([140, 100, 100, 100, 100], 3, 10)).toBe(360)
  })
})

describe('BRD-21: a seat keeps the size it has when the next solve lands beside it', () => {
  const seatWith = (written?: number) => {
    const seat = document.createElement('div')
    if (written !== undefined) seat.style.setProperty('--zone-card-w', `${written}px`)
    return seat
  }

  const settle = (seat: HTMLElement, solves: number[]) => solves.map((solved) => {
    const width = settledCardW(seat, solved)
    seat.style.setProperty('--zone-card-w', `${width}px`)
    return width
  })

  it('BRD-21: two sizes a pixel apart cannot chase each other: the one just left is not taken again', () => {
    expect(settle(seatWith(111), [112, 111, 112, 111])).toEqual([112, 112, 112, 112])
    expect(settle(seatWith(112), [111, 112, 111, 112])).toEqual([111, 111, 111, 111])
  })

  it('BRD-21: sizes that keep moving by less than a pixel stop', () => {
    const widths = settle(seatWith(111), Array.from({ length: 40 }, (_, i) => 111 + ((i + 1) % 10) / 10))
    expect(new Set(widths.slice(-20)).size).toBe(1)
  })

  it('BRD-25: the last step of a resize is taken even when it is one pixel, so the way there does not show', () => {
    expect(settle(seatWith(95), [121, 122, 122]).at(-1)).toBe(122)
    expect(settle(seatWith(119), [122, 122]).at(-1)).toBe(122)
  })

  it('BRD-21: after a real change the sizes left before it are free again', () => {
    expect(settle(seatWith(111), [112, 111, 95, 112, 111])).toEqual([112, 112, 95, 112, 111])
  })

  it('BRD-21: a real change moves the size, and a seat with nothing written takes what it is given', () => {
    expect(settledCardW(seatWith(111), 113)).toBe(113)
    expect(settledCardW(seatWith(111), 64)).toBe(64)
    expect(settledCardW(seatWith(), 111)).toBe(111)
  })
})

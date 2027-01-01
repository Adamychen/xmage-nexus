import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HandBar from './HandBar'
import type { CardView } from '../net/types'
import { makeCard } from '../__fixtures__/gameViews'
import { HAND_BAR_MAX_CARD_W, HAND_BAR_MAX_SPAN, HAND_BAR_PADDING_X, HAND_BAR_PEEK_RATIO, HAND_BAR_REST_OVERLAP_RATIO, HAND_CARD_ASPECT, HAND_BAR_PADDING_Y, handFanSpill } from './handSizing'
import { setSetting } from '../state/store'

vi.mock('./cardPositionRegistry', () => ({
  getPreviousCardPosition: vi.fn(() => undefined),
  getPreviousCardZone: vi.fn(() => undefined),
  recordCardPosition: vi.fn(),
}))

const pointerEvent = (type: string, x: number) =>
  Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: 0 }), { pointerId: 1 })
const pointer = (type: string, x: number) => window.dispatchEvent(pointerEvent(type, x))
const pointAt = (el: Element, x: number, y: number, type = 'pointermove', pointerType = 'mouse') =>
  act(() => void el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: x, clientY: y }), { pointerId: 1, pointerType })))
const pointerDown = (el: Element, x: number) => act(() => void el.dispatchEvent(pointerEvent('pointerdown', x)))

describe('HandBar', () => {
  afterEach(() => cleanup())

  const hand = (): Record<string, CardView> => ({
    'h-1': makeCard({ id: 'h-1', name: 'Lightning Bolt', parentId: 'h-1' }),
    'h-2': makeCard({ id: 'h-2', name: 'Counterspell', parentId: 'h-2' }),
    'h-3': makeCard({ id: 'h-3', name: 'Serra Angel', parentId: 'h-3' }),
  })

  it('renders nothing when the hand is empty', () => {
    const { container } = render(<HandBar cards={{}} />)
    expect(container.querySelector('.hand-bar')).toBeNull()
  })

  it('renders one slot per card with hand-card classes', () => {
    const { container, getByTestId } = render(<HandBar cards={hand()} />)
    expect(getByTestId('hand-bar')).not.toBeNull()
    const slots = container.querySelectorAll('.hand-bar .hand-card-slot')
    expect(slots.length).toBe(3)
    expect(container.querySelectorAll('.hand-bar .hand-card').length).toBe(3)
    expect(getByTestId('hand-bar').getAttribute('data-hand-count')).toBe('3')
  })

  it('HND-6: shows the printed mana cost as bubbles, both halves for split cards and none for lands', () => {
    const { container } = render(
      <HandBar
        cards={{
          bolt: makeCard({ id: 'bolt', name: 'Lightning Bolt', manaCostLeftStr: ['{R}'] }),
          angel: makeCard({ id: 'angel', name: 'Serra Angel', manaCostLeftStr: ['{3}', '{W}', '{W}'] }),
          split: makeCard({ id: 'split', name: 'Fire // Ice', manaCostLeftStr: ['{1}', '{R}'], manaCostRightStr: ['{1}', '{U}'] }),
          land: makeCard({ id: 'land', name: 'Forest', manaCostLeftStr: [] }),
        }}
      />,
    )
    const costs = Array.from(container.querySelectorAll('.hand-card-slot')).map((slot) =>
      Array.from(slot.querySelectorAll('.hand-card-cost img')).map((img) => img.getAttribute('alt')).join(''),
    )
    expect(costs).toEqual(['{R}', '{3}{W}{W}', '{1}{R}{1}{U}', ''])
    const sizes = new Set(Array.from(container.querySelectorAll<HTMLImageElement>('.hand-card-cost img')).map((img) => img.style.width))
    expect(sizes.size, 'one bubble size for the whole hand').toBe(1)
  })

  it('HND-6: splits a cost entry that packs several symbols into one bubble each', () => {
    const { container } = render(
      <HandBar cards={{ cultivate: makeCard({ id: 'cultivate', name: 'Cultivate', manaCostLeftStr: ['{2}{G}'] }) }} />,
    )
    const alts = Array.from(container.querySelectorAll('.hand-card-cost img')).map((img) => img.getAttribute('alt'))
    expect(alts).toEqual(['{2}', '{G}'])
  })

  // Issue #12: "I don't want the mana cost symbols floating above the cards in
  // my hand". The image already shows them; the pips are an extra layer.
  it('HND-6: drops the printed cost bubbles when showHandCost is off', () => {
    setSetting('showHandCost', false)
    try {
      const { container } = render(
        <HandBar cards={{ bolt: makeCard({ id: 'bolt', name: 'Lightning Bolt', manaCostLeftStr: ['{R}'] }) }} />,
      )
      expect(container.querySelector('.hand-card-cost')).toBeNull()
      expect(container.querySelector('.hand-bar .hand-card')).not.toBeNull()
    } finally {
      setSetting('showHandCost', true)
    }
  })

  it('HND-1: exposes sizing CSS variables, sink and the visible band height', () => {
    const { getByTestId } = render(<HandBar cards={hand()} />)
    const bar = getByTestId('hand-bar') as HTMLElement
    const cardH = HAND_BAR_MAX_CARD_W * HAND_CARD_ASPECT
    expect(bar.style.getPropertyValue('--card-w')).toBe(`${HAND_BAR_MAX_CARD_W}px`)
    expect(bar.style.getPropertyValue('--hand-gap')).toBe('0px')
    expect(bar.style.getPropertyValue('--sink')).toBe(`${cardH * HAND_BAR_PEEK_RATIO}px`)
    expect(bar.style.height).toBe(`${cardH * HAND_BAR_PEEK_RATIO + HAND_BAR_PADDING_Y}px`)
  })

  it.each([12, 15])('HND-2: %i cards spread the rendered row across the container width', (count) => {
    const containerW = 1008
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () => ({ x: 0, y: 0, left: 0, top: 0, right: containerW, bottom: 100, width: containerW, height: 100, toJSON: () => ({}) }) as DOMRect,
    )
    try {
      const cards = Object.fromEntries(Array.from({ length: count }, (_, i) => [`c-${i}`, makeCard({ id: `c-${i}`, name: `Card ${i}`, parentId: `c-${i}` })]))
      const { getByTestId } = render(<HandBar cards={cards} />)
      const bar = getByTestId('hand-bar') as HTMLElement
      const cardW = parseFloat(bar.style.getPropertyValue('--card-w'))
      const gap = parseFloat(bar.style.getPropertyValue('--hand-gap'))
      const pitch = cardW * (1 - HAND_BAR_REST_OVERLAP_RATIO) + gap
      const rowW = cardW + (count - 1) * pitch
      const usable = Math.min(containerW - HAND_BAR_PADDING_X, HAND_BAR_MAX_SPAN)
      expect(rowW).toBeGreaterThanOrEqual(usable - 1)
    } finally {
      spy.mockRestore()
    }
  })

  it.each([true, false])('HND-2: the room beside the main area counts the tilt of the outer card (side panel: %s)', (sidePanel) => {
    const box = (left: number, right: number) =>
      ({ x: left, y: 0, left, top: 0, right, bottom: 100, width: right - left, height: 100, toJSON: () => ({}) }) as DOMRect
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.matches('.spotlight-panel')) return box(0, 300)
      if (this.matches('.spotlight-main')) return box(300, 1000)
      return box(0, 1000)
    })
    try {
      const cards = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c-${i}`, makeCard({ id: `c-${i}`, name: `Card ${i}`, parentId: `c-${i}` })]))
      const { getByTestId } = render(
        <div className="board-wrap">
          <div>
            {sidePanel && <div className="spotlight-panel" />}
            {sidePanel && <div className="spotlight-main" />}
            <HandBar cards={cards} />
          </div>
        </div>,
      )
      const bar = getByTestId('hand-bar') as HTMLElement
      const spill = handFanSpill(10, parseFloat(bar.style.getPropertyValue('--card-w')))
      expect(spill, 'ten cards tilt').toBeGreaterThan(10)
      if (sidePanel) {
        expect(parseFloat(bar.style.left) + HAND_BAR_PADDING_X / 2 - spill, 'the tilted card starts in the main area').toBeGreaterThanOrEqual(300)
        expect(1000 - parseFloat(bar.style.right) - HAND_BAR_PADDING_X / 2 + spill, 'and the last one ends in it').toBeLessThanOrEqual(1000)
      } else {
        expect([bar.style.left, bar.style.right], 'without the panel the bar takes the whole width').toEqual(['0px', '0px'])
      }
    } finally {
      spy.mockRestore()
    }
  })

  it('HND-4: routes clicks through onCardClick', () => {
    const onCardClick = vi.fn()
    const { container } = render(<HandBar cards={hand()} onCardClick={onCardClick} />)
    const slots = container.querySelectorAll('.hand-card-slot')
    fireEvent.click(slots[1].querySelector('.card-slot')!)
    expect(onCardClick).toHaveBeenCalledWith('h-2')
  })

  /** jsdom lays nothing out: 156 px cards, one every 78 px, standing on y 700. */
  const layOut = (container: HTMLElement) => {
    container.querySelectorAll<HTMLElement>('.hand-card-slot').forEach((slot) => {
      const place = () => Array.from(slot.parentElement!.querySelectorAll('.hand-card-slot')).indexOf(slot)
      Object.defineProperties(slot, {
        offsetLeft: { get: () => 100 + place() * 78 }, offsetTop: { value: 591 }, offsetWidth: { value: 156 }, offsetHeight: { value: 109 },
      })
    })
  }
  const cardAt = (container: HTMLElement, i: number) => container.querySelectorAll('.hand-card-slot')[i].querySelector('.card-slot')!
  const grown = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLElement>('.hand-card-slot.is-grown')).map((s) => s.dataset.handId ?? s.dataset.trailingId)

  it('HND-3: the grown card follows the pointer along the hand, though it covers the next one', () => {
    const onHover = vi.fn()
    const { container, getByTestId } = render(<HandBar cards={hand()} onHover={onHover} />)
    layOut(container)
    const first = cardAt(container, 0)
    pointAt(first, 130, 680)
    expect(grown(container)).toEqual(['h-1'])
    expect(getByTestId('hand-bar').classList.contains('is-pointed')).toBe(true)
    expect(onHover).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'h-1' }), expect.anything())

    pointAt(first, 208, 680)
    expect(grown(container), 'the event is still on the grown card, the pointer is on the next').toEqual(['h-2'])
    expect(onHover).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'h-2' }), expect.anything())
    pointAt(cardAt(container, 1), 130, 680)
    expect(grown(container)).toEqual(['h-1'])

    pointAt(first, 208, 420)
    expect(grown(container), 'up on the grown card, above the fan, it stays').toEqual(['h-1'])

    fireEvent.pointerLeave(getByTestId('hand-bar'))
    expect(grown(container)).toEqual([])
    expect(getByTestId('hand-bar').classList.contains('is-pointed')).toBe(false)
    expect(onHover).toHaveBeenLastCalledWith(null, undefined)
  })

  it('HND-3: a click beside the picture of the grown card, or on one it is covering, is a click on it', () => {
    const onCardClick = vi.fn()
    const { container } = render(<HandBar cards={hand()} onCardClick={onCardClick} />)
    layOut(container)
    pointAt(cardAt(container, 0), 208, 680)
    fireEvent.click(cardAt(container, 0), { detail: 1, clientX: 208, clientY: 680 })
    fireEvent.click(container.querySelectorAll('.hand-card-slot')[1], { detail: 1, clientX: 208, clientY: 680 })
    expect(onCardClick.mock.calls).toEqual([['h-2'], ['h-2']])
  })

  it('HND-3: a finger grows nothing, and its tap is for the card it touches', () => {
    const onCardClick = vi.fn()
    const { container } = render(<HandBar cards={hand()} onCardClick={onCardClick} />)
    layOut(container)
    pointAt(cardAt(container, 0), 130, 680)
    pointAt(cardAt(container, 2), 208, 680, 'pointerdown', 'touch')
    expect(grown(container)).toEqual([])
    fireEvent.click(cardAt(container, 2), { detail: 1, clientX: 208, clientY: 680 })
    expect(onCardClick.mock.calls).toEqual([['h-3']])
  })

  it('HND-3: the keyboard answers for the card with the focus, wherever the pointer rests', () => {
    const onCardClick = vi.fn()
    const { container } = render(<HandBar cards={hand()} onCardClick={onCardClick} />)
    layOut(container)
    pointAt(cardAt(container, 0), 208, 680)
    fireEvent.keyDown(cardAt(container, 2), { key: 'Enter' })
    expect(onCardClick.mock.calls).toEqual([['h-3']])
  })

  it('HND-3, HND-5: the card pressed is the grown one and stays so while it is dragged', () => {
    const { container } = render(<HandBar cards={hand()} />)
    layOut(container)
    container.querySelectorAll<HTMLElement>('.hand-card-slot').forEach((slot, i) => {
      const card = slot.querySelector('.hand-card') as HTMLElement
      card.getBoundingClientRect = () => ({ left: 100 + i * 78, width: 156, top: 0, height: 218 }) as DOMRect
    })
    pointAt(cardAt(container, 0), 200, 680)
    pointAt(cardAt(container, 0), 200, 680, 'pointerdown')
    pointAt(cardAt(container, 0), 290, 680)
    expect(grown(container)).toEqual(['h-2'])
    act(() => pointer('pointermove', 400))
    expect(Array.from(container.querySelectorAll<HTMLElement>('.hand-card-slot')).map((s) => s.dataset.handId)).toEqual(['h-1', 'h-3', 'h-2'])
    expect(grown(container)).toEqual(['h-2'])
  })

  it('HND-3: when the grown card leaves the hand, the one now under the still pointer takes its place', () => {
    const onHover = vi.fn()
    const { container, rerender } = render(<HandBar cards={hand()} onHover={onHover} />)
    layOut(container)
    pointAt(cardAt(container, 0), 130, 680)
    const { 'h-1': _played, ...rest } = hand()
    rerender(<HandBar cards={rest} onHover={onHover} />)
    expect(grown(container)).toEqual(['h-2'])
    fireEvent.pointerOver(document.body)
    expect(grown(container), 'a pointer seen elsewhere has left the hand').toEqual([])
    expect(onHover).toHaveBeenLastCalledWith(null, undefined)
  })

  it('TGT-5, HND-4: marks playable and targetable cards', () => {
    const { container } = render(
      <HandBar cards={hand()} playableIds={new Set(['h-1'])} targetIds={new Set(['h-3'])} />,
    )
    const cards = container.querySelectorAll('.hand-bar .card-slot')
    expect(cards[0].classList.contains('playable')).toBe(true)
    expect(cards[2].classList.contains('targetable')).toBe(true)
  })

  it('HND-5: rearranges the hand by dragging, swallows the drop click and keeps the order across updates', () => {
    const onCardClick = vi.fn()
    const { container, rerender } = render(<HandBar cards={hand()} onCardClick={onCardClick} />)
    const mockRects = () => {
      container.querySelectorAll<HTMLElement>('.hand-card-slot').forEach((slot, i) => {
        const card = slot.querySelector('.hand-card') as HTMLElement
        card.getBoundingClientRect = () => ({ left: i * 100, width: 100, top: 0, height: 140 }) as DOMRect
      })
    }
    const ids = () => Array.from(container.querySelectorAll<HTMLElement>('.hand-card-slot')).map((s) => s.dataset.handId)
    layOut(container)
    mockRects()
    pointerDown(container.querySelectorAll('.hand-card-slot')[0], 50)
    act(() => pointer('pointermove', 280))
    expect(ids()).toEqual(['h-2', 'h-3', 'h-1'])
    expect(container.querySelector('.hand-bar')?.classList.contains('is-reordering')).toBe(true)
    act(() => pointer('pointerup', 280))
    fireEvent.click(container.querySelector('[data-hand-id="h-1"] .card-slot')!)
    expect(onCardClick).not.toHaveBeenCalled()

    rerender(
      <HandBar
        cards={{ ...hand(), 'h-4': makeCard({ id: 'h-4', name: 'Shock', parentId: 'h-4' }) }}
        onCardClick={onCardClick}
      />,
    )
    expect(ids()).toEqual(['h-2', 'h-3', 'h-1', 'h-4'])
  })

  it('HND-5: treats a press without movement as a plain click', () => {
    const onCardClick = vi.fn()
    const { container } = render(<HandBar cards={hand()} onCardClick={onCardClick} />)
    layOut(container)
    const slot = container.querySelectorAll('.hand-card-slot')[1]
    pointerDown(slot, 10)
    act(() => {
      pointer('pointermove', 12)
      pointer('pointerup', 12)
    })
    fireEvent.click(slot.querySelector('.card-slot')!)
    expect(onCardClick).toHaveBeenCalledWith('h-2')
  })

  it('marks the strip as target zone only while a card in hand is the target', () => {
    const { getByTestId, rerender } = render(<HandBar cards={hand()} targetIds={new Set(['h-3'])} />)
    expect(getByTestId('hand-bar').classList.contains('target-zone')).toBe(true)

    rerender(<HandBar cards={hand()} targetIds={new Set()} />)
    expect(getByTestId('hand-bar').classList.contains('target-zone')).toBe(false)
  })

  const commander = (tax: number) => ({
    id: 'cmd-1',
    card: makeCard({ id: 'cmd-1', name: "Atraxa, Praetors' Voice", manaCostLeftStr: ['{G}', '{W}', '{U}', '{B}'] }),
    tax,
    companion: false,
  })

  it('BRD-34: the commander is the last card of the fan, apart, with its tax inside the cost', () => {
    const onTrailingClick = vi.fn()
    const { container } = render(<HandBar cards={hand()} trailing={[commander(2)]} onTrailingClick={onTrailingClick} />)
    const slots = Array.from(container.querySelectorAll('.hand-bar .hand-card-slot'))
    expect(slots).toHaveLength(4)
    expect(slots[3].getAttribute('data-testid')).toBe('hand-trailing')
    expect(slots[3].classList.contains('is-first')).toBe(true)
    expect(slots[3].hasAttribute('data-hand-id')).toBe(false)
    expect(Array.from(slots[3].querySelectorAll('.hand-card-cost img')).map((img) => img.getAttribute('alt'))).toEqual(['{2}', '{G}', '{W}', '{U}', '{B}'])
    fireEvent.click(slots[3].querySelector('.hand-trailing-card')!)
    expect(onTrailingClick).toHaveBeenCalledWith('cmd-1')
  })

  it('BRD-34: a first cast keeps the printed cost, and the commander shows even with an empty hand', () => {
    const { container } = render(<HandBar cards={{}} trailing={[commander(0)]} />)
    expect(container.querySelector('[data-testid="hand-trailing"]')).not.toBeNull()
    expect(Array.from(container.querySelectorAll('.hand-card-cost img')).map((img) => img.getAttribute('alt'))).toEqual(['{G}', '{W}', '{U}', '{B}'])
  })
})

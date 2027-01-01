import { createEvent, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import StackPile from './StackPile'
import { BOARD_RELAYOUT_EVENT } from './layout/relayout'
import { PILE_FAN_MAX } from './stackGroups'

function relayoutEvents(spy: { mock: { calls: unknown[][] } }): number {
  return spy.mock.calls.filter(([event]) => (event as Event).type === BOARD_RELAYOUT_EVENT).length
}

function pointerEnter(el: HTMLElement, pointerType: string): void {
  const event = createEvent.pointerOver(el)
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  fireEvent(el, event)
}

describe('StackPile', () => {
  let offsetWidth: PropertyDescriptor | undefined

  beforeEach(() => {
    vi.useFakeTimers()
    offsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { configurable: true, get: () => 100 })
  })

  afterEach(() => {
    vi.useRealTimers()
    if (offsetWidth) Object.defineProperty(HTMLElement.prototype, 'offsetWidth', offsetWidth)
    else delete (HTMLElement.prototype as unknown as { offsetWidth?: number }).offsetWidth
  })

  it('announces a relayout when the pile fans out so arrows re-anchor to the moved cards', () => {
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    const spy = vi.spyOn(window, 'dispatchEvent')
    fireEvent.pointerEnter(container.querySelector('.stack-group')!)
    expect(relayoutEvents(spy)).toBeGreaterThan(0)
  })

  it('TGT-13: a pile a target is picked from closes, does not fan and takes one copy per key press', () => {
    const onPick = vi.fn()
    const pile = (pick?: 'source') => (
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={3} cardIds={['a', 'b', 'c']} fanOnBadge pick={pick} onPick={pick ? onPick : undefined}>
          <div className="card-slot" />
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>
    )
    const { container, rerender } = render(pile())
    const el = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.click(el.querySelector('button')!)
    expect(el.dataset.spread).toBe('')

    rerender(pile('source'))
    expect(el.dataset.spread).toBeUndefined()
    expect(el.querySelector('button')).toBeNull()
    fireEvent.pointerEnter(el)
    vi.advanceTimersByTime(2_000)
    expect(el.dataset.spread).toBeUndefined()

    fireEvent.keyDown(el, { key: 'Enter' })
    fireEvent.keyDown(el, { key: 'Enter', repeat: true })
    expect(onPick).toHaveBeenCalledOnce()
  })

  it('BRD-20: a pile of more copies than a fan can show stays closed', () => {
    const slots = (n: number) => Array.from({ length: n }, (_, i) => <div key={i} className="card-slot" />)
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`)
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group token-pile" name="Soldier" count={PILE_FAN_MAX + 1} cardIds={ids(PILE_FAN_MAX + 1)}>
          {slots(PILE_FAN_MAX + 1)}
        </StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    expect(pile.dataset.spread).toBeUndefined()
  })

  it('BRD-20: a pile a fan can still show opens as before', () => {
    const slots = (n: number) => Array.from({ length: n }, (_, i) => <div key={i} className="card-slot" />)
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${i}`)
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group token-pile" name="Soldier" count={PILE_FAN_MAX} cardIds={ids(PILE_FAN_MAX)}>
          {slots(PILE_FAN_MAX)}
        </StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    expect(pile.dataset.spread).toBe('')
  })

  it('BRD-23: a pile fans into the free room of its row up to the next band, not only inside its own band', () => {
    const rect = (left: number, width: number) => () => ({ left, right: left + width, top: 0, bottom: 100, width, height: 100, x: left, y: 0, toJSON: () => ({}) }) as DOMRect
    const { container } = render(
      <div className="bz-permanents-row">
        <div className="bz-band lands-band">
          <StackPile className="stack-group" name="Plains" count={3} cardIds={['a', 'b', 'c']}>
            <div className="card-slot" />
            <div className="card-slot" />
            <div className="card-slot" />
          </StackPile>
        </div>
        <div className="bz-band others-band" />
      </div>,
    )
    const row = container.querySelector<HTMLElement>('.bz-permanents-row')!
    const lands = container.querySelector<HTMLElement>('.lands-band')!
    const others = container.querySelector<HTMLElement>('.others-band')!
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    const cards = Array.from(pile.querySelectorAll<HTMLElement>('.card-slot'))
    row.getBoundingClientRect = rect(0, 1600)
    lands.getBoundingClientRect = rect(0, 200)
    others.getBoundingClientRect = rect(1200, 300)
    pile.getBoundingClientRect = rect(0, 100)
    cards.forEach((card, i) => { card.getBoundingClientRect = rect(i * 20, 100) })
    fireEvent.pointerEnter(pile)
    const offsets = cards.map((card) => parseFloat(card.style.getPropertyValue('--spread-x')))
    expect(offsets[2]).toBeGreaterThanOrEqual(2 * 106 - 40 - 1)
  })

  it('BRD-23: a pile with no room on its right opens left into the empty part of the band before it', () => {
    const rect = (left: number, width: number) => () => ({ left, right: left + width, top: 0, bottom: 100, width, height: 100, x: left, y: 0, toJSON: () => ({}) }) as DOMRect
    const { container } = render(
      <div className="bz-permanents-row">
        <div className="bz-band lands-band"><div className="card-slot land" /></div>
        <div className="bz-band others-band">
          <StackPile className="stack-group" name="Treasure" count={3} cardIds={['a', 'b', 'c']}>
            <div className="card-slot" />
            <div className="card-slot" />
            <div className="card-slot" />
          </StackPile>
        </div>
      </div>,
    )
    const lands = container.querySelector<HTMLElement>('.lands-band')!
    const land = container.querySelector<HTMLElement>('.land')!
    const others = container.querySelector<HTMLElement>('.others-band')!
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    const cards = Array.from(pile.querySelectorAll<HTMLElement>('.card-slot'))
    lands.getBoundingClientRect = rect(0, 1400)
    land.getBoundingClientRect = rect(0, 100)
    others.getBoundingClientRect = rect(1400, 100)
    pile.getBoundingClientRect = rect(1400, 100)
    cards.forEach((card, i) => { card.getBoundingClientRect = rect(1400 + i * 20, 100) })
    fireEvent.pointerEnter(pile)
    const lefts = cards.map((card, i) => 1400 + i * 20 + parseFloat(card.style.getPropertyValue('--spread-x')))
    expect(lefts[1] - lefts[0]).toBeGreaterThanOrEqual(100)
    expect(lefts[0]).toBeGreaterThanOrEqual(100)
  })

  it('BRD-23: the first band of a row opens left into the empty row before it', () => {
    const rect = (left: number, width: number) => () => ({ left, right: left + width, top: 0, bottom: 100, width, height: 100, x: left, y: 0, toJSON: () => ({}) }) as DOMRect
    const { container } = render(
      <div className="bz-permanents-row">
        <div className="bz-band others-band">
          <StackPile className="stack-group" name="Treasure" count={3} cardIds={['a', 'b', 'c']}>
            <div className="card-slot" />
            <div className="card-slot" />
            <div className="card-slot" />
          </StackPile>
        </div>
      </div>,
    )
    const row = container.querySelector<HTMLElement>('.bz-permanents-row')!
    const others = container.querySelector<HTMLElement>('.others-band')!
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    const cards = Array.from(pile.querySelectorAll<HTMLElement>('.card-slot'))
    row.getBoundingClientRect = rect(0, 1500)
    others.getBoundingClientRect = rect(1400, 100)
    pile.getBoundingClientRect = rect(1400, 100)
    cards.forEach((card, i) => { card.getBoundingClientRect = rect(1400 + i * 20, 100) })
    fireEvent.pointerEnter(pile)
    const lefts = cards.map((card, i) => 1400 + i * 20 + parseFloat(card.style.getPropertyValue('--spread-x')))
    expect(lefts[1] - lefts[0]).toBeGreaterThanOrEqual(100)
  })

  it('announces again once the pushed neighbours finish their 0.25s slide', () => {
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    const spy = vi.spyOn(window, 'dispatchEvent')
    fireEvent.pointerEnter(container.querySelector('.stack-group')!)
    const immediate = relayoutEvents(spy)
    vi.advanceTimersByTime(300)
    expect(relayoutEvents(spy)).toBeGreaterThan(immediate)
  })

  it('announces a relayout when the pile collapses', () => {
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    const spy = vi.spyOn(window, 'dispatchEvent')
    fireEvent.pointerLeave(pile)
    expect(relayoutEvents(spy)).toBeGreaterThan(0)
  })

  it('collapses on mouseleave when the pointerleave never arrives, and announces only once', () => {
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    expect(pile.dataset.spread).toBeDefined()
    const spy = vi.spyOn(window, 'dispatchEvent')
    fireEvent.mouseLeave(pile)
    expect(pile.dataset.spread).toBeUndefined()
    const announced = relayoutEvents(spy)
    fireEvent.pointerLeave(pile)
    expect(relayoutEvents(spy)).toBe(announced)
  })

  it('BRD-20: closes when the pointer moves onto another permanent even if no leave event arrives', () => {
    const { container } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Plains" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
        <div className="card-slot rock" />
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    expect(pile.dataset.spread).toBeDefined()
    fireEvent.pointerMove(pile.querySelector('.card-slot')!)
    expect(pile.dataset.spread).toBeDefined()
    fireEvent.pointerMove(container.querySelector('.rock')!)
    expect(pile.dataset.spread).toBeUndefined()
    expect(container.querySelector<HTMLElement>('.rock')!.dataset.spreadPushed).toBeUndefined()
  })

  it('BRD-20: stops watching the pointer once closed or unmounted', () => {
    const remove = vi.spyOn(document, 'removeEventListener')
    const { container, unmount } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Plains" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    fireEvent.pointerLeave(pile)
    expect(remove.mock.calls.filter(([type]) => type === 'pointermove')).toHaveLength(1)
    fireEvent.pointerEnter(pile)
    unmount()
    expect(remove.mock.calls.filter(([type]) => type === 'pointermove')).toHaveLength(2)
    remove.mockRestore()
  })

  it('does not re-measure the fanned pile on renders that leave its cards unchanged', () => {
    const cards = (
      <>
        <div className="card-slot" />
        <div className="card-slot" />
      </>
    )
    const { container, rerender } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>{cards}</StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    expect(pile.dataset.spread).toBeDefined()
    const measure = vi.spyOn(pile, 'getBoundingClientRect')
    rerender(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>{cards}</StackPile>
      </div>,
    )
    expect(measure).not.toHaveBeenCalled()
  })

  it('re-measures the fanned pile when the same number of different cards is swapped in', () => {
    const { container, rerender } = render(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['a', 'b']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    const pile = container.querySelector<HTMLElement>('.stack-group')!
    fireEvent.pointerEnter(pile)
    const measure = vi.spyOn(pile, 'getBoundingClientRect')
    rerender(
      <div className="permanents-band">
        <StackPile className="stack-group" name="Forest" count={2} cardIds={['c', 'd']}>
          <div className="card-slot" />
          <div className="card-slot" />
        </StackPile>
      </div>,
    )
    expect(measure).toHaveBeenCalled()
  })

  describe('BRD-20: a token pile fans out after the mouse rests on it', () => {
    function renderTokenPile() {
      const { container } = render(
        <div className="permanents-band">
          <StackPile className="stack-group" name="Treasure" count={2} cardIds={['a', 'b']} fanDelayMs={1000}>
            <div className="card-slot" />
            <div className="card-slot" />
          </StackPile>
        </div>,
      )
      return container.querySelector<HTMLElement>('.stack-group')!
    }

    it('BRD-20: stays collapsed until the mouse has rested for the delay', () => {
      const pile = renderTokenPile()
      pointerEnter(pile, 'mouse')
      vi.advanceTimersByTime(900)
      expect(pile.dataset.spread).toBeUndefined()
      vi.advanceTimersByTime(100)
      expect(pile.dataset.spread).toBeDefined()
    })

    it('BRD-20: a mouse that leaves before the delay never fans it out', () => {
      const pile = renderTokenPile()
      pointerEnter(pile, 'mouse')
      vi.advanceTimersByTime(500)
      fireEvent.pointerLeave(pile)
      vi.advanceTimersByTime(1000)
      expect(pile.dataset.spread).toBeUndefined()
    })

    it('BRD-20: reports when it fans out and closes, so the board can hide the preview', () => {
      const onFanChange = vi.fn()
      const { container } = render(
        <div className="permanents-band">
          <StackPile className="stack-group" name="Treasure" count={2} cardIds={['a', 'b']} fanDelayMs={1000} onFanChange={onFanChange}>
            <div className="card-slot" />
            <div className="card-slot" />
          </StackPile>
        </div>,
      )
      const pile = container.querySelector<HTMLElement>('.stack-group')!
      pointerEnter(pile, 'mouse')
      expect(onFanChange).not.toHaveBeenCalled()
      vi.advanceTimersByTime(1000)
      expect(onFanChange).toHaveBeenLastCalledWith(true)
      fireEvent.pointerLeave(pile)
      expect(onFanChange).toHaveBeenLastCalledWith(false)
      fireEvent.mouseLeave(pile)
      expect(onFanChange).toHaveBeenCalledTimes(2)
    })

    it('BRD-20: a touch fans it out at once', () => {
      const pile = renderTokenPile()
      pointerEnter(pile, 'touch')
      expect(pile.dataset.spread).toBeDefined()
    })
  })

  describe('BRD-20: a land pile opens only from its count', () => {
    function renderLandPile(count = 3) {
      const ids = Array.from({ length: count }, (_, i) => `l-${i}`)
      const { container } = render(
        <div className="permanents-band">
          <StackPile className="stack-group land-group" name="Island" count={count} cardIds={ids} landName="Island" fanOnBadge>
            {ids.map((id) => <div key={id} className="card-slot" />)}
          </StackPile>
        </div>,
      )
      return container.querySelector<HTMLElement>('.stack-group')!
    }

    it('BRD-20: passing the pointer over a land pile leaves it closed', () => {
      const pile = renderLandPile()
      pointerEnter(pile, 'mouse')
      vi.advanceTimersByTime(2000)
      expect(pile.dataset.spread).toBeUndefined()
      pointerEnter(pile, 'touch')
      expect(pile.dataset.spread).toBeUndefined()
    })

    it('BRD-20: the count opens the pile and closes it again', () => {
      const pile = renderLandPile()
      const badge = pile.querySelector<HTMLButtonElement>('button.stack-group-badge')!
      expect(badge.getAttribute('aria-expanded')).toBe('false')
      fireEvent.click(badge)
      expect(pile.dataset.spread).toBeDefined()
      expect(badge.getAttribute('aria-expanded')).toBe('true')
      fireEvent.click(badge)
      expect(pile.dataset.spread).toBeUndefined()
      expect(badge.getAttribute('aria-expanded')).toBe('false')
    })

    it('BRD-20: an open land pile closes when the pointer leaves it', () => {
      const pile = renderLandPile()
      fireEvent.click(pile.querySelector('button.stack-group-badge')!)
      expect(pile.dataset.spread).toBeDefined()
      fireEvent.pointerLeave(pile)
      expect(pile.dataset.spread).toBeUndefined()
    })

    it('BRD-20: a land pile too big to fan keeps a plain count', () => {
      const pile = renderLandPile(PILE_FAN_MAX + 1)
      expect(pile.querySelector('button.stack-group-badge')).toBeNull()
      expect(pile.querySelector('.stack-group-badge')?.textContent).toBe(`×${PILE_FAN_MAX + 1}`)
    })
  })
})

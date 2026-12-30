import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlayerView } from '../net/types'
import { makePermanent } from '../__fixtures__/gameViews'
import PlaqueColumn, { plaquesThatFit } from './PlaqueColumn'
import { placePlaqueDetail } from './plaquePlacement'
import { plaquesOf } from './plaques'

let artUrl: string | null = null
vi.mock('../cards/useCardImageUrl', () => ({ useCardImageUrl: () => artUrl }))

const alice = (over: Record<string, unknown> = {}): PlayerView => ({ playerId: 'p1', name: 'Alice', controlled: true, life: 20, ...over }) as unknown as PlayerView

const RING = { id: 'ring-1', name: 'The Ring', rules: ['One', 'Two'] }
const UNDERCITY = { id: 'dung-1', name: 'Undercity', cardTypes: ['Dungeon'], currentRoom: 'Forge' }
const EMBLEM = { id: 'em-1', name: 'Emblem - Elspeth', mageObjectType: 'EMBLEM', rules: ['Creatures you control have flying.'] }
const bearer = makePermanent({ id: 'sam', name: 'Samwise Gamgee', cardIcons: [{ cardIconType: 'RINGBEARER', hint: 'Ring-bearer', text: '' }] })

function column(player: PlayerView, props: Partial<Parameters<typeof PlaqueColumn>[0]> = {}) {
  const plaques = plaquesOf({ player, game: null, gameId: 'g', speedLevels: { 'g‖alice': 3 }, dungeonProgress: {} })
  return render(<PlaqueColumn player={player} plaques={plaques} variant="column" {...props} />)
}

const plaque = (kind: string) => document.querySelector<HTMLElement>(`[data-plaque="${kind}"]`)!
const detail = () => screen.queryByTestId('plaque-detail')

describe('PlaqueColumn', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it('BRD-78: nothing in play draws nothing', () => {
    expect(column(alice()).container.firstChild).toBeNull()
  })

  it('BRD-78: the number is only on what has levels and on repeated emblems', () => {
    column(alice({ monarch: true, designationNames: ['Speed'], commandList: [RING, EMBLEM, { ...EMBLEM, id: 'em-2' }, UNDERCITY] }))
    expect(plaque('ring').textContent).toBe('2')
    expect(plaque('speed').textContent).toBe('3')
    expect(plaque('speed').querySelectorAll('.plaque-chevron.is-lit')).toHaveLength(3)
    expect(plaque('emblem').textContent).toBe('×2')
    expect(plaque('monarch').textContent).toBe('')
    expect(plaque('dungeon').textContent).toBe('')
  })

  it('BRD-78: the icon is drawn inside the frame, under the picture that covers it', () => {
    artUrl = 'https://cards.scryfall.io/grid/front/a/b/ab.webp'
    column(alice({ monarch: true, commandList: [EMBLEM] }))
    artUrl = null
    for (const kind of ['emblem', 'monarch']) {
      const inFrame = [...plaque(kind).querySelector('[clip-path]')!.children].map((el) => el.classList.contains('plaque-glyph') ? 'icon' : el.tagName)
      expect(inFrame).toEqual(['rect', 'icon', 'image'])
      expect(plaque(kind).querySelectorAll('.plaque-glyph')).toHaveLength(1)
    }
  })

  it('BRD-79: pointing at a plaque reads it and leaving closes it', () => {
    column(alice({ commandList: [EMBLEM] }))
    fireEvent.pointerEnter(plaque('emblem'))
    expect(detail()?.textContent).toContain('Creatures you control have flying.')
    expect(detail()?.textContent).toContain('Alice')
    fireEvent.pointerLeave(plaque('emblem'))
    expect(detail()).toBeNull()
  })

  it('BRD-79: the dungeon map opens by pointing at its plaque and by right clicking it', () => {
    column(alice({ commandList: [UNDERCITY] }))
    fireEvent.pointerEnter(plaque('dungeon'))
    expect(detail()?.querySelector('.dungeon-room-node.active-room')).not.toBeNull()
    fireEvent.pointerLeave(plaque('dungeon'))
    const allowed = fireEvent.contextMenu(plaque('dungeon'))
    expect(allowed, "the browser's own menu stays shut").toBe(false)
    fireEvent.pointerLeave(plaque('dungeon'))
    expect(detail()?.querySelector('.dungeon-room-node.active-room')).not.toBeNull()
  })

  it('BRD-79: a click keeps it open until a click outside, a second click or Escape', () => {
    const onBoard = vi.fn()
    const player = alice({ monarch: true })
    render(<div onClick={onBoard}><PlaqueColumn player={player} plaques={plaquesOf({ player, game: null, gameId: 'g', speedLevels: {}, dungeonProgress: {} })} variant="column" /></div>)
    fireEvent.click(plaque('monarch'))
    fireEvent.pointerLeave(plaque('monarch'))
    expect(detail()?.getAttribute('role')).toBe('dialog')
    fireEvent.click(detail()!)
    expect(detail()).not.toBeNull()
    expect(onBoard, 'a click on a plaque of a copy does not swap the seats').not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body)
    expect(detail()).toBeNull()
    fireEvent.click(plaque('monarch'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(detail()).toBeNull()
    fireEvent.click(plaque('monarch'))
    fireEvent.click(plaque('monarch'))
    expect(detail()).toBeNull()
  })

  it('BRD-79: the Ring reads its four levels, the one it is at, and its bearer', () => {
    column(alice({ commandList: [RING], battlefield: { sam: bearer } }))
    fireEvent.click(plaque('ring'))
    expect(detail()?.querySelectorAll('.ring-level-card')).toHaveLength(4)
    expect(detail()?.querySelectorAll('.ring-level-card.unlocked')).toHaveLength(2)
    expect(detail()?.querySelector('.ring-level-card.current .level-num')?.textContent).toBe('2.')
    expect(detail()?.textContent).toContain('Samwise Gamgee')
  })

  it('BRD-78: an emblem the prompt can pick is picked by its plaque, not read', () => {
    const onCardClick = vi.fn()
    column(alice({ commandList: [EMBLEM, { ...EMBLEM, id: 'em-2' }] }), { onCardClick, targetIds: new Set(['em-2']) })
    expect(plaque('emblem').className).toContain('is-target')
    fireEvent.click(plaque('emblem'))
    expect(onCardClick).toHaveBeenCalledWith('em-2')
    expect(detail()).toBeNull()
  })

  it('BRD-78: a column holds the plaques its height has room for', () => {
    expect(plaquesThatFit(243, 39, 4)).toBe(5)
    expect(plaquesThatFit(20, 39, 4)).toBe(1)
    expect(plaquesThatFit(0, 39, 4)).toBe(Number.POSITIVE_INFINITY)
  })

  it('BRD-78: what does not fit is behind a "+N" that lists them all', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(125)
    const each = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(39)
    try {
      column(alice({ monarch: true, initiative: true, designationNames: ["City's Blessing", 'Speed'], commandList: [UNDERCITY] }))
      expect([...document.querySelectorAll('.plaque')].map((el) => el.getAttribute('data-plaque'))).toEqual(['speed', 'blessing', 'more'])
      expect(plaque('more').textContent).toBe('+3')
      fireEvent.click(plaque('more'))
      const rows = [...detail()!.querySelectorAll<HTMLElement>('.plaque-list-row')]
      expect(rows).toHaveLength(5)
      fireEvent.click(rows[4])
      expect(detail()?.getAttribute('data-detail')).toBe('dungeon')
      fireEvent.click(detail()!.querySelector('button')!)
      expect(detail()?.getAttribute('data-detail')).toBe('list')
    } finally {
      height.mockRestore()
      each.mockRestore()
    }
  })

  it('BRD-78: a full column still has the plane, lit and picked with a click while its die can be rolled', () => {
    const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(125)
    const each = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(39)
    const onCardClick = vi.fn()
    const full = alice({ monarch: true, initiative: true, designationNames: ["City's Blessing", 'Speed'], commandList: [RING, EMBLEM, UNDERCITY, { id: 'plane-1', name: 'Plane - Akoum', rules: ['Chaos.'] }] })
    try {
      column(full, { onCardClick, playableIds: new Set(['plane-1']) })
      expect(plaque('more')).not.toBeNull()
      expect(plaque('plane').classList.contains('is-playable')).toBe(true)
      fireEvent.click(plaque('plane'))
      expect(onCardClick).toHaveBeenCalledWith('plane-1')
      cleanup()
      onCardClick.mockClear()
      column(full, { onCardClick })
      expect(plaque('plane').classList.contains('is-playable')).toBe(false)
      fireEvent.click(plaque('plane'))
      expect(onCardClick).not.toHaveBeenCalled()
      expect(detail()?.textContent).toContain('Chaos.')
    } finally {
      height.mockRestore()
      each.mockRestore()
    }
  })

  it('BRD-80: beside a photo there is one plaque, or their count when there are more', () => {
    const { unmount } = column(alice({ monarch: true }), { variant: 'single' })
    expect([...document.querySelectorAll('.plaque')].map((el) => el.getAttribute('data-plaque'))).toEqual(['monarch'])
    unmount()
    column(alice({ monarch: true, initiative: true }), { variant: 'single' })
    expect(document.querySelectorAll('.plaque')).toHaveLength(1)
    expect(plaque('more').textContent).toBe('2')
    fireEvent.click(plaque('more'))
    expect(detail()?.querySelectorAll('.plaque-list-row')).toHaveLength(2)
  })
})

describe('placePlaqueDetail', () => {
  const at = (left: number, top: number) => ({ left, top, right: left + 56, bottom: top + 39 })

  it('BRD-79: it opens beside the plaque and never leaves the screen', () => {
    const screenSize = { width: 1366, height: 768 }
    expect(placePlaqueDetail(at(20, 300), { width: 300, height: 200 }, screenSize)).toEqual({ left: 84, top: 300 })
    expect(placePlaqueDetail(at(20, 700), { width: 300, height: 200 }, screenSize)).toEqual({ left: 84, top: 560 })
  })

  it('BRD-79: on a phone it goes under the plaque, or over it at the bottom', () => {
    const phone = { width: 390, height: 844 }
    expect(placePlaqueDetail(at(180, 100), { width: 300, height: 200 }, phone)).toEqual({ left: 82, top: 147 })
    expect(placePlaqueDetail(at(180, 700), { width: 300, height: 200 }, phone)).toEqual({ left: 82, top: 492 })
  })
})

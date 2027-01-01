import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CardInspector from './CardInspector'
import { awaitImageUrl } from '../cards/cardImages'
import { cardShapesGameView } from '../__fixtures__/cardShapes'
import { setState } from '../state/store'
import type { GameView, PermanentView } from '../net/types'
import clonesFrame from '../../fixtures/recorded/clones.json' with { type: 'json' }

vi.mock('../cards/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/cardImages')>()),
  awaitImageUrl: vi.fn().mockResolvedValue(null),
}))

const game = cardShapesGameView()

function inspect(name: string, mine: boolean): void {
  const seat = game.players!.find((p) => p.controlled === mine)!
  const card = Object.values(seat.battlefield ?? {}).find((p) => p.name === name) as PermanentView
  setState({ game, inspectedCard: card })
  render(<CardInspector />)
}

const text = (selector: string) => document.querySelector(selector)?.textContent
const rules = () => [...document.querySelectorAll('.card-inspector-rule')].map((el) => el.textContent)
const face = () => text('.card-inspector-face[aria-pressed="true"]')

describe('CardInspector', () => {
  afterEach(() => {
    cleanup()
    setState({ game: null, inspectedCard: null })
  })

  it.each([true, false])('CRD-23: a transformed permanent reads as the face in play (mine: %s)', (mine) => {
    inspect('Insectile Aberration', mine)
    expect([text('.card-inspector-name'), rules(), face()]).toEqual(['Insectile Aberration', ['Flying'], 'Trasera'])
    fireEvent.keyDown(window, { key: 'Shift' })
    expect([text('.card-inspector-name'), face()]).toEqual(['Delver of Secrets', 'Frontal'])
  })

  it('CRD-24: a flipped card reads as the half in play, each half goes by its name, and its 3/4 is no bonus', async () => {
    vi.mocked(awaitImageUrl).mockResolvedValue('https://cards.example/chk-2.jpg')
    inspect('Kenzo the Hardhearted', true)
    await vi.waitFor(() => expect(document.querySelector('.card-inspector-img')?.classList.contains('flipped-art')).toBe(true))
    expect([text('.card-inspector-name'), face()]).toEqual(['Kenzo the Hardhearted', 'Kenzo the Hardhearted'])
    expect(document.querySelector('[data-stat="pt"]')).toBeNull()
    fireEvent.keyDown(window, { key: 'Shift' })
    expect([text('.card-inspector-name'), face()]).toEqual(['Bushi Tenderfoot', 'Bushi Tenderfoot'])
    await vi.waitFor(() => expect(document.querySelector('.card-inspector-img')?.classList.contains('flipped-art')).toBe(false))
    vi.mocked(awaitImageUrl).mockResolvedValue(null)
  })

  it('CRD-26: the other card of a copy is the one it was before, whole and named as such', () => {
    const copies = clonesFrame.gameView as unknown as GameView
    const copy = copies.players!.flatMap((p) => Object.values(p.battlefield ?? {})).find((p) => p.copy)!
    setState({ game: copies, inspectedCard: copy })
    render(<CardInspector />)
    expect([text('.card-inspector-name'), face()]).toEqual(['Elvish Mystic', 'Copia'])
    fireEvent.keyDown(window, { key: 'Shift' })
    expect([text('.card-inspector-name'), face()]).toEqual(['Phantasmal Image', 'Carta original'])
    expect(rules().join(' ')).toContain('copy of any creature')
  })

  it('BRD-83: a Room has no other face to turn to', () => {
    inspect('Walk-In Closet', true)
    expect(text('.card-inspector-name')).toBe('Walk-In Closet')
    expect(document.querySelector('.card-inspector-faces')).toBeNull()
  })
})

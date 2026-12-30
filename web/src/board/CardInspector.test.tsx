import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CardInspector from './CardInspector'
import { cardShapesGameView } from '../__fixtures__/cardShapes'
import { setState } from '../state/store'
import type { PermanentView } from '../net/types'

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

  it('BRD-83: a Room has no other face to turn to', () => {
    inspect('Walk-In Closet', true)
    expect(text('.card-inspector-name')).toBe('Walk-In Closet')
    expect(document.querySelector('.card-inspector-faces')).toBeNull()
  })
})

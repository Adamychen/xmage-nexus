import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { cleanup, render } from '@testing-library/react'
import CardSlot from './CardSlot'
import type { PermanentView } from '../net/types'
import type { FeedbackPrompt } from '../game/feedback'
import { setState } from '../state/store'

vi.mock('./cardPositionRegistry', () => ({
  getPreviousCardPosition: vi.fn(() => undefined),
  getPreviousCardZone: vi.fn(() => undefined),
  recordCardPosition: vi.fn(),
}))

const vial = (id: string) => ({ id, name: 'Aether Vial', cardTypes: ['Artifact'] }) as unknown as PermanentView

const ask = (sourceId?: string) =>
  ({
    method: 'GAME_ASK',
    gameId: 'g1',
    title: 'Confirmation',
    message: 'Put a charge counter on Aether Vial?',
    mode: 'boolean',
    options: [],
    min: 0,
    max: 0,
    sourceName: 'Aether Vial',
    sourceId,
  }) as FeedbackPrompt

afterEach(() => {
  setState({ feedback: null })
  cleanup()
})

describe('CardSlot prompt source', () => {
  it('PRM-18: only the copy the prompt comes from is ringed and tagged', () => {
    setState({ feedback: ask('vial-2') })
    const { container } = render(
      <>
        <CardSlot cardId="vial-1" card={vial('vial-1')} />
        <CardSlot cardId="vial-2" card={vial('vial-2')} />
        <CardSlot cardId="vial-3" card={vial('vial-3')} />
      </>,
    )
    const ringed = [...container.querySelectorAll('.card-slot[data-prompt-source]')].map((el) => el.getAttribute('data-card-id'))
    expect(ringed).toEqual(['vial-2'])
    expect(container.querySelectorAll('[data-testid="prompt-source"]')).toHaveLength(1)
  })

  it('PRM-18: the mark goes away with the prompt', () => {
    setState({ feedback: ask('vial-2') })
    const { container } = render(<CardSlot cardId="vial-2" card={vial('vial-2')} />)
    expect(container.querySelector('[data-prompt-source]')).not.toBeNull()
    act(() => setState({ feedback: null }))
    expect(container.querySelector('[data-prompt-source]')).toBeNull()
  })

  it('PRM-18: a prompt without a source object marks nothing', () => {
    setState({ feedback: ask(undefined) })
    const { container } = render(<CardSlot cardId="vial-2" card={vial('vial-2')} />)
    expect(container.querySelector('[data-prompt-source]')).toBeNull()
  })
})

import { cleanup, render } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import GameDock, { DockPrompt, PoolPrompt, PromptSlotProvider } from './GameDock'

function Harness({ withDock = true }: { withDock?: boolean }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <PromptSlotProvider value={slot}>
      {withDock && <GameDock action={<span data-testid="action" />} onPromptSlot={setSlot} />}
      <DockPrompt>
        <div data-testid="bar" />
      </DockPrompt>
    </PromptSlotProvider>
  )
}

function PoolHarness({ withSlot }: { withSlot: boolean }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [poolSlot, setPoolSlot] = useState<HTMLElement | null>(null)
  return (
    <PromptSlotProvider value={slot} poolSlot={poolSlot}>
      <GameDock action={<span data-testid="action" />} onPromptSlot={setSlot} onPoolSlot={withSlot ? setPoolSlot : null} />
      <DockPrompt>
        <div data-testid="bar">
          <PoolPrompt>
            <span data-testid="pool" />
          </PoolPrompt>
        </div>
      </DockPrompt>
    </PromptSlotProvider>
  )
}

describe('GameDock', () => {
  afterEach(() => {
    cleanup()
  })

  it('monta la barra de prompt en la columna del dock', () => {
    const { getByTestId } = render(<Harness />)
    expect(getByTestId('bar').parentElement?.className).toContain('game-dock-prompt')
    expect(getByTestId('bar').closest('[data-testid="game-dock"]')).not.toBeNull()
  })

  it('ordena de arriba abajo: prompt y botón principal', () => {
    const { getByTestId } = render(<Harness />)
    const children = Array.from(getByTestId('game-dock').children)
    const index = (el: Element) => children.findIndex((c) => c === el || c.contains(el))
    expect(index(getByTestId('bar'))).toBeLessThan(index(getByTestId('action')))
  })

  it('pone el control de rebobinado en la ranura izquierda, antes del control de turno', () => {
    const { getByTestId } = render(
      <GameDock action={<span data-testid="action" />} rewind={<span data-testid="rewind" />} onPromptSlot={() => {}} />,
    )
    const slot = getByTestId('game-dock-rewind')
    expect(slot.contains(getByTestId('rewind'))).toBe(true)
    expect(slot.parentElement?.className).toContain('game-dock-row')
    expect(slot.nextElementSibling).toBe(getByTestId('action'))
  })

  it('MNA-12: the own pool is the top of the column, over the prompt and the button', () => {
    const { getByTestId } = render(
      <GameDock action={<span data-testid="action" />} onPromptSlot={() => {}} pool={<span data-testid="pool" />} onPoolSlot={() => {}} />,
    )
    const slot = getByTestId('game-dock-pool')
    expect(slot.contains(getByTestId('pool'))).toBe(true)
    expect(getByTestId('game-dock').firstElementChild).toBe(slot)
  })

  it('MNA-12: a payment draws its pool in that same slot, and in its bar when there is none', () => {
    const { getByTestId, rerender } = render(<PoolHarness withSlot />)
    expect(getByTestId('pool').parentElement).toBe(getByTestId('game-dock-pool'))
    rerender(<PoolHarness withSlot={false} />)
    expect(getByTestId('pool').parentElement).toBe(getByTestId('bar'))
  })

  it('sin dock la barra se pinta en su sitio', () => {
    const { getByTestId, queryByTestId } = render(<Harness withDock={false} />)
    expect(queryByTestId('game-dock')).toBeNull()
    expect(getByTestId('bar')).toBeDefined()
  })
})

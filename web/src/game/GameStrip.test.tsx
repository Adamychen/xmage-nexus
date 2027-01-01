import { cleanup, render } from '@testing-library/react'
import { createPortal } from 'react-dom'
import { useState } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import GameStrip from './GameStrip'
import { BoardDivider, BoardTopStrip, DividerSlotContext } from '../board/BoardShell'

function Harness({ withSlot }: { withSlot: boolean }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <DividerSlotContext.Provider value={withSlot ? setSlot : null}>
      <div className="board-shell">
        <BoardTopStrip />
        <BoardDivider labels />
      </div>
      {slot &&
        createPortal(
          <GameStrip left={<span data-testid="left" />} center={<span data-testid="center" />} right={<span data-testid="right" />} />,
          slot
        )}
    </DividerSlotContext.Provider>
  )
}

describe('GameStrip y hueco superior flotante', () => {
  afterEach(() => {
    cleanup()
  })

  it('BRD-11: la fila superior publica su hueco y aloja la franja con sus tres zonas, mientras el divisor sigue siendo decorativo', () => {
    const { getByTestId, container } = render(<Harness withSlot />)
    const topStrip = container.querySelector('.board-shell-top-strip') as HTMLElement
    const divider = container.querySelector('.board-shell-divider') as HTMLElement
    expect(topStrip.className).toContain('has-strip')
    expect(divider.className).not.toContain('has-strip')
    expect(divider.className).toContain('with-labels')
    const strip = getByTestId('game-strip')
    expect(topStrip.contains(strip)).toBe(true)
    expect(strip.querySelector('.game-strip-left')?.contains(getByTestId('left'))).toBe(true)
    expect(strip.querySelector('.game-strip-center')?.contains(getByTestId('center'))).toBe(true)
    expect(strip.querySelector('.game-strip-right')?.contains(getByTestId('right'))).toBe(true)
  })

  it('sin hueco publicado la fila superior queda vacía y el divisor conserva sus etiquetas decorativas', () => {
    const { container, queryByTestId } = render(<Harness withSlot={false} />)
    const topStrip = container.querySelector('.board-shell-top-strip') as HTMLElement
    const divider = container.querySelector('.board-shell-divider') as HTMLElement
    expect(topStrip.className).not.toContain('has-strip')
    expect(divider.className).toContain('with-labels')
    expect(queryByTestId('game-strip')).toBeNull()
  })
})

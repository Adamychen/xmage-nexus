// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, cleanup } from '@testing-library/react'
import BoardZone from './BoardZone'
import { setState } from '../state/store'
import { makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'

describe('BoardZone phasedIn (G12-4)', () => {
  beforeEach(() => {
    setState({ game: null, gameId: null, playerMenu: null })
  })
  afterEach(() => {
    setState({ game: null, gameId: null, playerMenu: null })
    cleanup()
  })

  function zone(phasedIn?: boolean) {
    const player = makePlayer({
      playerId: 'p1',
      name: 'Alice',
      controlled: true,
      battlefield: {
        'ph-1': makePermanent({ name: 'Phased Out Guy', parentId: 'ph-1', phasedIn }),
        'ok-1': makePermanent({ name: 'Steady Guy', parentId: 'ok-1' }),
      },
    })
    setState({ game: makeGameView({ players: [player] }) as never })
    return render(<BoardZone player={player} />)
  }

  it('BRD-84: a phased-out permanent stays on the board, marked as phased out', () => {
    const { container, getByText } = zone(false)
    const away = container.querySelector('.card-slot[data-card-id="ph-1"]')
    expect(away?.classList.contains('is-phased-out')).toBe(true)
    expect(away?.querySelector('.phased-out-mark')).not.toBeNull()
    expect(getByText('Steady Guy').closest('.card-slot')?.classList.contains('is-phased-out')).toBe(false)
  })

  it('BRD-84: an Aura that phased out with its creature stays on it', () => {
    const player = makePlayer({
      playerId: 'p1',
      name: 'Alice',
      controlled: false,
      battlefield: {
        host: makePermanent({ name: 'Host', parentId: 'host', phasedIn: false, attachments: ['aura'] }),
        aura: makePermanent({ name: 'Aura', parentId: 'aura', cardTypes: ['ENCHANTMENT'], phasedIn: false }),
      },
    })
    setState({ game: makeGameView({ players: [player] }) as never })
    const { container } = render(<BoardZone player={player} />)
    expect(container.querySelectorAll('.card-slot[data-card-id="aura"]')).toHaveLength(1)
    expect(container.querySelector('.card-attachment-group .card-slot[data-card-id="aura"]')?.classList.contains('is-phased-out')).toBe(true)
  })

  it('sin flag (undefined) se muestra como faseado-dentro', () => {
    const { queryByText } = zone(undefined)
    expect(queryByText('Phased Out Guy')).not.toBeNull()
  })

  it('phasedIn true se muestra', () => {
    const { queryByText } = zone(true)
    expect(queryByText('Phased Out Guy')).not.toBeNull()
  })
})

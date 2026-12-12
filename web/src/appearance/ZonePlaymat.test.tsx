// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import ArenaBoard from '../board/ArenaBoard'
import { setSetting, setState } from '../state/store'
import { makeGameView, makePlayer } from '../__fixtures__/gameViews'

function table(rivals: { id: string; declared?: string }[]) {
  const game = makeGameView({
    myPlayerId: 'me',
    players: [
      makePlayer({ playerId: 'me', name: 'Me', controlled: true }),
      ...rivals.map((r) =>
        makePlayer({
          playerId: r.id,
          name: r.id,
          ...(r.declared ? { userData: { userIdStr: r.declared } } : {}),
        }),
      ),
    ],
  })
  setState({ gameId: 'g1', game: game as never })
  return game
}

/** Every mat in the tree, by the seat it belongs to. */
function matsBySeat(root: HTMLElement): Map<string, HTMLElement> {
  const out = new Map<string, HTMLElement>()
  for (const zone of root.querySelectorAll<HTMLElement>('.board-zone')) {
    const id = zone.dataset.playerId
    const mat = zone.querySelector<HTMLElement>(':scope > .zone-playmat')
    if (id && mat) out.set(id, mat)
  }
  return out
}

describe('the mat of each seat', () => {
  beforeEach(() => {
    setSetting('playmatId', 'ember')
  })

  afterEach(() => {
    cleanup()
    setState({ game: null, gameId: null })
  })

  it('BRD-72: every mat on the board belongs to a seat, and none floats over the table', () => {
    const game = table([{ id: 'r1' }, { id: 'r2' }])
    const { container } = render(<ArenaBoard game={game} />)
    const zones = container.querySelectorAll('.board-zone')
    const mats = container.querySelectorAll('.playmat-layer')
    expect(zones.length).toBeGreaterThan(0)
    // One per seat and not one more: a layer put back over the whole board, inside `.board-wrap`
    // or anywhere else that is not a seat, has no `.board-zone` ancestor and is counted here.
    expect(mats.length).toBe(zones.length)
    for (const mat of mats) expect(mat.closest('.board-zone')).not.toBeNull()
    expect(matsBySeat(container).size).toBe(zones.length)
  })

  it('BRD-72: my own board carries my mat and another seat carries the one it declared', () => {
    const game = table([{ id: 'r1', declared: 'nxs1;mat=abyss' }, { id: 'r2', declared: 'nxs1;slv=wood;mat=tides' }])
    const { container } = render(<ArenaBoard game={game} />)
    const mats = matsBySeat(container)
    expect(mats.get('me')?.dataset.playmat).toBe('ember')
    expect(mats.get('r1')?.dataset.playmat).toBe('abyss')
    expect(mats.get('r2')?.dataset.playmat).toBe('tides')
  })

  it('BRD-72: a seat that declares nothing still has a mat of its own, with no id to draw', () => {
    const game = table([{ id: 'r1' }, { id: 'r2', declared: 'nxs1;mat=from-a-newer-catalogue' }])
    const { container } = render(<ArenaBoard game={game} />)
    const mats = matsBySeat(container)
    // the element is there, so the seat is never a gap; it just names no mat
    expect(mats.get('r1')).toBeDefined()
    expect(mats.get('r1')?.hasAttribute('data-playmat')).toBe(false)
    expect(mats.get('r2')?.hasAttribute('data-playmat')).toBe(false)
  })

  it('BRD-72: my custom image stays mine, and nobody else is drawn with it', () => {
    setSetting('playmatId', 'custom')
    const game = table([{ id: 'r1', declared: 'nxs1;mat=custom' }])
    const { container } = render(<ArenaBoard game={game} />)
    const mats = matsBySeat(container)
    // with no image stored this build falls back to the default mat, never to an empty seat
    expect(mats.get('me')?.dataset.playmat).toBe('classic')
    expect(mats.get('r1')?.hasAttribute('data-playmat')).toBe(false)
  })
})

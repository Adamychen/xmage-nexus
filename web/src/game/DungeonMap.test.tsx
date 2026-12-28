import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import DungeonMap from './DungeonMap'
import { findDungeonGraph } from './dungeons'

const tomb = findDungeonGraph('Tomb of Annihilation')!

describe('DungeonMap', () => {
  afterEach(cleanup)

  it('draws the Tomb diamond with both branches, no path collapsed', () => {
    const { container } = render(<DungeonMap graph={tomb} visited={['Trapped Entry']} />)
    const labels = [...container.querySelectorAll('.dungeon-room-node .room-name')].map((n) => n.textContent ?? '')
    expect(labels).toHaveLength(5)
    expect(labels.every((label) => label.length > 0)).toBe(true)
    expect(labels.some((label) => label.includes('Oubliette'))).toBe(true)
    expect(container.querySelectorAll('.dungeon-depth-row.is-fork').length).toBeGreaterThan(0)
  })

  it('marks the room the venture is in and the ones behind it', () => {
    const { container } = render(<DungeonMap graph={tomb} visited={['Trapped Entry', 'Oubliette']} />)
    expect(container.querySelector('.active-room[aria-current="true"] .room-name')?.textContent).toContain('Oubliette')
    expect(container.querySelectorAll('.visited-room')).toHaveLength(1)
  })
})

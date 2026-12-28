import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DeckInspectorModal } from './DeckInspectorModal'
import type { DeckV2 } from './types'
import { resetScryfallClient } from '../cards/scryfallClient'

const deck = (): DeckV2 => ({
  id: 'c1',
  name: 'Mi Burn',
  format: 'Freeform',
  colors: ['R'],
  cards: [
    { cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 4 },
    { cardName: 'Mountain', setCode: 'LEA', cardNumber: '292', amount: 20 },
  ],
  sideboard: [],
  createdAt: 1,
  updatedAt: 2,
  source: 'custom',
}) as DeckV2

describe('DeckInspectorModal cover (gallery polish)', () => {
  it('ofrece las cartas como portada y avisa al elegir', () => {
    const onSelectCover = vi.fn()
    render(
      <DeckInspectorModal
        deck={deck()}
        onClose={() => {}}
        onCopy={() => {}}
        onEdit={() => {}}
        onSelectCover={onSelectCover}
      />,
    )
    const first = screen.getByTestId('inspector-cover-0')
    expect(first.getAttribute('aria-pressed')).not.toBeNull()
    fireEvent.click(screen.getByTestId('inspector-cover-1'))
    expect(onSelectCover).toHaveBeenCalledTimes(1)
    expect(onSelectCover.mock.calls[0][0].cardName).toBe('Mountain')
    cleanup()
  })
})

describe('DeckInspectorModal groups', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('DCK-37: the deck window groups its cards with one request', async () => {
    resetScryfallClient()
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const { identifiers } = JSON.parse(String(init?.body)) as { identifiers: { set: string; collector_number: string }[] }
      const data = identifiers.map((id) => ({ object: 'card', name: `Card ${id.collector_number}`, ...id, type_line: 'Instant', cmc: 1 }))
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ data, not_found: [] }) }
    })
    vi.stubGlobal('fetch', fetchMock)
    const cards = Array.from({ length: 30 }, (_, i) => ({ cardName: `Card ${i + 1}`, setCode: 'INS', cardNumber: String(i + 1), amount: 1 }))
    const { container } = render(<DeckInspectorModal deck={{ ...deck(), cards }} onClose={() => {}} onCopy={() => {}} onEdit={() => {}} />)
    fireEvent.click(container.ownerDocument.querySelectorAll('.inspector-view-toggle button')[1])
    await waitFor(() => expect(document.querySelectorAll('[data-column="instants"] .arena-stack-card[data-front="true"]')).toHaveLength(30))
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

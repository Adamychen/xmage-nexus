import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import ActiveTablesBar from './ActiveTablesBar'
import type { TableView } from '../net/types'
import { t } from '../i18n'

afterEach(() => {
  cleanup()
})

const MOCK_WAITING_TABLE: TableView = {
  tableId: 'tab-1',
  tableName: 'Alice Modern Duel',
  controllerName: 'Alice',
  gameType: 'Two Player Duel',
  deckType: 'Constructed - Modern',
  additionalInfoShort: '',
  additionalInfoFull: '',
  createTime: Date.now() - 60000,
  tableState: 'WAITING',
  skillLevel: 'CASUAL',
  tableStateText: 'Waiting for players',
  seatsInfo: '1/2',
  isTournament: false,
  seats: [
    { playerName: 'Alice', seatIndex: 0, playerType: 'HUMAN' },
    { playerName: '', seatIndex: 1, playerType: 'HUMAN' },
  ],
  games: [],
  quitRatio: '0%',
  minimumRating: '0',
  limited: false,
  rated: false,
  passworded: false,
  spectatorsAllowed: true,
}

const MOCK_READY_TABLE: TableView = {
  ...MOCK_WAITING_TABLE,
  tableId: 'tab-2',
  tableName: 'Alice vs Bob Standard',
  tableState: 'READY_TO_START',
  tableStateText: 'Ready',
  seatsInfo: '2/2',
  seats: [
    { playerName: 'Alice', seatIndex: 0, playerType: 'HUMAN' },
    { playerName: 'Bob', seatIndex: 1, playerType: 'HUMAN' },
  ],
}

const MOCK_DUELING_TABLE: TableView = {
  ...MOCK_WAITING_TABLE,
  tableId: 'tab-3',
  tableName: 'Alice vs Charlie Pauper',
  tableState: 'DUELING',
  tableStateText: 'Dueling',
  seatsInfo: '2/2',
}

describe('ActiveTablesBar', () => {
  it('returns null when there are no tables', () => {
    const { container } = render(
      <ActiveTablesBar
        tables={[]}
        onOpenStaging={vi.fn()}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={vi.fn()}
      />,
    )
    expect(container.firstChild).toBeNull()
  })

  it('LBY-35: a table the server is starting reads as starting, not waiting', () => {
    const { container } = render(
      <ActiveTablesBar
        tables={[{ ...MOCK_READY_TABLE, tableState: 'STARTING', tableStateText: 'Starting' }]}
        onOpenStaging={vi.fn()}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={vi.fn()}
      />,
    )
    const badge = container.querySelector('.active-status-badge') as HTMLElement
    expect(badge.textContent).toContain(t('lobby', 'active_table_starting'))
    expect(badge.textContent).not.toContain(t('lobby', 'active_table_waiting'))
  })

  it('renders waiting table with staging button', () => {
    const onOpenStaging = vi.fn()
    const { container } = render(
      <ActiveTablesBar
        tables={[MOCK_WAITING_TABLE]}
        onOpenStaging={onOpenStaging}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={vi.fn()}
      />,
    )

    expect(screen.getByText('Alice Modern Duel')).toBeTruthy()
    const btn = container.querySelector('[data-testid="btn-staging"]') as HTMLButtonElement
    expect(btn).not.toBeNull()
    fireEvent.click(btn)
    expect(onOpenStaging).toHaveBeenCalledWith('tab-1')
  })

  it('renders ready table with start button and staging button', () => {
    const onStart = vi.fn()
    const { container } = render(
      <ActiveTablesBar
        tables={[MOCK_READY_TABLE]}
        onOpenStaging={vi.fn()}
        onStart={onStart}
        onWatch={vi.fn()}
        onResume={vi.fn()}
      />,
    )

    expect(screen.getByText('Alice vs Bob Standard')).toBeTruthy()
    const startBtn = container.querySelector('[data-testid="btn-start"]') as HTMLButtonElement
    expect(startBtn).not.toBeNull()
    fireEvent.click(startBtn)
    expect(onStart).toHaveBeenCalledWith(MOCK_READY_TABLE)
  })

  it('renders dueling table with resume button', () => {
    const onResume = vi.fn()
    const { container } = render(
      <ActiveTablesBar
        tables={[MOCK_DUELING_TABLE]}
        onOpenStaging={vi.fn()}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={onResume}
      />,
    )

    expect(screen.getByText('Alice vs Charlie Pauper')).toBeTruthy()
    const resumeBtn = container.querySelector('[data-testid="btn-resume"]') as HTMLButtonElement
    expect(resumeBtn).not.toBeNull()
    fireEvent.click(resumeBtn)
    expect(onResume).toHaveBeenCalledWith(MOCK_DUELING_TABLE)
  })

  it('renders multiple active tables', () => {
    render(
      <ActiveTablesBar
        tables={[MOCK_WAITING_TABLE, MOCK_READY_TABLE, MOCK_DUELING_TABLE]}
        onOpenStaging={vi.fn()}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={vi.fn()}
      />,
    )

    expect(screen.getByText('Alice Modern Duel')).toBeTruthy()
    expect(screen.getByText('Alice vs Bob Standard')).toBeTruthy()
    expect(screen.getByText('Alice vs Charlie Pauper')).toBeTruthy()
  })

  it('offers delete only to the owner of a table that has not started', () => {
    const onRemove = vi.fn()
    const { container } = render(
      <ActiveTablesBar
        tables={[MOCK_WAITING_TABLE, MOCK_DUELING_TABLE]}
        username="alice"
        onOpenStaging={vi.fn()}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={vi.fn()}
        onRemove={onRemove}
      />,
    )
    const buttons = container.querySelectorAll('[data-testid="btn-remove-table"]')
    expect(buttons).toHaveLength(1)
    fireEvent.click(buttons[0])
    expect(onRemove).toHaveBeenCalledWith(MOCK_WAITING_TABLE)
  })

  it('hides delete for tables owned by someone else', () => {
    const { container } = render(
      <ActiveTablesBar
        tables={[MOCK_READY_TABLE]}
        username="Bob"
        onOpenStaging={vi.fn()}
        onStart={vi.fn()}
        onWatch={vi.fn()}
        onResume={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(container.querySelector('[data-testid="btn-remove-table"]')).toBeNull()
  })

  it('GME-7: the lobby says which game waits for me', () => {
    const playing = (tableId: string) => ({ ...MOCK_WAITING_TABLE, tableId, tableState: 'DUELING', games: [tableId] })
    render(
      <ActiveTablesBar
        tables={[playing('t-1'), playing('t-2')]}
        waitingTableIds={new Set(['t-2'])}
        onOpenStaging={vi.fn()} onStart={vi.fn()} onWatch={vi.fn()} onResume={vi.fn()}
      />,
    )
    const badges = screen.getAllByTestId('active-table-your-turn')
    expect(badges).toHaveLength(1)
    expect(badges[0].textContent).toContain(t('game', 'notify_your_turn'))
    expect(badges[0].closest('[data-table-id]')?.getAttribute('data-table-id')).toBe('t-2')
  })
})

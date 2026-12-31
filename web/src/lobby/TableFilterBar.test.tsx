import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TableFilterBar, {
  INITIAL_TABLE_FILTERS,
  POPULAR_FORMATS,
  dropdownFormats,
  filterTables,
  sanitizeTableFilters,
} from './TableFilterBar'
import { formatDeckTypeName } from './lobbyUtils'
import { DEFAULT_DECK_TYPES, DEFAULT_GAME_TYPES } from './CreateTable/constants'
import type { TableView } from '../net/types'

afterEach(() => {
  cleanup()
})

const MOCK_TABLES: TableView[] = [
  {
    tableId: 't-1',
    tableName: "Alice's Modern Duel",
    controllerName: 'Alice',
    gameType: 'Two Player Duel',
    deckType: 'Constructed - Modern',
    additionalInfoShort: '',
    additionalInfoFull: '',
    createTime: 1000,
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
  },
  {
    tableId: 't-2',
    tableName: 'Epic Commander Pod',
    controllerName: 'Bob',
    gameType: 'Commander Free For All',
    deckType: 'Constructed - Commander',
    additionalInfoShort: 'Casual EDH fun',
    additionalInfoFull: '',
    createTime: 2000,
    tableState: 'DUELING',
    skillLevel: 'BEGINNER',
    tableStateText: 'Dueling',
    seatsInfo: '4/4',
    isTournament: false,
    seats: [
      { playerName: 'Bob', seatIndex: 0, playerType: 'HUMAN' },
      { playerName: 'Charlie', seatIndex: 1, playerType: 'HUMAN' },
      { playerName: 'Diana', seatIndex: 2, playerType: 'HUMAN' },
      { playerName: 'Evan', seatIndex: 3, playerType: 'HUMAN' },
    ],
    games: [],
    quitRatio: '0%',
    minimumRating: '0',
    limited: false,
    rated: true,
    passworded: true,
    spectatorsAllowed: true,
  },
  {
    tableId: 't-3',
    tableName: 'Competitive Standard',
    controllerName: 'Charlie',
    gameType: 'Two Player Duel',
    deckType: 'Constructed - Standard',
    additionalInfoShort: '',
    additionalInfoFull: '',
    createTime: 3000,
    tableState: 'WAITING',
    skillLevel: 'SERIOUS',
    tableStateText: 'Waiting for players',
    seatsInfo: '1/2',
    isTournament: false,
    seats: [
      { playerName: 'Charlie', seatIndex: 0, playerType: 'HUMAN' },
      { playerName: '', seatIndex: 1, playerType: 'COMPUTER_MAD' },
    ],
    games: [],
    quitRatio: '0%',
    minimumRating: '0',
    limited: false,
    rated: true,
    passworded: false,
    spectatorsAllowed: false,
  },
]

describe('filterTables logic', () => {
  it('LBY-4: returns all tables when initial filters are active, desktop order', () => {
    const res = filterTables(MOCK_TABLES, INITIAL_TABLE_FILTERS)
    expect(res.length).toBe(3)
    expect(res.map((t) => t.tableId)).toEqual(['t-3', 't-1', 't-2'])
  })

  it('LBY-4: sorts newest/oldest explicitly, desktop default keeps free seats first', () => {
    const newest = filterTables(MOCK_TABLES, { ...INITIAL_TABLE_FILTERS, sort: 'newest' })
    expect(newest.map((t) => t.tableId)).toEqual(['t-3', 't-2', 't-1'])

    const oldest = filterTables(MOCK_TABLES, { ...INITIAL_TABLE_FILTERS, sort: 'oldest' })
    expect(oldest.map((t) => t.tableId)).toEqual(['t-1', 't-2', 't-3'])
  })

  it('LBY-4: filters by search query matching table name or host', () => {
    const resName = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      searchQuery: 'Commander',
    })
    expect(resName.length).toBe(1)
    expect(resName[0].tableId).toBe('t-2')

    const resHost = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      searchQuery: 'alice',
    })
    expect(resHost.length).toBe(1)
    expect(resHost[0].tableId).toBe('t-1')
  })

  it('filters by format chips (Modern, Commander, Standard)', () => {
    const modern = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      format: 'Modern',
    })
    expect(modern.length).toBe(1)
    expect(modern[0].tableId).toBe('t-1')

    const comm = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      format: 'Commander',
    })
    expect(comm.length).toBe(1)
    expect(comm[0].tableId).toBe('t-2')
  })

  it('filters by availability (open seats vs dueling)', () => {
    const open = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      availability: 'open',
    })
    expect(open.length).toBe(2)
    expect(open.map((t) => t.tableId)).toEqual(['t-3', 't-1'])

    const dueling = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      availability: 'dueling',
    })
    expect(dueling.length).toBe(1)
    expect(dueling[0].tableId).toBe('t-2')
  })

  it('filters by mode and skill level', () => {
    const multi = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      mode: 'multi',
    })
    expect(multi.length).toBe(1)
    expect(multi[0].tableId).toBe('t-2')

    const serious = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      skill: 'SERIOUS',
    })
    expect(serious.length).toBe(1)
    expect(serious[0].tableId).toBe('t-3')
  })

  it('filters by passworded and rated modifiers', () => {
    const noPassword = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      hidePassworded: true,
    })
    expect(noPassword.length).toBe(2)
    expect(noPassword.some((t) => t.tableId === 't-2')).toBe(false)

    const ratedOnly = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      ratedOnly: true,
    })
    expect(ratedOnly.length).toBe(2)
    expect(ratedOnly.map((t) => t.tableId)).toEqual(['t-3', 't-2'])
  })

  it('supports symmetric unrated-only and passworded-only toggles', () => {
    const unrated = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      unratedOnly: true,
    })
    expect(unrated.map((t) => t.tableId)).toEqual(['t-1'])

    const passworded = filterTables(MOCK_TABLES, {
      ...INITIAL_TABLE_FILTERS,
      passwordedOnly: true,
    })
    expect(passworded.map((t) => t.tableId)).toEqual(['t-2'])
  })

  it('LBY-4: sanitizes saved contradictory pairs: the Only filter wins', () => {
    const fixed = sanitizeTableFilters({
      ...INITIAL_TABLE_FILTERS,
      hidePassworded: true,
      passwordedOnly: true,
      ratedOnly: true,
      unratedOnly: true,
    })
    expect(fixed.hidePassworded).toBe(false)
    expect(fixed.passwordedOnly).toBe(true)
    expect(fixed.ratedOnly).toBe(true)
    expect(fixed.unratedOnly).toBe(false)
    expect(filterTables(MOCK_TABLES, fixed).length).toBeGreaterThan(0)
  })

  it('LBY-4: hides tables owned by ignored users only when the toggle is on', () => {
    const shown = filterTables(MOCK_TABLES, INITIAL_TABLE_FILTERS, ['bob'])
    expect(shown.map((t) => t.tableId)).toEqual(['t-3', 't-1', 't-2'])

    const hidden = filterTables(
      MOCK_TABLES,
      { ...INITIAL_TABLE_FILTERS, hideIgnored: true },
      ['Bob'],
    )
    expect(hidden.map((t) => t.tableId)).toEqual(['t-3', 't-1'])
  })

  it('LBY-4: shows only the tables with a friend in a seat when the toggle is on', () => {
    const friendsOnly = { ...INITIAL_TABLE_FILTERS, friendsOnly: true }
    const ids = (friends: string[], filters = friendsOnly) =>
      filterTables(MOCK_TABLES, filters, [], undefined, null, friends).map((t) => t.tableId)
    expect(ids(['BOB'])).toEqual(['t-2'])
    expect(ids(['nobody'])).toEqual([])
    expect(ids([])).toEqual([])
    expect(ids(['BOB'], INITIAL_TABLE_FILTERS)).toHaveLength(MOCK_TABLES.length)

    const onChange = vi.fn()
    const { getByText, container } = render(
      <TableFilterBar title="Mesas" tables={MOCK_TABLES} filters={friendsOnly} onChange={onChange} onReset={vi.fn()} />,
    )
    expect(container.querySelector('.tfb-active-badge')?.textContent).toBe('1')
    fireEvent.click(container.querySelector('.tfb-advanced-trigger')!)
    fireEvent.click(getByText('Con amigos'))
    expect(onChange).toHaveBeenCalledWith(INITIAL_TABLE_FILTERS)
  })

  it('LBY-4: splits tournaments into constructed vs limited like the desktop', () => {
    const base: TableView = {
      ...MOCK_TABLES[0],
      isTournament: true,
      tableState: 'WAITING',
    }
    const constructed = { ...base, tableId: 't-c', gameType: 'Tournament Constructed' }
    const limited = { ...base, tableId: 't-l', gameType: 'Tournament Booster Draft' }
    const tables = [constructed, limited]

    const all = filterTables(tables, { ...INITIAL_TABLE_FILTERS, mode: 'tourney' })
    expect(all.map((t) => t.tableId)).toEqual(['t-c', 't-l'])

    const cons = filterTables(
      tables,
      { ...INITIAL_TABLE_FILTERS, mode: 'tourney', tourneyKind: 'constructed' },
    )
    expect(cons.map((t) => t.tableId)).toEqual(['t-c'])

    const lim = filterTables(
      tables,
      { ...INITIAL_TABLE_FILTERS, mode: 'tourney', tourneyKind: 'limited' },
    )
    expect(lim.map((t) => t.tableId)).toEqual(['t-l'])
  })

  it('LBY-4: pins user active tables to top when myUsername is provided in desktop sort', () => {
    // In MOCK_TABLES, t-2 is Bob's Commander Pod (DUELING, no free seats, created at 2000).
    // Normally t-3 (free seat, created at 3000) or t-1 (free seat, created at 1000) comes before t-2 because t-2 has no free seats.
    // But with myUsername='Bob', t-2 should be pinned to the top!
    const res = filterTables(MOCK_TABLES, INITIAL_TABLE_FILTERS, [], 'Bob')
    expect(res[0].tableId).toBe('t-2')
  })
})

const tableOf = (overrides: Partial<TableView>): TableView => ({ ...MOCK_TABLES[0], tableId: 'x', ...overrides })

const FORMAT_CHIPS = POPULAR_FORMATS.map((p) => p.id).filter((id) => id !== 'ALL')

const seatsOf = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ playerName: `p${i}`, seatIndex: i, playerType: 'HUMAN' }))

describe('format and mode catalogue', () => {
  it('LBY-13: Modern does not catch Premodern, and Premodern gets its own format option', () => {
    const premodern = tableOf({ tableId: 'pm', deckType: 'Constructed - Premodern' })
    expect(filterTables([premodern], { ...INITIAL_TABLE_FILTERS, format: 'Modern' })).toEqual([])
    expect(dropdownFormats([premodern.deckType!])).toContain('Constructed - Premodern')
    expect(filterTables([premodern], { ...INITIAL_TABLE_FILTERS, format: 'Constructed - Premodern' })).toHaveLength(1)
  })

  it('LBY-13: every deck type of the server catalogue is reachable through one chip or the dropdown, and no table sits under two chips', () => {
    const dropdown = dropdownFormats(DEFAULT_DECK_TYPES)
    for (const deckType of DEFAULT_DECK_TYPES) {
      const table = tableOf({ tableId: deckType, deckType, limited: false })
      const chips = FORMAT_CHIPS.filter(
        (chip) => filterTables([table], { ...INITIAL_TABLE_FILTERS, format: chip }).length === 1,
      )
      expect(chips.length, `${deckType} sits under ${chips.join(', ')}`).toBeLessThanOrEqual(1)
      expect(chips.length === 1 || dropdown.includes(deckType), `${deckType} is not reachable`).toBe(true)
    }
  })

  it('LBY-14: every game type of the catalogue lands in exactly one mode bucket, as a match and as a tournament', () => {
    for (const gameType of DEFAULT_GAME_TYPES) {
      for (const isTournament of [false, true]) {
        const table = tableOf({ gameType: gameType.name, isTournament, seats: seatsOf(gameType.maxPlayers === 2 ? 2 : 4) })
        const buckets = (['1v1', 'multi', 'tourney'] as const).filter(
          (mode) => filterTables([table], { ...INITIAL_TABLE_FILTERS, mode }).length === 1,
        )
        expect(buckets, `${gameType.name} (tournament: ${isTournament})`).toHaveLength(1)
      }
    }
  })
})

describe('TableFilterBar component', () => {
  it('renders search input, format chips and triggers callbacks', () => {
    const onChange = vi.fn()
    const onReset = vi.fn()

    const { getByPlaceholderText, getByText } = render(
      <TableFilterBar title="Mesas"
        tables={MOCK_TABLES}
        filters={INITIAL_TABLE_FILTERS}
        onChange={onChange}
        onReset={onReset}
      />
    )

    const input = getByPlaceholderText(/Buscar/)
    fireEvent.change(input, { target: { value: 'Modern' } })
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ searchQuery: 'Modern' })
    )

    const commanderChip = getByText('Commander')
    fireEvent.click(commanderChip)
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'Commander' })
    )
  })

  it('shows the status and mode segments, and opens the drawer with skill and switch filters', () => {
    const onChange = vi.fn()
    const onReset = vi.fn()

    const { getByText, getByRole } = render(
      <TableFilterBar title="Mesas"
        tables={MOCK_TABLES}
        filters={INITIAL_TABLE_FILTERS}
        onChange={onChange}
        onReset={onReset}
      />
    )

    expect(getByRole('group', { name: 'Modo de juego' })).not.toBeNull()
    expect(getByRole('group', { name: 'Estado de la mesa' })).not.toBeNull()

    const trigger = getByText('Filtros')
    fireEvent.click(trigger)

    expect(getByText(/Nivel de habilidad/i)).not.toBeNull()
    expect(getByText('Privada')).not.toBeNull()
    expect(getByText('Solo privadas')).not.toBeNull()
    expect(getByText(/Solo no puntuadas/i)).not.toBeNull()
    expect(getByText(/Ocultar ignorados/i)).not.toBeNull()
    expect(getByText(/Orden/i)).not.toBeNull()
  })

  it('LBY-21: each popular format chip carries the colour dot of its family', () => {
    const { container } = render(
      <TableFilterBar title="Mesas" tables={MOCK_TABLES} filters={INITIAL_TABLE_FILTERS} onChange={vi.fn()} onReset={vi.fn()} />,
    )
    const dots = Array.from(container.querySelectorAll('.tfb-format-dot')).map((d) => d.className.replace('tfb-format-dot ', ''))
    expect(dots).toEqual(['fmt-commander', 'fmt-modern', 'fmt-pioneer', 'fmt-standard', 'fmt-pauper', 'fmt-limited'])
  })

  it('formats massive Chaos Draft booster strings cleanly', () => {
    const hugeDraft =
      'Limited 1xMB1 1x7ED 1xBRO 1xRNA 1xTPR 1xDMU 1xCMM 1xSNC 1xRVR 1xSHM 1xRAV 1xINV 1xEMN 1xMOR 1xTHB 1xDRK 1xM13 1xRTR 1xONS 1xFEM 1xLGN 1xLCI 1xEMA 1xBNG 1xDIS 1xMBS 1xMKM 1xME3 1xMM3 1xHOB 1xME1 1xNEM 1xAFR 1xWHO 1xPCY 1xMH1'
    const res = formatDeckTypeName(hugeDraft)
    expect(res.short).toContain('Chaos Draft')
    expect(res.short).toContain('36')
    expect(res.full).toBe(hugeDraft)

    // Standard deck type unchanged
    const standardRes = formatDeckTypeName('Constructed - Standard')
    expect(standardRes.short).toBe('Constructed - Standard')
    expect(standardRes.full).toBe('Constructed - Standard')
  })
})

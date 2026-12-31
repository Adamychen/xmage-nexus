import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import SpectatorStagingScreen from './SpectatorStagingScreen'
import ConfirmHost from '../ui/ConfirmHost'
import { setState } from '../state/store'
import type { TableView } from '../net/types'

const { swapSeatsMock, startMatchMock, startTournamentMock } = vi.hoisted(() => ({
  swapSeatsMock: vi.fn(async (): Promise<any> => ({ ok: true })),
  startMatchMock: vi.fn(async (): Promise<any> => ({ ok: true })),
  startTournamentMock: vi.fn(async (): Promise<any> => ({ ok: true })),
}))

vi.mock('../net/commands', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../net/commands')>()),
  swapSeats: swapSeatsMock,
  startMatch: startMatchMock,
  startTournament: startTournamentMock,
}))

afterEach(() => {
  cleanup()
  swapSeatsMock.mockClear()
  startMatchMock.mockClear()
  startTournamentMock.mockClear()
  setState({ conn: null, stagingTableId: null, stagingIsTournament: false, lobby: null, phase: 'idle', chatMessages: [] })
})

vi.mock('./ChatBox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ChatBox')>()),
  default: () => <div data-testid="chat-box-stub">Chat Stub</div>,
}))

const MOCK_DUEL_TABLE: TableView = {
  tableId: 'table-duel-1',
  tableName: "Alice's Showdown",
  controllerName: 'Alice',
  gameType: 'Two Player Duel',
  deckType: 'Constructed - Modern',
  additionalInfoShort: '',
  additionalInfoFull: '',
  createTime: Date.now(),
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
  rated: true,
  passworded: false,
  spectatorsAllowed: true,
}

const MOCK_COMMANDER_TABLE: TableView = {
  tableId: 'table-comm-1',
  tableName: 'Epic Commander Pod',
  controllerName: 'Bob',
  gameType: 'Commander Free For All',
  deckType: 'Constructed - Commander',
  additionalInfoShort: '',
  additionalInfoFull: '',
  createTime: Date.now(),
  tableState: 'READY_TO_START',
  skillLevel: 'SERIOUS',
  tableStateText: 'Ready to start',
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
  rated: false,
  passworded: true,
  spectatorsAllowed: true,
}

describe('SpectatorStagingScreen', () => {
  it('draws one mat per seat of a duel, with the open one inviting a player', () => {
    const { container, getByText, getByTestId } = render(<SpectatorStagingScreen table={MOCK_DUEL_TABLE} />)

    expect(getByText("Alice's Showdown")).not.toBeNull()
    expect(getByText(/MODO ESPECTADOR/)).not.toBeNull()
    expect(getByText('Alice')).not.toBeNull()
    expect(container.querySelectorAll('.staging-seat').length).toBe(2)
    expect(getByTestId('staging-seat-empty-1')).not.toBeNull()
    expect(getByText('Esperando a que se completen las plazas de la mesa…')).not.toBeNull()
  })

  it('renders multiplayer Commander pod with all 4 players and ready banner', () => {
    const { getByText } = render(<SpectatorStagingScreen table={MOCK_COMMANDER_TABLE} />)

    expect(getByText('Epic Commander Pod')).not.toBeNull()
    expect(getByText('Bob')).not.toBeNull()
    expect(getByText('Charlie')).not.toBeNull()
    expect(getByText('Diana')).not.toBeNull()
    expect(getByText('Evan')).not.toBeNull()
    expect(getByText('Privada')).not.toBeNull()
    expect(getByText('Todos los jugadores están listos. Esperando a que el anfitrión inicie la partida…')).not.toBeNull()
  })

  it('triggers onLeave when clicking Leave button', () => {
    const onLeaveSpy = vi.fn()
    const { getByText } = render(<SpectatorStagingScreen table={MOCK_DUEL_TABLE} onLeave={onLeaveSpy} />)

    const leaveBtn = getByText('Volver al Lobby')
    fireEvent.click(leaveBtn)
    expect(onLeaveSpy).toHaveBeenCalled()
  })

  it('modo jugador: muestra acciones (salir/eliminar) y gatea Empezar por dueño+ready', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { getByTestId, getByText } = render(<SpectatorStagingScreen mode="player" />)

    expect(getByTestId('staging-player-actions')).not.toBeNull()
    expect(getByTestId('staging-start')).not.toBeNull()
    expect(getByTestId('staging-remove')).not.toBeNull()
    expect(getByTestId('staging-leave')).not.toBeNull()
    expect(getByText(/MODO JUGADOR/)).not.toBeNull()
  })

  it('LBY-34: the red button is the one that leaves the table, the quiet one only closes the room', () => {
    setState({
      phase: 'staging',
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    } as never)
    const { getByTestId } = render(<SpectatorStagingScreen mode="player" />)
    // Leaving the table is the destructive one: it gives up the seat.
    expect(getByTestId('staging-leave').className, 'leave the table').toContain('danger')
    // Back to the lobby keeps the seat for a player, so it carries no alarm.
    expect(getByTestId('staging-back').className, 'back to the lobby').not.toContain('danger')
  })

  it('LBY-34: for a spectator the same button does leave the room, and says so in red', () => {
    const { getByTestId } = render(<SpectatorStagingScreen table={MOCK_DUEL_TABLE} />)
    expect(getByTestId('staging-back').className).toContain('danger')
  })

  it('modo jugador: reconoce al dueño cuando controllerName concatena jugadores con comas (formato real del servidor XMage)', () => {
    const tableWithJoinedPlayers: TableView = {
      ...MOCK_COMMANDER_TABLE,
      controllerName: 'Bob, Charlie, Diana, Evan',
    }
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: tableWithJoinedPlayers.tableId,
      lobby: { type: 'lobby', tables: [tableWithJoinedPlayers] } as never,
    })
    const { getByTestId, getAllByTitle } = render(<SpectatorStagingScreen mode="player" />)

    expect(getByTestId('staging-start')).not.toBeNull()
    expect(getByTestId('staging-remove')).not.toBeNull()
    expect(getAllByTitle(/anfitrión/i).length).toBeGreaterThan(0)
  })

  it('LBY-9: player mode: a non-owner sees neither Start nor Delete', () => {
    setState({
      conn: { username: 'Charlie' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { queryByTestId } = render(<SpectatorStagingScreen mode="player" />)

    expect(queryByTestId('staging-player-actions')).not.toBeNull()
    expect(queryByTestId('staging-start')).toBeNull()
    expect(queryByTestId('staging-remove')).toBeNull()
    expect(queryByTestId('staging-leave')).not.toBeNull()
  })

  it('LBY-9: a player the server has not seated yet can already get ready and change deck', () => {
    setState({
      conn: { username: 'Newcomer' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { getAllByTestId } = render(<SpectatorStagingScreen mode="player" />)

    expect(getAllByTestId('staging-player-actions')).toHaveLength(1)
    expect(getAllByTestId('staging-toggle-ready')).toHaveLength(1)
  })

  it('LBY-9: the seat shows the deck joined with at this table, not the last one picked elsewhere', () => {
    const deck = (name: string) => ({ id: name, name, cards: [{ cardName: 'Forest', setCode: 'M21', cardNumber: '274', amount: 60 }], sideboard: [] })
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      myDeck: deck('Deck of another table'),
      seatedDecks: { [MOCK_COMMANDER_TABLE.tableId]: deck('Deck of this table') },
    })
    const { getByTestId } = render(<SpectatorStagingScreen mode="player" />)
    expect(getByTestId('staging-change-deck').textContent).toContain('Deck of this table')

    act(() => setState({ seatedDecks: {} }))
    expect(getByTestId('staging-change-deck').textContent).not.toContain('Deck of')
    setState({ myDeck: null })
  })

  it('permite alternar estado de preparación (Listo / No listo) y refleja Preparándose', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { getByTestId, getByText } = render(<SpectatorStagingScreen mode="player" />)

    const toggleBtn = getByTestId('staging-toggle-ready')
    expect(toggleBtn.textContent).toContain('No estoy listo')

    fireEvent.click(toggleBtn)
    expect(toggleBtn.textContent).toContain('Estoy listo')
    expect(getByText(/Preparándose/i)).not.toBeNull()
  })

  it('ignora marcadores de listo que no van anclados al inicio del mensaje', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      chatMessages: [
        { chatId: 'c1', username: 'Charlie', message: 'hola [NEXUS_NOT_READY] Charlie' },
      ],
    })
    const { queryByText } = render(<SpectatorStagingScreen mode="player" />)

    expect(queryByText(/Preparándose/i)).toBeNull()
  })

  it('LBY-9: ignores ready markers whose embedded user is not the sender (anti-spoof)', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      chatMessages: [
        { chatId: 'c1', username: 'Charlie', message: '[NEXUS_NOT_READY] Diana' },
      ],
    })
    const { queryByText } = render(<SpectatorStagingScreen mode="player" />)

    expect(queryByText(/Preparándose/i)).toBeNull()
  })

  it('acepta variantes de espacios dentro de los corchetes (como el saneador)', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      chatMessages: [
        { chatId: 'c1', username: 'Charlie', message: '[ NEXUS_NOT_READY ] Charlie' },
      ],
    })
    const { getByText } = render(<SpectatorStagingScreen mode="player" />)

    expect(getByText(/Preparándose/i)).not.toBeNull()
  })

  it('LBY-9: Start stays enabled without readies but asks for confirmation (a warning, not a block)', async () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      chatMessages: [
        { chatId: 'c1', username: 'Charlie', message: '[NEXUS_NOT_READY] Charlie' },
      ],
    })
    const { getByTestId, findByTestId } = render(<><SpectatorStagingScreen mode="player" /><ConfirmHost /></>)

    const startBtn = getByTestId('staging-start') as HTMLButtonElement
    expect(startBtn.disabled).toBe(false)
    fireEvent.click(startBtn)
    expect(await findByTestId('confirm-modal')).not.toBeNull()
    fireEvent.click(getByTestId('confirm-modal-ok'))
    await waitFor(() => expect(startMatchMock).toHaveBeenCalledWith(MOCK_COMMANDER_TABLE.tableId))
  })

  it('LBY-9: cancelling the confirmation does not start the match', async () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      chatMessages: [
        { chatId: 'c1', username: 'Charlie', message: '[NEXUS_NOT_READY] Charlie' },
      ],
    })
    const { getByTestId, findByTestId, queryByTestId } = render(<><SpectatorStagingScreen mode="player" /><ConfirmHost /></>)

    fireEvent.click(getByTestId('staging-start'))
    expect(await findByTestId('confirm-modal')).not.toBeNull()
    fireEvent.click(getByTestId('confirm-modal-cancel'))
    await waitFor(() => expect(queryByTestId('confirm-modal')).toBeNull())
    expect(startMatchMock).not.toHaveBeenCalled()
  })

  it('a NOT_READY marker that scrolls out of the chat window is still remembered', async () => {
    const readyBob = { chatId: 'c1', username: 'Bob', message: '[NEXUS_READY] Bob' }
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
      chatMessages: [
        readyBob,
        { chatId: 'c1', username: 'Charlie', message: '[NEXUS_READY] Charlie' },
        { chatId: 'c1', username: 'Charlie', message: '[NEXUS_NOT_READY] Charlie' },
        { chatId: 'c1', username: 'Diana', message: '[NEXUS_READY] Diana' },
        { chatId: 'c1', username: 'Evan', message: '[NEXUS_READY] Evan' },
      ],
    })
    const { getByTestId, findByTestId, queryByTestId } = render(<><SpectatorStagingScreen mode="player" /><ConfirmHost /></>)

    act(() => {
      setState({
        chatMessages: [
          readyBob,
          { chatId: 'c1', username: 'Diana', message: '[NEXUS_READY] Diana' },
          { chatId: 'c1', username: 'Evan', message: '[NEXUS_READY] Evan' },
        ],
      })
    })
    fireEvent.click(getByTestId('staging-start'))
    expect(await findByTestId('confirm-modal')).not.toBeNull()
    fireEvent.click(getByTestId('confirm-modal-cancel'))
    await waitFor(() => expect(queryByTestId('confirm-modal')).toBeNull())
    expect(startMatchMock).not.toHaveBeenCalled()
  })

  it('LBY-9: an AI seat counts as ready, so Start does not ask for confirmation for it', async () => {
    const tableWithBot: TableView = {
      ...MOCK_DUEL_TABLE,
      controllerName: 'Bob',
      tableState: 'READY_TO_START',
      seats: [
        { playerName: 'Bob', seatIndex: 0, playerType: 'HUMAN' },
        { playerName: 'Computer - mad', seatIndex: 1, playerType: 'COMPUTER_MAD' },
      ],
    }
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: tableWithBot.tableId,
      lobby: { type: 'lobby', tables: [tableWithBot] } as never,
      chatMessages: [{ chatId: 'c1', username: 'Bob', message: '[NEXUS_READY] Bob' }],
    })
    const { getByTestId, queryByTestId } = render(<><SpectatorStagingScreen mode="player" /><ConfirmHost /></>)

    fireEvent.click(getByTestId('staging-start'))
    await waitFor(() => expect(startMatchMock).toHaveBeenCalledWith(tableWithBot.tableId))
    expect(queryByTestId('confirm-modal')).toBeNull()
  })

  it('mesa de torneo arranca con startTournament', () => {
    const tourneyTable: TableView = { ...MOCK_COMMANDER_TABLE, isTournament: true }
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: tourneyTable.tableId,
      stagingIsTournament: true,
      lobby: { type: 'lobby', tables: [tourneyTable] } as never,
    })
    const { getByTestId } = render(<SpectatorStagingScreen mode="player" />)

    fireEvent.click(getByTestId('staging-start'))
    expect(startTournamentMock).toHaveBeenCalledWith(tourneyTable.tableId)
    expect(startMatchMock).not.toHaveBeenCalled()
  })

  it('arranque fallido muestra el error en staging (antes: silencio)', async () => {
    startTournamentMock.mockResolvedValueOnce({ ok: false, error: 'Command failed' })
    const tourneyTable: TableView = { ...MOCK_COMMANDER_TABLE, isTournament: true }
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: tourneyTable.tableId,
      stagingIsTournament: true,
      lobby: { type: 'lobby', tables: [tourneyTable] } as never,
    })
    const { getByTestId, findByTestId } = render(<SpectatorStagingScreen mode="player" />)

    fireEvent.click(getByTestId('staging-start'))
    expect(await findByTestId('staging-error')).not.toBeNull()
  })

  it('abre el diálogo de cambiar baraja al pulsar Cambiar baraja', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { getByTestId, getByText } = render(<SpectatorStagingScreen mode="player" />)

    const changeDeckBtn = getByTestId('staging-change-deck')
    fireEvent.click(changeDeckBtn)

    expect(getByText(/CAMBIAR BARAJA DE LA MESA/i)).not.toBeNull()
  })

  it('dueño en READY ve botones de orden por asiento con bordes deshabilitados', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { getByTestId } = render(<SpectatorStagingScreen mode="player" />)

    expect((getByTestId('staging-seat-up-0') as HTMLButtonElement).disabled).toBe(true)
    expect((getByTestId('staging-seat-down-0') as HTMLButtonElement).disabled).toBe(false)
    expect((getByTestId('staging-seat-up-3') as HTMLButtonElement).disabled).toBe(false)
    expect((getByTestId('staging-seat-down-3') as HTMLButtonElement).disabled).toBe(true)
  })

  it('pulsar bajar en el asiento 0 llama a swapSeats con (0, 1)', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { getByTestId } = render(<SpectatorStagingScreen mode="player" />)

    fireEvent.click(getByTestId('staging-seat-down-0'))
    expect(swapSeatsMock).toHaveBeenCalledWith(MOCK_COMMANDER_TABLE.tableId, 0, 1)
  })

  it('arrastrar el asiento 3 sobre el 0 llama a swapSeats con (3, 0)', () => {
    setState({
      conn: { username: 'Bob' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { container } = render(<SpectatorStagingScreen mode="player" />)

    const store: Record<string, string> = {}
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: (k: string, v: string) => { store[k] = v },
      getData: (k: string) => store[k] ?? '',
    }
    const occupied = container.querySelectorAll('.staging-seat.occupied')
    expect(occupied.length).toBe(4)
    fireEvent.dragStart(occupied[3], { dataTransfer } as never)
    fireEvent.dragOver(occupied[0], { dataTransfer } as never)
    expect(occupied[0].className).toContain('seat-drop-target')
    fireEvent.drop(occupied[0], { dataTransfer } as never)
    expect(swapSeatsMock).toHaveBeenCalledWith(MOCK_COMMANDER_TABLE.tableId, 3, 0)
  })

  it('no dueño no ve botones de orden', () => {
    setState({
      conn: { username: 'Charlie' } as never,
      stagingTableId: MOCK_COMMANDER_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_COMMANDER_TABLE] } as never,
    })
    const { queryByTestId } = render(<SpectatorStagingScreen mode="player" />)

    expect(queryByTestId('staging-seat-up-0')).toBeNull()
    expect(queryByTestId('staging-seat-down-0')).toBeNull()
  })

  it('dueño en WAITING ve botones de orden deshabilitados con aviso (no ocultos)', () => {
    setState({
      conn: { username: 'Alice' } as never,
      stagingTableId: MOCK_DUEL_TABLE.tableId,
      lobby: { type: 'lobby', tables: [MOCK_DUEL_TABLE] } as never,
    })
    const { getByTestId } = render(<SpectatorStagingScreen mode="player" />)

    const up = getByTestId('staging-seat-up-0') as HTMLButtonElement
    expect(up.disabled).toBe(true)
    expect(up.title).toMatch(/completa/i)
  })

  it('anima solo la plaza que acaba de ocuparse, no las que ya estaban', () => {
    const { container, rerender } = render(<SpectatorStagingScreen table={MOCK_DUEL_TABLE} />)
    expect(container.querySelectorAll('.seat-just-joined').length).toBe(0)

    const withJoiner: TableView = {
      ...MOCK_DUEL_TABLE,
      seats: [MOCK_DUEL_TABLE.seats[0], { playerName: 'Zoe', seatIndex: 1, playerType: 'HUMAN' }],
    }
    rerender(<SpectatorStagingScreen table={withJoiner} />)

    const joined = container.querySelectorAll('.seat-just-joined')
    expect(joined.length).toBe(1)
    expect(joined[0].textContent).toContain('Zoe')
  })

  it('no anima las plazas ya ocupadas al montar la sala', () => {
    const { container } = render(<SpectatorStagingScreen table={MOCK_COMMANDER_TABLE} />)
    expect(container.querySelectorAll('.seat-just-joined').length).toBe(0)
  })

  it('muestra rating, historial y bandera de cada asiento ocupado', () => {
    const richTable: TableView = {
      ...MOCK_COMMANDER_TABLE,
      seats: [
        { playerName: 'Bob', seatIndex: 0, playerType: 'HUMAN', flagName: 'es', constructedRating: 1720, history: '12-3' },
        ...MOCK_COMMANDER_TABLE.seats.slice(1),
      ],
    }
    setState({
      conn: { username: 'Zed' } as never,
      stagingTableId: richTable.tableId,
      lobby: { type: 'lobby', tables: [richTable] } as never,
    })
    const { container, getByText } = render(<SpectatorStagingScreen mode="player" />)

    expect(getByText('(1720)')).not.toBeNull()
    expect(getByText('12-3')).not.toBeNull()
    expect(container.querySelector('img[alt="ES"]')).not.toBeNull()
  })

  it('mesa limited muestra el rating limited', () => {
    const limitedTable: TableView = {
      ...MOCK_COMMANDER_TABLE,
      limited: true,
      seats: [
        { playerName: 'Bob', seatIndex: 0, playerType: 'HUMAN', constructedRating: 1600, limitedRating: 1480 },
        ...MOCK_COMMANDER_TABLE.seats.slice(1),
      ],
    }
    setState({
      conn: { username: 'Zed' } as never,
      stagingTableId: limitedTable.tableId,
      lobby: { type: 'lobby', tables: [limitedTable] } as never,
    })
    const { getByText, queryByText } = render(<SpectatorStagingScreen mode="player" />)

    expect(getByText('(1480)')).not.toBeNull()
    expect(queryByText('(1600)')).toBeNull()
  })
  // LBY-33
  it('LBY-33: una sala sin informacion de asientos no dibuja ningun asiento', () => {
    setState({ phase: 'spectating_pending', watchingTable: null })
    const { queryByTestId, getByTestId, container } = render(<SpectatorStagingScreen />)

    expect(getByTestId('staging-roster-pending')).not.toBeNull()
    expect(queryByTestId('staging-seats')).toBeNull()
    expect(container.querySelector('.staging-seat')).toBeNull()
    expect(queryByTestId('staging-seat-empty-0')).toBeNull()
  })

  it('LBY-33: sin asientos, la etiqueta de formato y el contador de plazas callan', () => {
    setState({ phase: 'spectating_pending', watchingTable: null })
    const { queryByText, getByTestId } = render(<SpectatorStagingScreen />)

    expect(queryByText('Duelo')).toBeNull()
    expect(queryByText('0 plazas')).toBeNull()
    expect(getByTestId('staging-stepper').textContent).toContain('Jugadores')
    expect(getByTestId('staging-stepper').textContent).not.toContain('0/0')
  })

  it('LBY-33: con asientos conocidos dibuja exactamente los que informa el servidor, sea cual sea el formato', () => {
    const twoSeatCommander: TableView = {
      ...MOCK_COMMANDER_TABLE,
      seatsInfo: '2/2',
      seats: MOCK_COMMANDER_TABLE.seats.slice(0, 2),
    }
    for (const [table, count] of [[twoSeatCommander, 2], [MOCK_DUEL_TABLE, 2], [MOCK_COMMANDER_TABLE, 4]] as const) {
      const { container, queryByTestId, unmount } = render(<SpectatorStagingScreen table={table} />)
      expect(container.querySelectorAll('.staging-seat').length, table.tableName).toBe(count)
      expect(queryByTestId('staging-roster-pending')).toBeNull()
      unmount()
    }
  })

  describe('LBY-33: what the room says it is waiting for', () => {
    const running = { ...MOCK_DUEL_TABLE, tableState: 'DUELING', seatsInfo: '2/2',
      seats: MOCK_DUEL_TABLE.seats.map((s, i) => ({ ...s, playerName: ['Alice', 'Bob'][i] })) } as TableView
    afterEach(() => setState({ gameId: null, watchedGameRunning: null }))

    it('LBY-33: a running game says that the board comes with the next play, in the region already announced', () => {
      setState({ phase: 'spectating_pending', gameId: 'g-1', watchedGameRunning: null })
      const { getByRole } = render(<SpectatorStagingScreen table={running} />)
      const status = getByRole('status')
      expect(status.textContent).toContain('Preparando inicio de la partida…')

      act(() => setState({ watchedGameRunning: 'g-1' }))
      expect(getByRole('status')).toBe(status)
      expect(status.textContent).toContain('La partida ya está en marcha')
      expect(status.textContent).toContain('La mesa aparecerá con la próxima jugada.')
      expect(status.textContent).not.toContain('Preparando inicio')
    })

    it('LBY-33: the proof of another game says nothing about this one', () => {
      setState({ phase: 'spectating_pending', gameId: 'g-2', watchedGameRunning: 'g-1' })
      const { getByRole } = render(<SpectatorStagingScreen table={running} />)
      expect(getByRole('status').textContent).toContain('Preparando inicio de la partida…')
    })

    it('LBY-33: the waiting room of a player never says it', () => {
      setState({ gameId: 'g-1', watchedGameRunning: 'g-1' })
      const { queryByText } = render(<SpectatorStagingScreen table={running} mode="player" />)
      expect(queryByText(/La partida ya está en marcha/)).toBeNull()
    })
  })
})

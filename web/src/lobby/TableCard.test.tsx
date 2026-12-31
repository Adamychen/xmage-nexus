import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TableCard from './TableCard'
import { setLanguage } from '../i18n'
import { addToPlayerList, resetPlayerListsForTest } from './playerLists'

afterEach(() => {
  cleanup()
  resetPlayerListsForTest()
  vi.clearAllMocks()
})

function tableOf(over: Record<string, unknown> = {}) {
  return {
    tableId: 't-1',
    tableName: 'Mesa test',
    gameType: 'Two Player Duel',
    deckType: 'Freeform',
    controllerName: '',
    tableState: 'WAITING',
    tableStateText: 'En espera',
    seatsInfo: '0/2',
    seats: [],
    games: [],
    isTournament: false,
    rated: true,
    passworded: false,
    spectatorsAllowed: true,
    createTime: Date.now(),
    skillLevel: 0,
    ...over,
  } as never
}

const handlers = {
  onJoinHuman: () => {},
  onJoinAi: () => {},
  onStart: () => {},
  onWatch: () => {},
  onResume: () => {},
  onOpenBracket: () => {},
  onSelectUser: () => {},
}

const render1 = (over: Record<string, unknown> = {}) =>
  render(<TableCard tTable={tableOf(over)} users={[]} stagingTableId={null} busyTable={null} {...handlers} />)

describe('TableCard contents', () => {
  it('LBY-37: the card names one friend at the table and counts the others, and never an AI', () => {
    addToPlayerList('friends', 'bora')
    addToPlayerList('friends', 'Chen')
    addToPlayerList('friends', 'Computer')
    const { container } = render1({
      controllerName: 'Alice',
      seats: ['Alice', 'Bora', 'chen'].map((playerName, seatIndex) => ({ playerName, seatIndex, playerType: 'HUMAN' }))
        .concat({ playerName: 'Computer', seatIndex: 3, playerType: 'COMPUTER_MAD' }),
    })
    const line = container.querySelector('.table-friends')
    expect(line?.textContent).toBe('Bora +1')
    expect(line?.getAttribute('title')).toBe('Amigos en esta mesa: Bora, chen')

    cleanup()
    resetPlayerListsForTest()
    expect(render1({ seats: [{ playerName: 'Bora', seatIndex: 0, playerType: 'HUMAN' }] }).container.querySelector('.table-friends')).toBeNull()
  })

  it('LBY-21: the card carries the colour family of its format', () => {
    const { container } = render1({ deckType: 'Variant Magic - Commander', gameType: 'Commander Free For All' })
    const card = container.querySelector('.table-card') as HTMLElement
    expect(card.classList.contains('fmt-commander')).toBe(true)
    expect(card.querySelector('.tc-format-name')?.textContent).toBe('Commander')
  })

  it('LBY-23: shows the game mode, the best-of and the options the server packs in the table info', () => {
    setLanguage('en')
    const { container } = render1({
      gameType: 'Commander Free For All',
      deckType: 'Variant Magic - Commander',
      seats: [{ playerName: 'Alice', seatIndex: 0, playerType: 'HUMAN' }, { playerName: '', seatIndex: 1, playerType: 'HUMAN' }, { playerName: '', seatIndex: 2, playerType: 'HUMAN' }],
      additionalInfoShort: 'Wins: 2, Time: 20m(+10s), Custom options (1), SP, Rng: ONE',
      additionalInfoFull: 'Wins required: 2 (Best of 3)<br>Starting Life: 30',
      rated: false,
      skillLevel: 'CASUAL',
    })
    expect(container.querySelector('.tc-mode-name')?.textContent).toBe('Commander Free For All')
    expect(container.querySelector('.tc-mode-bo')?.textContent).toContain('Best of 3')
    const facts = Array.from(container.querySelectorAll('.table-fact')).map((f) => f.textContent)
    expect(facts).toEqual(['Clock 20m (+10s)', 'Casual', 'Unrated', 'Range 1', 'Custom rules (1)'])
    expect(container.querySelector('.table-facts')?.getAttribute('title')).toBe('Wins required: 2 (Best of 3)\nStarting Life: 30')
    expect(container.querySelector('.table-state-badge')?.textContent).toBe('2 free')
    setLanguage('es')
  })

  it('LBY-23: shows the score of a match in progress with the players in the server order', () => {
    const { container } = render1({
      tableState: 'DUELING',
      controllerName: 'Gus, Heidi',
      additionalInfoShort: 'Wins: 2 Score: 1-0, SP',
    })
    expect(container.querySelector('.table-fact')?.textContent).toBe('Gus 1 – 0 Heidi')
  })

  it('LBY-23: the card draws one mark per seat and counts the taken ones, and groups the seats that do not fit', () => {
    const seat = (playerName: string, seatIndex: number, playerType = 'HUMAN') => ({ playerName, seatIndex, playerType })
    const duel = render1({ seats: [seat('Alice', 0), seat('', 1)] })
    expect(duel.container.querySelectorAll('.tc-seat').length).toBe(2)
    expect(duel.container.querySelectorAll('.tc-seat.is-free').length).toBe(1)
    expect(duel.container.querySelector('.table-seats-count')?.textContent).toBe('1/2')
    duel.unmount()
    const pod = render1({ seats: [seat('Alice', 0), seat('', 1, 'COMPUTER_MAD'), ...Array.from({ length: 8 }, (_, i) => seat('', i + 2))] })
    expect(pod.container.querySelector('.tc-seat.is-ai')).not.toBeNull()
    expect(pod.container.querySelector('.tc-seat.is-more')?.textContent).toBe('+4')
    expect(pod.container.querySelector('.table-seats-count')?.textContent).toBe('1/10')
  })

  it('LBY-23: a table closed to spectators cannot be watched from its card', () => {
    const watch = (c: HTMLElement) => c.querySelector('[data-testid="watch-btn"]') as HTMLButtonElement
    const closed = render1({ tableState: 'DUELING', spectatorsAllowed: false })
    expect(watch(closed.container).disabled).toBe(true)
    expect(watch(closed.container).title).not.toBe('')
    closed.unmount()
    expect(watch(render1({ tableState: 'DUELING', spectatorsAllowed: true }).container).disabled).toBe(false)
  })
})

describe('TableCard estado de mesa (i18n)', () => {
  it('traduce WAITING/DUELING/FINISHED en es y en', () => {
    const cases = [
      ['WAITING', 'En espera', 'Waiting'],
      ['DUELING', 'En partida', 'Dueling'],
      ['FINISHED', 'Finalizada', 'Finished'],
    ] as const
    for (const [tableState, esText, enText] of cases) {
      setLanguage('es')
      const esView = render(
        <TableCard tTable={tableOf({ tableState, tableStateText: 'Waiting for players' })} users={[]} stagingTableId={null} busyTable={null} {...handlers} />,
      )
      expect(esView.container.querySelector('.table-state-badge')?.textContent, `${tableState} es`).toBe(esText)
      esView.unmount()
      setLanguage('en')
      const enView = render(
        <TableCard tTable={tableOf({ tableState, tableStateText: 'Waiting for players' })} users={[]} stagingTableId={null} busyTable={null} {...handlers} />,
      )
      expect(enView.container.querySelector('.table-state-badge')?.textContent, `${tableState} en`).toBe(enText)
      enView.unmount()
    }
    setLanguage('es')
  })

  it('usa tableStateText como fallback para estados desconocidos', () => {
    const { container } = render(
      <TableCard tTable={tableOf({ tableState: 'MYSTERY', tableStateText: 'Custom state' })} users={[]} stagingTableId={null} busyTable={null} {...handlers} />,
    )
    expect(container.querySelector('.table-state-badge')?.textContent).toBe('Custom state')
  })
})

describe('TableCard with a deck type the server does not know', () => {
  it('LBY-25: shows "Unknown format" instead of the server placeholder, and keeps the game type', () => {
    setLanguage('en')
    const { container } = render1({ deckType: '<deck type missing>', gameType: 'Commander Free For All' })
    const text = container.textContent ?? ''
    expect(text).not.toMatch(/deck type missing/i)
    expect(text).toContain('Unknown format')
    expect(text).toContain('Commander Free For All')
  })
})

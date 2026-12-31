import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LobbyScreen from './LobbyScreen'
import { initialState, setState } from '../state/state'
import { fallbackActionUser } from './lobbyUtils'
import { addToPlayerList, resetPlayerListsForTest } from './playerLists'

function show(extra: Record<string, unknown> = {}) {
  setState({
    ...initialState,
    conn: { serverHost: 'localhost', port: 17171, username: 'tester', wsHost: 'localhost', proxyPort: 8787 },
    ...extra,
  } as never)
  return render(<LobbyScreen />)
}

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    key: (i) => Array.from(m.keys())[i] ?? null,
    removeItem: (k) => { m.delete(k) },
    setItem: (k, v) => { m.set(k, String(v)) },
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}), text: async () => '' })))
})

afterEach(() => {
  cleanup()
  resetPlayerListsForTest()
  vi.unstubAllGlobals()
  setState({ ...initialState } as never)
})

function tableOf(id: string, name: string, over: Record<string, unknown> = {}) {
  return {
    tableId: id, tableName: name, gameType: 'Two Player Duel', deckType: 'Freeform', controllerName: 'Alice',
    tableState: 'WAITING', tableStateText: 'Waiting', seatsInfo: '1/2', seats: [], games: [], isTournament: false,
    rated: false, passworded: false, spectatorsAllowed: true, createTime: Date.now(), skillLevel: 0, ...over,
  }
}

const withTables = (tables: unknown[]) => ({ lobby: { type: 'lobby', tables, users: [], serverMessages: [] } })

describe('LobbyScreen', () => {
  it('shows the brand, the empty tables state and the main navigation', () => {
    show()
    expect(document.querySelector('.lobby-main-heading')?.textContent).toMatch(/XMage\s*Nexus/)
    expect(document.querySelector('nav.lobby-top-nav')).not.toBeNull()
    expect(document.querySelector('.tables-list, .empty-state')).not.toBeNull()
  })

  it('switches between the tables, decks and history tabs', async () => {
    show()
    const nav = document.querySelector<HTMLElement>('nav.lobby-top-nav')!
    const buttons = Array.from(nav.querySelectorAll<HTMLButtonElement>('button.top-nav-btn'))
    const byLabel = (re: RegExp) => buttons.find((b) => re.test(b.title))!
    const tables = byLabel(/mesas|tables/i)
    expect(tables.className).toContain('active')
    await act(async () => { fireEvent.click(byLabel(/mazos|decks/i)) })
    expect(byLabel(/mazos|decks/i).className).toContain('active')
    expect(tables.className).not.toContain('active')
    await act(async () => { fireEvent.click(byLabel(/historial|history/i)) })
    expect(byLabel(/historial|history/i).className).toContain('active')
  })

  it('LBY-28: leaving the decks tab closes the deck editor, so coming back shows my decks', async () => {
    show()
    const nav = document.querySelector<HTMLElement>('nav.lobby-top-nav')!
    const tab = (re: RegExp) => Array.from(nav.querySelectorAll<HTMLButtonElement>('button.top-nav-btn')).find((b) => re.test(b.title))!
    await act(async () => { fireEvent.click(tab(/mazos|decks/i)) })
    const boxes = await screen.findAllByTestId('deckbox-menu', {}, { timeout: 5000 })
    await act(async () => { fireEvent.click(boxes[0].closest('.deck-box')!.querySelector('.deck-box-open')!) })
    await waitFor(() => expect(document.querySelector('.deck-builder')).not.toBeNull(), { timeout: 5000 })

    await act(async () => { fireEvent.click(tab(/mesas|tables/i)) })
    await act(async () => { fireEvent.click(tab(/mazos|decks/i)) })
    expect(document.querySelector('.deck-builder')).toBeNull()
    expect((await screen.findAllByTestId('deckbox-menu', {}, { timeout: 5000 })).length).toBeGreaterThan(0)
  })

  it('LBY-28: the Decks tab itself takes the editor back to my decks', async () => {
    show()
    const nav = document.querySelector<HTMLElement>('nav.lobby-top-nav')!
    const decks = Array.from(nav.querySelectorAll<HTMLButtonElement>('button.top-nav-btn')).find((b) => /mazos|decks/i.test(b.title))!
    await act(async () => { fireEvent.click(decks) })
    const boxes = await screen.findAllByTestId('deckbox-menu', {}, { timeout: 5000 })
    await act(async () => { fireEvent.click(boxes[0].closest('.deck-box')!.querySelector('.deck-box-open')!) })
    await waitFor(() => expect(document.querySelector('.deck-builder')).not.toBeNull(), { timeout: 5000 })

    await act(async () => { fireEvent.click(decks) })
    expect(document.querySelector('.deck-builder')).toBeNull()
    expect((await screen.findAllByTestId('deckbox-menu', {}, { timeout: 5000 })).length).toBeGreaterThan(0)
  })

  it('LBY-24: the header names the XMage server, and its panel also the proxy', () => {
    setState({ conn: { serverHost: 'beta.example.org', port: 17171, username: 'tester', wsHost: 'proxy.example.org', proxyPort: 443 } } as never)
    render(<LobbyScreen />)
    const trigger = screen.getByTestId('conn-info')
    expect(trigger.textContent).toContain('beta.example.org')
    expect(trigger.textContent).not.toContain('proxy.example.org')
    fireEvent.click(trigger)
    expect(screen.getByTestId('conn-panel').textContent).toContain('proxy.example.org:443')
  })

  it('LBY-24: opens the create-table dialog from the Create menu, not from the header', async () => {
    show()
    expect(document.querySelector('.lobby-topstrip [data-testid="create-menu"]')).toBeNull()
    await act(async () => { fireEvent.click(screen.getByTestId('create-menu')) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Nueva mesa/i })) })
    expect(screen.getByRole('heading', { name: /Nueva mesa|Crear Mesa/i })).toBeTruthy()
  })

  it('LBY-4: restores saved table filters and survives corrupted ones', () => {
    localStorage.setItem('lobby_filters', '{not json')
    expect(() => show()).not.toThrow()
    cleanup()
    localStorage.setItem('lobby_filters', JSON.stringify({ format: 'nonsense', unknownKey: 1 }))
    expect(() => show()).not.toThrow()
  })

  it('remembers whether the mobile chat was open', () => {
    show()
    expect(localStorage.getItem('floating_chat_open')).toBe('0')
  })

  it('lists every table with its count in the heading', () => {
    show(withTables([tableOf('t1', 'Alpha night'), tableOf('t2', 'Beta night')]))
    expect(screen.getByText('Alpha night')).toBeTruthy()
    expect(screen.getByText('Beta night')).toBeTruthy()
    expect(document.querySelectorAll('.tables-list .table-card').length).toBe(2)
    expect(document.querySelector('.tables-group-waiting .tables-group-count')?.textContent === '2').toBeTruthy()
  })

  it('does not show the empty state when there are tables', () => {
    show(withTables([tableOf('t1', 'Alpha night')]))
    expect(document.querySelector('.empty-state')).toBeNull()
  })

  it('toggles the compact density and remembers it', async () => {
    show(withTables([tableOf('t1', 'Alpha night')]))
    const toggle = screen.getByTestId('tables-density-toggle')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    await act(async () => { fireEvent.click(toggle) })
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('.tables-list')?.className).toContain('is-compact')
    expect(localStorage.getItem('tables_density')).toBe('compact')
  })

  it('LBY-38: the header counts the friends online and opens and closes their list', async () => {
    show({ lobby: { type: 'lobby', tables: [], users: ['tester', 'Bora', 'Chen'].map(fallbackActionUser), serverMessages: [] } })
    const friends = screen.getByTestId('open-friends')
    const listed = () => Array.from(document.querySelectorAll('.user-list-item .user-name-text')).map((el) => el.textContent)
    expect(friends.textContent).toBe('')

    act(() => { addToPlayerList('friends', 'bora'); addToPlayerList('friends', 'offline_pal') })
    expect(friends.textContent).toBe('1')
    expect(friends.getAttribute('aria-label')).toBe('Amigos conectados: 1')

    await act(async () => { fireEvent.click(friends) })
    expect(listed()).toEqual(['Bora'])
    expect(friends.getAttribute('aria-expanded')).toBe('true')

    await act(async () => { fireEvent.click(friends) })
    expect(document.querySelector('.floating-chat')).toBeNull()
    expect(friends.getAttribute('aria-expanded')).toBe('false')
  })

  it('LBY-38: the chat button and a whisper to a friend open the chat, not the friends list', async () => {
    show({ lobby: { type: 'lobby', tables: [], users: ['tester', 'Bora'].map(fallbackActionUser), serverMessages: [] } })
    act(() => addToPlayerList('friends', 'Bora'))
    const friends = screen.getByTestId('open-friends')
    const chatButton = document.querySelector<HTMLButtonElement>('.mobile-nav-btn:last-child')!
    const chat = () => document.querySelector('.floating-chat .aside-chat-body')

    await act(async () => { fireEvent.click(friends) })
    expect(chat()).toBeNull()
    await act(async () => { fireEvent.click(chatButton) })
    expect(chat()).not.toBeNull()

    await act(async () => { fireEvent.click(friends) })
    await act(async () => { fireEvent.click(document.querySelector('.user-list-item')!) })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Susurro/ })) })
    expect(chat()).not.toBeNull()
    expect(document.querySelector<HTMLInputElement>('.floating-chat input, .floating-chat textarea')?.value).toBe('/w Bora ')
  })

  it('LBY-22: lists waiting tables first, then the ones in progress, both as cards, and leaves the finished ones out', async () => {
    show(withTables([
      tableOf('t1', 'Finished night', { tableState: 'FINISHED' }),
      tableOf('t2', 'Dueling night', { tableState: 'DUELING' }),
      tableOf('t3', 'Waiting night'),
    ]))
    const sections = Array.from(document.querySelectorAll('.tables-group')).map((s) => s.className.match(/tables-group-(\w+)/)![1])
    expect(sections).toEqual(['waiting', 'playing'])
    expect(screen.queryByText('Finished night')).toBeNull()
    expect(document.querySelectorAll('.tables-group .tables-grid .table-card').length).toBe(2)
  })

  it('LBY-23: pressing a table opens its details beside the list, and the X or a second press closes them', async () => {
    show(withTables([tableOf('t1', 'Alpha night'), tableOf('t2', 'Beta night')]))
    const details = () => screen.queryByTestId('table-details')
    const card = (name: string) => screen.getByRole('button', { name })
    expect(details()).toBeNull()

    await act(async () => { fireEvent.click(card('Alpha night')) })
    expect(details()?.getAttribute('aria-label')).toBe('Alpha night')
    await act(async () => { fireEvent.click(card('Beta night')) })
    expect(details()?.getAttribute('aria-label')).toBe('Beta night')
    await act(async () => { fireEvent.click(document.querySelector('.table-details-close')!) })
    expect(details()).toBeNull()

    await act(async () => { fireEvent.click(card('Alpha night')) })
    await act(async () => { fireEvent.click(card('Alpha night')) })
    expect(details()).toBeNull()
  })
})

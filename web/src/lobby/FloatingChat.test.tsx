import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FloatingChat, { type ChatView } from './FloatingChat'
import type { UsersView } from '../net/types'
import { fallbackActionUser } from './lobbyUtils'
import { addToPlayerList, removeFromPlayerList, resetPlayerListsForTest } from './playerLists'

const props = {
  users: [] as UsersView[],
  chatPrefill: '',
  onPrefillUsed: () => {},
  unreadChat: 0,
  onMessageRead: () => {},
  onSelectUser: () => {},
  onOpenRanking: () => {},
  open: true,
  onOpenChange: () => {},
}

function Chat({ users = props.users }: { users?: UsersView[] }) {
  const [view, setView] = useState<ChatView>('chat')
  return <FloatingChat {...props} users={users} view={view} onViewChange={setView} />
}

function stubLocalStorage() {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  })
  return store
}

beforeEach(() => {
  stubLocalStorage()
})

afterEach(() => {
  cleanup()
  resetPlayerListsForTest()
  vi.unstubAllGlobals()
})

describe('FloatingChat drag (C.13 nit: pos stale)', () => {
  it('persiste la gota exacta del drag, no la posición anterior', () => {
    const { container } = render(<Chat />)
    const header = container.querySelector('.floating-chat-header') as HTMLElement
    expect(header).not.toBeNull()
    // jsdom no tiene PointerEvent y fireEvent pierde clientX/Y: despacho manual.
    const dispatchPointer = (type: string, x: number, y: number) => {
      const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & { clientX: number; clientY: number; pointerId: number }
      ev.clientX = x
      ev.clientY = y
      ev.pointerId = 1
      header.dispatchEvent(ev)
    }
    dispatchPointer('pointerdown', 200, 200)
    dispatchPointer('pointermove', 260, 290)
    dispatchPointer('pointerup', 260, 290)
    const raw = (globalThis as any).localStorage.getItem('floating_chat_pos')
    expect(raw).not.toBeNull()
    // jsdom: rect a 0, ventana 1024×768 → gota en (60, 90)
    expect(JSON.parse(raw)).toEqual({ left: 60, top: 90 })
  })
})

describe('FloatingChat player list', () => {
  const names = () => Array.from(document.querySelectorAll('.user-list-item .user-name-text')).map((el) => el.textContent)
  const marked = () => Array.from(document.querySelectorAll('.user-list-item'))
    .filter((el) => el.querySelector('.friend-mark'))
    .map((el) => el.querySelector('.user-name-text')?.textContent)

  it('LBY-37: marks friends, can show only them and follows the list as it changes', () => {
    render(<Chat users={['Alice', 'Bora', 'Chen'].map(fallbackActionUser)} />)
    fireEvent.click(screen.getByRole('tab', { name: '3' }))
    const friendsOnly = screen.getByRole('button', { name: /^Amigos/ })
    expect(marked()).toEqual([])

    fireEvent.click(friendsOnly)
    expect(names()).toEqual([])
    expect(screen.getByText('Aún no tienes a nadie en tu lista de amigos.')).toBeDefined()

    act(() => addToPlayerList('friends', 'offline_pal'))
    expect(screen.getByText('Ninguno de tus amigos está conectado.')).toBeDefined()

    act(() => addToPlayerList('friends', 'BORA'))
    expect(names()).toEqual(['Bora'])
    expect(friendsOnly.textContent).toContain('1')

    fireEvent.click(screen.getByRole('button', { name: /^Todos/ }))
    expect(names()).toEqual(['Alice', 'Bora', 'Chen'])
    expect(marked()).toEqual(['Bora'])

    act(() => removeFromPlayerList('friends', 'bora'))
    expect(marked()).toEqual([])
  })
})

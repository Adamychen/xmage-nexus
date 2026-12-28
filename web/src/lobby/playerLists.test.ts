import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { addToPlayerList, getPlayerLists, removeFromPlayerList, resetPlayerListsForTest, usePlayerLists } from './playerLists'

const FRIENDS = 'xmage_nexus_friends'
const IGNORED = 'xmage_nexus_ignored_users'

beforeEach(() => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => saved.get(k) ?? null,
    setItem: (k: string, v: string) => void saved.set(k, v),
    removeItem: (k: string) => void saved.delete(k),
  })
  resetPlayerListsForTest()
})

afterEach(() => {
  resetPlayerListsForTest()
  vi.unstubAllGlobals()
})

describe('playerLists', () => {
  it('LBY-36: adding a player to one list takes them off the other, whatever the case', () => {
    addToPlayerList('ignored', 'Bora')
    addToPlayerList('friends', 'BORA')
    expect(getPlayerLists()).toEqual({ friends: ['BORA'], ignored: [] })
    addToPlayerList('ignored', 'bora')
    expect(getPlayerLists()).toEqual({ friends: [], ignored: ['bora'] })
  })

  it('LBY-36: a player is listed once and removed whatever the case', () => {
    addToPlayerList('friends', 'Bora')
    addToPlayerList('friends', 'bora')
    expect(getPlayerLists().friends).toEqual(['bora'])
    removeFromPlayerList('friends', 'BORA')
    expect(getPlayerLists().friends).toEqual([])
  })

  it('LBY-36: a name saved in both lists counts as ignored', () => {
    localStorage.setItem(FRIENDS, JSON.stringify(['Bora', 'Chen']))
    localStorage.setItem(IGNORED, JSON.stringify(['bora']))
    expect(getPlayerLists()).toEqual({ friends: ['Chen'], ignored: ['bora'] })
  })

  it('LBY-36: both lists are saved in the browser, and an unreadable one reads as empty', () => {
    addToPlayerList('friends', 'Bora')
    expect(JSON.parse(localStorage.getItem(FRIENDS)!)).toEqual(['Bora'])
    localStorage.setItem(FRIENDS, '{not json')
    localStorage.setItem(IGNORED, '["Dara", 7]')
    expect(getPlayerLists()).toEqual({ friends: [], ignored: ['Dara'] })
  })

  it('LBY-36: the lists still work when the browser refuses to store them', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied') },
      setItem: () => { throw new Error('denied') },
      removeItem: () => { throw new Error('denied') },
    })
    addToPlayerList('friends', 'Bora')
    expect(getPlayerLists().friends).toEqual(['Bora'])
  })

  it('LBY-36: a change in another tab reaches this one', () => {
    const { result } = renderHook(() => usePlayerLists())
    expect(result.current.friends).toEqual([])
    localStorage.setItem(FRIENDS, JSON.stringify(['Bora']))
    act(() => { window.dispatchEvent(new Event('storage')) })
    expect(result.current.friends).toEqual(['Bora'])
  })
})

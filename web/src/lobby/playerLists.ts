import { useSyncExternalStore } from 'react'

export type PlayerList = 'friends' | 'ignored'

export type PlayerLists = Readonly<Record<PlayerList, readonly string[]>>

const STORAGE_KEYS: Record<PlayerList, string> = {
  friends: 'xmage_nexus_friends',
  ignored: 'xmage_nexus_ignored_users',
}

const OTHER_LIST: Record<PlayerList, PlayerList> = { friends: 'ignored', ignored: 'friends' }

const memory: Record<PlayerList, string | null> = { friends: null, ignored: null }

const listeners = new Set<() => void>()

let cache: { friends: string | null; ignored: string | null; lists: PlayerLists } | null = null

function readRaw(list: PlayerList): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS[list]) ?? memory[list]
  } catch {
    return memory[list]
  }
}

function write(list: PlayerList, names: readonly string[]): void {
  const raw = JSON.stringify(names)
  memory[list] = raw
  try {
    localStorage.setItem(STORAGE_KEYS[list], raw)
  } catch {
    // ignore
  }
}

function parse(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((name): name is string => typeof name === 'string') : []
  } catch {
    return []
  }
}

function notify(): void {
  listeners.forEach((listener) => listener())
}

export function listHas(names: readonly string[], username?: string | null): boolean {
  if (!username) return false
  const lower = username.toLowerCase()
  return names.some((name) => name.toLowerCase() === lower)
}

function without(names: readonly string[], username: string): string[] {
  const lower = username.toLowerCase()
  return names.filter((name) => name.toLowerCase() !== lower)
}

/** Both lists as they are saved. A name stored in both counts as ignored only (LBY-36). */
export function getPlayerLists(): PlayerLists {
  const friends = readRaw('friends')
  const ignored = readRaw('ignored')
  if (!cache || cache.friends !== friends || cache.ignored !== ignored) {
    const ignoredNames = parse(ignored)
    cache = {
      friends,
      ignored,
      lists: { friends: parse(friends).filter((name) => !listHas(ignoredNames, name)), ignored: ignoredNames },
    }
  }
  return cache.lists
}

/** Puts a player on one list and takes them off the other. */
export function addToPlayerList(list: PlayerList, username: string): void {
  const lists = getPlayerLists()
  const other = OTHER_LIST[list]
  write(other, without(lists[other], username))
  write(list, [...without(lists[list], username), username])
  notify()
}

export function removeFromPlayerList(list: PlayerList, username: string): void {
  write(list, without(getPlayerLists()[list], username))
  notify()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

export function usePlayerLists(): PlayerLists {
  return useSyncExternalStore(subscribe, getPlayerLists)
}

export function resetPlayerListsForTest(): void {
  for (const list of Object.keys(STORAGE_KEYS) as PlayerList[]) {
    memory[list] = null
    try {
      localStorage.removeItem(STORAGE_KEYS[list])
    } catch {
      // ignore
    }
  }
  notify()
}

import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import SpectatorStagingScreen from './SpectatorStagingScreen'
import PlayerProfileModal from './PlayerProfileModal'
import AvatarImage from './AvatarImage'
import PlayerInfoBar from '../game/PlayerInfoBar'
import { setState } from '../state/store'
import { makePlayer } from '../__fixtures__/gameViews'
import type { TableView, UsersView } from '../net/types'

vi.mock('./ChatBox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./ChatBox')>()),
  default: () => null,
}))

const SEATS = ['Ana', 'Bea', 'Cid', 'Dani']
/** The pictures the proxy reports. Dani plays on the desktop client, so the proxy knows nothing. */
const CHOSEN: Record<string, number> = { Ana: 12, Bea: 24, Cid: 1004 }

/** What two browsers had stored before the rule, each from its own earlier games. */
const MEMORY_KEY = 'xmage_nexus_avatar_cache'
const stored = new Map<string, string>()
const MEMORY_OF_ANA = { ana: 12, bea: 10, cid: 10, dani: 19 }
const MEMORY_OF_BEA = { ana: 30, bea: 24, dani: 10 }

const user = (userName: string): UsersView => ({
  userName,
  flagName: 'world.png',
  matchHistory: '',
  matchQuitRatio: 0,
  tourneyHistory: '',
  tourneyQuitRatio: 0,
  infoGames: '',
  infoPing: '',
  generalRating: 1500,
  constructedRating: 1500,
  limitedRating: 1500,
  ...(CHOSEN[userName] ? { avatarId: CHOSEN[userName] } : null),
})

const USERS = SEATS.map(user)

const TABLE: TableView = {
  tableId: 'pod',
  tableName: 'Pod',
  controllerName: 'Ana',
  gameType: 'Commander Free For All',
  deckType: 'Variant Magic - Commander',
  additionalInfoShort: '',
  additionalInfoFull: '',
  createTime: 0,
  tableState: 'WAITING',
  skillLevel: 'CASUAL',
  tableStateText: '',
  seatsInfo: '4/4',
  isTournament: false,
  seats: SEATS.map((playerName, seatIndex) => ({ playerName, seatIndex, playerType: 'HUMAN' })),
  games: [],
  quitRatio: '0%',
  minimumRating: '0',
  limited: false,
  rated: false,
  passworded: false,
  spectatorsAllowed: true,
}

function picturesIn(container: HTMLElement): Record<string, string | null> {
  const out: Record<string, string | null> = {}
  container.querySelectorAll<HTMLImageElement>('img.avatar-image').forEach((img) => {
    out[img.alt] = img.getAttribute('src')
  })
  return out
}

function viewer(name: string, memory: Record<string, number>, users = USERS) {
  cleanup()
  stored.clear()
  stored.set(MEMORY_KEY, JSON.stringify(memory))
  setState({
    phase: 'staging',
    stagingTableId: TABLE.tableId,
    conn: { wsHost: 'x', proxyPort: 1, serverHost: 'x', port: 1, username: name, password: '', avatarId: CHOSEN[name] },
    lobby: {
      type: 'lobby', roomId: 'room', tables: [TABLE], serverMessages: [],
      users: { numberActiveGames: 0, numberGameThreads: 0, numberMaxGames: 0, usersView: users },
    },
  })
}

const waitingRoom = () => picturesIn(render(<SpectatorStagingScreen mode="player" />).container)

/** The seats of a game as the proxy hands them over. */
const gameSeats = () => picturesIn(render(
  <>
    {SEATS.map((name) => (
      <PlayerInfoBar
        key={name}
        side="opp"
        player={makePlayer({ playerId: name, name, isHuman: true, userData: { avatarId: CHOSEN[name] ?? 19 } })}
      />
    ))}
  </>,
).container)

describe('APR-7: everybody sees the picture each player chose', () => {
  beforeEach(() => {
    stored.clear()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => { stored.set(k, v) },
      removeItem: (k: string) => { stored.delete(k) },
    })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    setState({ conn: null, stagingTableId: null, lobby: null, phase: 'idle' })
  })

  it('APR-7: two viewers with different memories see the same four players in the waiting room', () => {
    viewer('Ana', MEMORY_OF_ANA)
    const seenByAna = waitingRoom()
    viewer('Bea', MEMORY_OF_BEA)
    const seenByBea = waitingRoom()

    expect(Object.keys(seenByAna).sort()).toEqual(SEATS)
    expect(seenByBea).toEqual(seenByAna)
    expect(seenByAna.Ana).toBe('/avatars/12.jpg')
    expect(seenByAna.Bea).toBe('/avatars/24.jpg')
    expect(seenByAna.Cid).toBe('/avatars/special/4.gif')
  })

  it('APR-7: and the same four in the game, where the view says the real one', () => {
    viewer('Ana', MEMORY_OF_ANA)
    const seenByAna = gameSeats()
    viewer('Bea', MEMORY_OF_BEA)
    const seenByBea = gameSeats()

    expect(seenByBea).toEqual(seenByAna)
    expect(seenByAna).toEqual({
      Ana: '/avatars/12.jpg', Bea: '/avatars/24.jpg', Cid: '/avatars/special/4.gif', Dani: '/avatars/19.jpg',
    })
  })

  it('APR-7: an older proxy reports no pictures, and the viewers still agree on the others', () => {
    const unreported = USERS.map((u) => ({ ...u, avatarId: undefined }))
    viewer('Ana', MEMORY_OF_ANA, unreported)
    const seenByAna = waitingRoom()
    viewer('Bea', MEMORY_OF_BEA, unreported)
    const seenByBea = waitingRoom()

    expect(seenByAna.Ana).toBe('/avatars/12.jpg')
    expect({ Cid: seenByBea.Cid, Dani: seenByBea.Dani }).toEqual({ Cid: seenByAna.Cid, Dani: seenByAna.Dani })
  })

  it('APR-7: opening a profile changes nothing of how that player is drawn', () => {
    viewer('Ana', {})
    const before = waitingRoom().Dani
    cleanup()
    const profile = picturesIn(render(
      <PlayerProfileModal users={USERS} currentUsername="Ana" targetUsername="Dani" onClose={() => {}} />,
    ).container).Dani
    cleanup()

    expect(profile).toBe(before)
    expect(waitingRoom().Dani).toBe(before)
  })

  it('APR-7: drawing a picture stores nothing in the browser', () => {
    viewer('Ana', {})
    stored.clear()
    render(<AvatarImage avatarId={15} username="Dani" />)
    expect([...stored.keys()]).toEqual([])
  })

  it('APR-7: I see my own choice even when nobody reports it', () => {
    viewer('Cid', {})
    const { container } = render(<AvatarImage username="cid" />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/avatars/special/4.gif')
  })

  it('APR-7: a new picture is drawn after one that failed to load', () => {
    const { container, rerender } = render(<AvatarImage avatarId={1999} username="Dani" />)
    container.querySelector('img')!.dispatchEvent(new Event('error'))
    rerender(<AvatarImage avatarId={15} username="Dani" />)
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/avatars/15.jpg')
  })
})

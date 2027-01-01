import type { PlayerView } from '../net/types'
import { commandItems, type CommandEntry } from './commandItems'
import { dungeonProgressKey, dungeonRoot, findDungeonGraph, pathToRoom, type DungeonGraph } from './dungeons'
import { speedLevelKey } from './speed'
import { dungeonOf } from '../board/commandObjectsFx'

export const RING_MAX_LEVEL = 4
export const SPEED_MAX = 4

const KNOWN_DUNGEONS = ['undercity', 'dungeon of the mad mage', 'lost mine of phandelver', 'tomb of annihilation']

export interface RingState {
  level: number
  bearerName?: string
  player: PlayerView
}

export interface DungeonState {
  name: string
  player: PlayerView
  graph: DungeonGraph | null
  visited: string[]
  current: string | null
  depth: number | null
  depthCount: number | null
}

export function findRingBearer(player: PlayerView): string | undefined {
  for (const perm of Object.values(player.battlefield ?? {})) {
    if ((perm.cardIcons ?? []).some((icon) => icon.cardIconType === 'RINGBEARER')) {
      return perm.displayName || perm.name || 'Creature'
    }
  }
  return undefined
}

export function ringStateOf(player: PlayerView): RingState | null {
  const helpers: (CommandEntry | null | undefined)[] = Object.values(player.helperCards ?? {})
  const ring = [...commandItems(player), ...helpers].find((c) => /^the ring\b/i.test(String(c?.name ?? '').trim()) || /^the ring\b/i.test(String(c?.displayName ?? '').trim()))
  if (!ring) return null
  const level = Math.min(RING_MAX_LEVEL, Math.max(1, (ring.rules ?? []).length))
  return { level, bearerName: findRingBearer(player), player }
}

export function dungeonStateOf(
  player: PlayerView,
  gameId: string | null | undefined,
  progress: Record<string, string[]>,
): DungeonState | null {
  const item = commandItems(player).find((c) => {
    const n = String(c?.name ?? '').toLowerCase()
    const types = Array.isArray(c?.cardTypes) ? c.cardTypes.map((t) => String(t).toLowerCase()) : []
    return types.includes('dungeon') || KNOWN_DUNGEONS.some((k) => n.includes(k))
  })
  if (!item?.name) return null
  const graph = findDungeonGraph(item.name)
  if (!graph) return { name: item.name, player, graph: null, visited: [], current: null, depth: null, depthCount: null }
  const root = dungeonRoot(graph)
  const room = dungeonOf(player)?.room
  const tracked = gameId ? progress[dungeonProgressKey(gameId, player.name, graph.id)] : undefined
  const visited =
    tracked && tracked.length > 0
      ? tracked
      : room
        ? pathToRoom(graph, room) ?? (root ? [root] : [])
        : root
          ? [root]
          : []
  const current = visited[visited.length - 1] ?? null
  const at = current ? graph.depths.findIndex((rooms) => rooms.some((r) => r.name === current)) : -1
  return {
    name: item.name,
    player,
    graph,
    visited,
    current,
    depth: at >= 0 ? at + 1 : null,
    depthCount: graph.depths.length,
  }
}

/**
 * Whether a player has speed, and which one. The view only says that they have it: the 1-4 level
 * comes from the server's chat (`sniffSpeedLevel`), so it stays undefined until the engine says it.
 */
export function speedLevelOf(player: PlayerView, gameId: string | null | undefined, levels: Record<string, number>): { level?: number } | null {
  const counter = (player.counters ?? []).find((c) => c.name.toLowerCase().includes('speed') && c.count > 0)
  const designation = (player.designationNames ?? []).find((d) => d.toLowerCase().includes('speed'))
  if (!counter && !designation) return null
  const written = Number(/\d+/.exec(designation ?? '')?.[0])
  const level = (gameId ? levels[speedLevelKey(gameId, player.name)] : undefined) ?? counter?.count ?? (written > 0 ? written : undefined)
  return level == null ? {} : { level: Math.min(SPEED_MAX, level) }
}

export function hasCityBlessing(player: PlayerView): boolean {
  return (player.designationNames ?? []).some((d) => d.toLowerCase().includes('blessing'))
}

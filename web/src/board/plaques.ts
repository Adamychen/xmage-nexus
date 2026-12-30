import type { CardView, GameView, PlayerView } from '../net/types'
import type { IconName } from '../ui/Icon'
import { stripTags } from '../utils/textRefs'
import { commandItems } from '../game/commandItems'
import { dungeonStateOf, findRingBearer, hasCityBlessing, ringStateOf, speedLevelOf, SPEED_MAX, type DungeonState } from '../game/mechanicsState'
import { parseCommandList } from './CommandZone'
import { dungeonOf } from './commandObjectsFx'
import { dayNightStateOf } from './dayNight'
import { spectatorHomeSeat } from './boardShared'

export type PlaqueKind =
  | 'emblem' | 'ring' | 'speed' | 'blessing' | 'daynight' | 'monarch' | 'initiative' | 'dungeon' | 'plane' | 'designation'

export interface Plaque {
  key: string
  kind: PlaqueKind
  /** BRD-78: emblems and the Ring are shields; everything else is a rectangle. */
  shape: 'shield' | 'plate'
  /** The command-zone objects behind the plaque; several when equal emblems share one. */
  ids: string[]
  /** The object's own name; empty for the mechanics the client names in the player's language. */
  name: string
  art: CardView
  icon: IconName
  /** How many equal emblems it stands for. */
  count: number
  /** The Ring's level or the speed; undefined when there is none or the engine never said it. */
  level?: number
  night?: boolean
  bearer?: string
  /** The engine's own rules text, without tags. */
  rules: string[]
  dungeon?: DungeonState
}

export interface PlaqueSource {
  player: PlayerView
  game: GameView | null | undefined
  gameId: string | null | undefined
  speedLevels: Record<string, number>
  dungeonProgress: Record<string, string[]>
  helperEmblems?: Record<string, CardView>
}

/** Scryfall numbers its token faces apart from the cards, in sets written in lower case. */
function tokenArt(name: string, set: string, number: string, back = false): CardView {
  return { name, displayName: name, manaValue: 0, expansionSetCode: set, cardNumber: number, ...(back ? { isBackFace: true } : null) } as CardView
}

/** Where an effect finds a plaque: a mechanic by its kind on that player's board. */
export function plaqueSelector(playerId: string, kind: PlaqueKind): string {
  return `[data-player-id="${playerId}"] [data-plaque="${kind}"]`
}

const cleanRules = (rules: readonly unknown[] | null | undefined): string[] =>
  (rules ?? []).filter((r): r is string => typeof r === 'string').map((r) => stripTags(r).trim()).filter(Boolean)

/** BRD-78: what belongs to the whole table is drawn once, on the seat of whoever is looking. */
export function tableSeatId(game: GameView | null | undefined): string | undefined {
  const players = game?.players ?? []
  return (players.find((p) => p.controlled) ?? spectatorHomeSeat(players))?.playerId
}

const DESIGNATIONS_WITH_THEIR_OWN_PLAQUE = /speed|blessing|monarch|initiative|\bday\b|\bnight\b/i

function emblemPlaques(cards: readonly { id: string; card: CardView }[]): Plaque[] {
  const byText = new Map<string, Plaque>()
  for (const { id, card } of cards) {
    const name = card.displayName || card.name || ''
    const rules = cleanRules(card.rules)
    const key = `emblem:${name}:${rules.join('|')}`
    const same = byText.get(key)
    if (same) {
      same.ids.push(id)
      same.count++
    } else {
      byText.set(key, { key, kind: 'emblem', shape: 'shield', ids: [id], name, art: card, icon: 'sparkles', count: 1, rules })
    }
  }
  return [...byText.values()]
}

/** BRD-78: every plaque of one player's column, in the order they are drawn. */
export function plaquesOf({ player, game, gameId, speedLevels, dungeonProgress, helperEmblems }: PlaqueSource): Plaque[] {
  const forTheTable = game ? tableSeatId(game) === player.playerId : !!player.controlled
  const objects = parseCommandList(player.commandList, { ...(player.helperCards ?? {}), ...(helperEmblems ?? {}) })
  const out: Plaque[] = []
  const plate = (kind: PlaqueKind, art: CardView, icon: IconName, rest: Partial<Plaque> = {}) =>
    out.push({ key: kind, kind, shape: 'plate', ids: [], name: '', art, icon, count: 1, rules: [], ...rest })

  if (forTheTable) {
    for (const { id, card } of objects.filter((o) => o.isPlane)) {
      const name = (card.displayName || card.name || '').replace(/^plane\s*-\s*/i, '')
      plate('plane', card, 'globe', { key: `plane:${id}`, ids: [id], name, rules: cleanRules(card.rules) })
    }
  }

  out.push(...emblemPlaques(objects.filter((o) => o.isEmblem)))

  const ring = ringStateOf(player)
  if (ring) {
    plate('ring', tokenArt('The Ring', 'tltr', 'H13'), 'target', { shape: 'shield', level: ring.level, bearer: findRingBearer(player) })
  }

  const speed = speedLevelOf(player, gameId, speedLevels)
  if (speed) {
    const max = speed.level != null && speed.level >= SPEED_MAX
    plate('speed', tokenArt(max ? 'Max Speed' : 'Start Your Engines!', 'tdft', '14', max), 'gauge', { level: speed.level })
  }

  if (hasCityBlessing(player)) plate('blessing', tokenArt("City's Blessing", 'trix', '6'), 'landmark')

  const dayNight = forTheTable ? dayNightStateOf(game) : null
  if (dayNight) {
    const { isNight, hint } = dayNight
    plate('daynight', tokenArt(isNight ? 'Night' : 'Day', 'tvow', '21', isNight), isNight ? 'moon' : 'sun', { night: isNight, rules: [hint] })
  }

  if (player.monarch) plate('monarch', tokenArt('The Monarch', 'tcmr', '14'), 'crown')
  if (player.initiative) plate('initiative', tokenArt('The Initiative', 'tclb', '20', true), 'swords')

  const dungeon = dungeonStateOf(player, gameId, dungeonProgress)
  if (dungeon) {
    const id = dungeonOf(player)?.id
    const card = commandItems(player).find((c) => c?.name === dungeon.name) as CardView | undefined
    plate('dungeon', card ?? tokenArt(dungeon.name, '', ''), 'book', { ids: id ? [id] : [], name: dungeon.name, dungeon })
  }

  for (const name of new Set(player.designationNames ?? [])) {
    if (DESIGNATIONS_WITH_THEIR_OWN_PLAQUE.test(name)) continue
    const story = /story/i.test(name)
    const art = story ? tokenArt(name, 'thob', '14') : ({ name, displayName: name, manaValue: 0 } as CardView)
    plate('designation', art, story ? 'bookOpen' : 'star', { key: `designation:${name}`, name })
  }
  return out
}

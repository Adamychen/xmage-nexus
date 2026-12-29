import { describe, expect, it } from 'vitest'
import type { CardView, GameView, PlayerView } from '../net/types'
import { cardKey, peekImageUrl } from '../cards/cardImages'
import '../cards/tokenTable'
import { findRingBearer } from '../game/mechanicsState'
import { makePermanent } from '../__fixtures__/gameViews'
import dayNightFrame from '../../fixtures/recorded/day-night.json'
import dungeonFrame from '../../fixtures/recorded/dungeon.json'
import emblemFrame from '../../fixtures/recorded/emblem.json'
import initiativeFrame from '../../fixtures/recorded/initiative.json'
import monarchFrame from '../../fixtures/recorded/monarch.json'
import theRingFrame from '../../fixtures/recorded/the-ring.json'
import { plaquesOf, type Plaque } from './plaques'

const player = (over: Record<string, unknown> = {}): PlayerView => ({ playerId: 'p1', name: 'Alice', controlled: true, life: 20, ...over }) as unknown as PlayerView
const table = (...players: PlayerView[]): GameView => ({ players }) as unknown as GameView

function read(p: PlayerView, over: { game?: GameView; speedLevels?: Record<string, number>; helperEmblems?: Record<string, CardView> } = {}): Plaque[] {
  return plaquesOf({ player: p, game: over.game ?? table(p), gameId: 'g', speedLevels: over.speedLevels ?? {}, dungeonProgress: {}, helperEmblems: over.helperEmblems })
}

function recorded(frame: unknown): Plaque[][] {
  const { gameView } = frame as { gameView: GameView }
  return (gameView.players ?? []).map((p) =>
    plaquesOf({ player: p, game: gameView, gameId: 'g', speedLevels: {}, dungeonProgress: {}, helperEmblems: p.controlled ? (gameView.myHelperEmblems as Record<string, CardView>) : undefined }))
}

const kinds = (plaques: Plaque[]) => plaques.map((p) => p.kind)
const emblem = (id: string, name: string, rule: string) => ({ id, name, mageObjectType: 'EMBLEM', rules: [rule] })
const night = { d: { id: 'd', name: 'Helper Emblem', manaValue: 0, rules: ['Day or night.', "It's currently night, active player has cast 0 spells this turn."] } } as unknown as Record<string, CardView>

describe('plaquesOf', () => {
  it('BRD-78: a player with nothing in play has no plaques, whatever helper emblems the engine sends', () => {
    expect(read(player())).toEqual([])
    const { gameView } = monarchFrame as unknown as { gameView: GameView }
    const other = (gameView.players ?? []).find((p) => !p.controlled)!
    expect(plaquesOf({ player: other, game: gameView, gameId: 'g', speedLevels: {}, dungeonProgress: {} })).toEqual([])
  })

  it('BRD-78: only planeswalker emblems and the Ring are shields', () => {
    const plaques = read(player({
      monarch: true,
      initiative: true,
      designationNames: ["City's Blessing", 'Speed', 'Enduring Story'],
      commandList: [
        { id: 'r', name: 'The Ring', rules: ['One', 'Two'] },
        emblem('e', 'Emblem - Elspeth', 'Creatures you control have flying.'),
        { id: 'u', name: 'Undercity', cardTypes: ['Dungeon'], currentRoom: 'Forge' },
        { id: 'pl', name: 'Plane - Akoum', expansionSetCode: 'PCA', rules: ['Chaos.'] },
      ],
    }), { game: { ...table(player()), myHelperEmblems: night } as GameView })
    expect(plaques.map((p) => [p.kind, p.shape])).toEqual([
      ['emblem', 'shield'], ['ring', 'shield'], ['speed', 'plate'], ['blessing', 'plate'], ['daynight', 'plate'],
      ['monarch', 'plate'], ['initiative', 'plate'], ['dungeon', 'plate'], ['plane', 'plate'], ['designation', 'plate'],
    ])
  })

  it('CRD-19: every mechanic that is always the same has its art before anything is asked', () => {
    const dungeon = (name: string, set: string) => ({ id: name, name, cardTypes: ['Dungeon'], expansionSetCode: set })
    const everything = (day: string, speed: number) => ['Lost Mine of Phandelver', 'Tomb of Annihilation', 'Dungeon of the Mad Mage', 'Undercity'].flatMap((name) => {
      const p = player({
        monarch: true, initiative: true, designationNames: ["City's Blessing", 'Speed', 'Enduring Story'],
        commandList: [{ id: 'r', name: 'The Ring', rules: ['One'] }, dungeon(name, name === 'Undercity' ? 'CLB' : 'AFR')],
      })
      return read(p, { game: { ...table(p), myHelperEmblems: { d: { ...night.d, rules: [`It's currently ${day}`] } } } as GameView, speedLevels: { 'g‖alice': speed } })
    })
    const plaques = [...everything('day', 1), ...everything('night', 4)]
    expect(new Set(kinds(plaques))).toEqual(new Set(['ring', 'speed', 'blessing', 'daynight', 'monarch', 'initiative', 'dungeon', 'designation']))
    expect(plaques.filter((p) => !peekImageUrl(cardKey(p.art))).map((p) => `${p.kind} ${p.art.name}`)).toEqual([])
  })

  it('BRD-78: equal emblems share one plaque with their count, different ones do not', () => {
    const plaques = read(player({ commandList: [emblem('a', 'Emblem - Chandra', 'Deal 1.'), emblem('b', 'Emblem - Chandra', 'Deal 1.'), emblem('c', 'Emblem - Chandra', 'Deal 5.')] }))
    expect(plaques.map((p) => [p.ids, p.count])).toEqual([[['a', 'b'], 2], [['c'], 1]])
  })

  it('BRD-78: the Ring shows its level and knows its bearer', () => {
    const mine = recorded(theRingFrame).find((plaques) => plaques.length > 0)!
    expect(mine).toMatchObject([{ kind: 'ring', level: 3, bearer: 'Uruk-hai Berserker' }])
    expect(findRingBearer(player())).toBeUndefined()
  })

  it('BRD-78: speed shows the level the chat gave, and no number while it is unknown', () => {
    const racer = player({ designationNames: ['Speed'] })
    expect(read(racer)[0]).toMatchObject({ kind: 'speed', level: undefined })
    expect(read(racer, { speedLevels: { 'g‖alice': 3 } })[0]).toMatchObject({ kind: 'speed', level: 3 })
    expect(read(player({ counters: [{ name: 'speed', count: 2 }] }))[0]).toMatchObject({ kind: 'speed', level: 2 })
  })

  it('BRD-78: day and night have the art of their token and are drawn once, on the seat of who looks', () => {
    const me = player()
    const rival = player({ playerId: 'p2', name: 'Bob', controlled: false })
    const game = { ...table(rival, me), myHelperEmblems: night } as GameView
    const [plaque] = read(me, { game })
    expect(plaque).toMatchObject({ kind: 'daynight', night: true })
    expect(cardKey(plaque.art)).toBe('tvow/21#back')
    expect(read(rival, { game })).toEqual([])
    expect(recorded(dayNightFrame).flat()).toMatchObject([{ kind: 'daynight', night: true }])
  })

  it('BRD-78: a designation named Day or Night without the engine saying which it is draws nothing', () => {
    expect(read(player({ designationNames: ['Night', 'Day'] }))).toEqual([])
  })

  it('BRD-78: a spectator sees day, night and the plane too, on one seat', () => {
    const plane = { id: 'pl', name: 'Plane - Akoum', expansionSetCode: 'PCA', rules: [] }
    const beast = makePermanent({ id: 'b', name: 'Reckless Stormseeker', rules: ["It's currently day, active player has cast 1 spells this turn."] })
    const a = player({ playerId: 'a', name: 'A', controlled: false, commandList: [plane], battlefield: { b: beast } })
    const b = player({ playerId: 'b', name: 'B', controlled: false, commandList: [plane] })
    const game = table(a, b)
    expect([a, b].map((p) => kinds(read(p, { game })))).toEqual([[], ['daynight', 'plane']])
  })

  it('BRD-78: the dungeon knows the room the engine says it is in', () => {
    const mine = recorded(dungeonFrame).find((plaques) => plaques.length > 0)!
    expect(mine).toMatchObject([{ kind: 'dungeon', name: 'Lost Mine of Phandelver', dungeon: { current: 'Goblin Lair', depth: 2 } }])
    expect(kinds(recorded(initiativeFrame).flat())).toEqual(['initiative', 'dungeon'])
  })

  it('BRD-78: recorded emblems and the monarch land on their holder alone', () => {
    expect(recorded(emblemFrame).map(kinds)).toEqual([[], ['emblem']])
    expect(recorded(monarchFrame).map(kinds)).toEqual([[], ['monarch']])
  })

  it('BRD-78: each mechanic asks for the token Scryfall has for it', () => {
    const keys = Object.fromEntries(read(player({ monarch: true, initiative: true, designationNames: ["City's Blessing", 'Speed'], commandList: [{ id: 'r', name: 'The Ring', rules: ['One'] }] }), { speedLevels: { 'g‖alice': 4 } }).map((p) => [p.kind, cardKey(p.art)]))
    expect(keys).toEqual({ ring: 'tltr/H13', speed: 'tdft/14#back', blessing: 'trix/6', monarch: 'tcmr/14', initiative: 'tclb/20#back' })
  })
})

import { describe, expect, it } from 'vitest'
import { gameViewFromAndValidate } from './schema'
import { cardShapesGameView, CARD_SHAPES_GAME_ID, CARD_SHAPES_PLAYERS, RECORDED_SHAPES } from '../src/__fixtures__/cardShapes'
import { buildGalleryEntries } from '../src/dev/galleryFixtures'
import type { CardView, PermanentView } from '../src/net/types'

type Wire = Record<string, unknown>

const game = cardShapesGameView('Dario')
const board = (playerId: string): PermanentView[] => Object.values(game.players!.find((p) => p.playerId === playerId)!.battlefield ?? {})
const mine = board(CARD_SHAPES_PLAYERS.me)
const theirs = board(CARD_SHAPES_PLAYERS.rival)
const one = (list: PermanentView[], pick: (p: PermanentView) => boolean): PermanentView => {
  const found = list.filter(pick)
  expect(found).toHaveLength(1)
  return found[0]
}
const isLand = (p: PermanentView) => (p.cardTypes ?? []).includes('LAND')

/** What seating a permanent changes; all the rest is the server's. */
const SEATING = ['tapped', 'summoningSickness', 'controlled', 'controllerId', 'controllerName', 'nameController']
const without = (perm: PermanentView, keys: string[]): Wire => Object.fromEntries(Object.entries(perm).filter(([k]) => !keys.includes(k)))

describe('Card shapes table', () => {
  it('TST-10: is a valid game view for the wire contract, with every id once', () => {
    expect(gameViewFromAndValidate({ gameView: game }).errors ?? []).toEqual([])
    const ids = [...mine, ...theirs].map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('TST-10: the gallery has the table under its own entry', () => {
    const entry = buildGalleryEntries().find((e) => e.id === 'board:card-shapes')
    expect(entry?.gameId).toBe(CARD_SHAPES_GAME_ID)
    expect(entry?.game).toEqual(cardShapesGameView())
  })

  it('TST-10: the shapes with a recording are the recorded permanents, field by field', () => {
    for (const [shape, recorded] of Object.entries(RECORDED_SHAPES)) {
      const source = recorded()
      const shown = one(mine, (p) => p.id === source.id)
      const changed = shape === 'classLevel' ? [...SEATING, 'rules', 'cardIcons'] : SEATING
      expect(without(shown, changed), shape).toEqual(without(source, changed))
    }
  })

  it('TST-10: the shapes written from the Java carry the fields a recorded permanent has, no more and no fewer', () => {
    const fields = Object.keys(RECORDED_SHAPES.transformed()).sort()
    for (const name of ['Walk-In Closet', 'Kenzo the Hardhearted']) {
      const shown = one(mine, (p) => p.name === name)
      expect(Object.keys(shown).sort(), name).toEqual(fields)
      expect(Object.keys(shown.original!).sort(), `${name}, original`).toEqual(Object.keys(RECORDED_SHAPES.transformed().original!).sort())
    }
  })

  it('TST-10: a Class on level 2 of 3, told by the hint and the icon as the server does', () => {
    const card = one(mine, (p) => (p.subTypes as string[]).includes('CLASS'))
    expect(card.rules).toContain('Class level: 2')
    expect(card.cardIcons).toEqual([{ cardIconType: 'ABILITY_CLASS_LEVEL', text: '2', hint: 'Current class level: 2' }])
    expect(card.rules!.filter((r) => /: Level \d$/.test(r))).toEqual(['{2}{U}: Level 2', '{4}{U}: Level 3'])
    const recorded = RECORDED_SHAPES.classLevel()
    expect(card.rules!.map((r) => r.replace('level: 2', 'level: 3'))).toEqual(recorded.rules)
  })

  it('TST-10: a Room with the left door unlocked and the right one locked', () => {
    const card = one(mine, (p) => (p.subTypes as string[]).includes('ROOM'))
    expect(card.name).toBe('Walk-In Closet')
    expect(card.manaCostLeftStr).toEqual(['{2}', '{G}'])
    expect(card.rules!.filter((r) => /Unlock the (left|right) half/.test(r))).toHaveLength(1)
    expect(card.rules!.some((r) => r.startsWith('{3}{G}{G}: Unlock the right half.'))).toBe(true)
    // On the battlefield the server does not call it a split card; both halves are in the original.
    expect(card.isSplitCard).toBe(false)
    expect(card.original).toMatchObject({ isSplitCard: true, leftSplitName: 'Walk-In Closet', rightSplitName: 'Forgotten Cellar' })
  })

  it('TST-10: a face-down card of yours has its hidden face, a rival\'s names nothing', () => {
    const own = one(mine, (p) => p.faceDown === true)
    expect(own.disguised).toBe(true)
    expect(own.secondCardFace?.name).toBe('Unyielding Gatekeeper')

    const across = one(theirs, (p) => p.faceDown === true)
    expect(across.manifested).toBe(true)
    expect([across.secondCardFace, across.original]).toEqual([null, null])
    const names = [across.name, across.displayName, across.displayFullName, across.alternateName, across.imageFileName]
    expect(new Set(names)).toEqual(new Set(['Manifest']))
    expect(JSON.stringify(across)).not.toMatch(/Gatekeeper|MKM|Disguise/)
  })

  it('TST-10: a mutated creature is a pile of its two cards', () => {
    for (const list of [mine, theirs]) {
      const card = one(list, (p) => p.mutated === true)
      expect(Object.values(card.mutateView!.cards).map((c) => (c as CardView).name).sort()).toEqual(['Elvish Mystic', 'Gemrazer'])
      expect(Object.keys(card.mutateView!.cards)).toContain(card.id)
    }
  })

  it('TST-10: a transformed double-faced card shows its back and carries its front', () => {
    for (const list of [mine, theirs]) {
      const card = one(list, (p) => p.transformed === true)
      expect([card.name, card.secondCardFace?.name]).toEqual(['Insectile Aberration', 'Delver of Secrets'])
    }
  })

  it('TST-10: a flip card is flipped, with the flipped half over the printed base', () => {
    for (const list of [mine, theirs]) {
      const card = one(list, (p) => p.flipped === true)
      expect(card.flipCard).toBe(true)
      expect([card.name, card.power, card.toughness]).toEqual(['Kenzo the Hardhearted', '3', '4'])
      expect(card.originalPower).toMatchObject({ baseValue: 1, modifiedBaseValue: 3 })
    }
  })

  it('TST-10: one creature is phased out', () => {
    expect(one(mine, (p) => p.phasedIn === false).name).toBe('Runeclaw Bear')
  })

  it('TST-10: the rival\'s creatures are tapped, and no rival card carries its original', () => {
    const shapes = theirs.filter((p) => !isLand(p) && !p.faceDown)
    expect(shapes).toHaveLength(3)
    expect(shapes.every((p) => p.tapped)).toBe(true)
    expect(theirs.map((p) => p.original)).toEqual(theirs.map(() => null))
  })
})

// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CardView, GameView, PlayerView } from '../net/types'
import { cardKey, resetCardImageCache } from './cardImages'
import './tokenTable'
import { rememberPrints, resetSeenPrints } from './seenPrints'

const RECORDED = fileURLToPath(new URL('../../fixtures/recorded/', import.meta.url))

/** A command-zone object exactly as the engine sent it in a recorded game. */
function recorded(mechanic: string, name: string): CardView {
  const frame = JSON.parse(readFileSync(join(RECORDED, `${mechanic}.json`), 'utf8'))
  const found: CardView[] = []
  const walk = (node: unknown, key: string) => {
    if (!node || typeof node !== 'object') return
    if (key === 'commandList') found.push(...(Object.values(node) as CardView[]))
    for (const [k, value] of Object.entries(node)) walk(value, k)
  }
  walk(frame, '')
  const hit = found.find((card) => card.name === name)
  if (!hit) throw new Error(`${name} is not in the command list of ${mechanic}.json`)
  return hit
}

/** The same object as the source of an ability on the stack: the engine overwrites its type there (StackAbilityView). */
function abilityOf(source: CardView, sourceType = 'ABILITY_STACK_FROM_TOKEN'): CardView {
  return {
    id: 'ability-1', name: 'Ability', mageObjectType: sourceType, cardNumber: '0', expansionSetCode: '',
    sourceCard: { ...source, displayName: source.name, mageObjectType: sourceType },
  } as unknown as CardView
}

const view = (fields: Record<string, unknown>) => ({ id: 'object-1', imageFileName: '', imageNumber: 0, ...fields }) as unknown as CardView

describe('art of emblems, planes and dungeons', () => {
  beforeEach(() => {
    resetCardImageCache()
    resetSeenPrints()
  })

  it.each([
    ['emblem', 'Emblem Gideon', 'takh/25'],
    ['dungeon', 'Lost Mine of Phandelver', 'tafr/21'],
    ['initiative', 'Undercity', 'tclb/20'],
    ['the-ring', 'The Ring', 'tltr/H13'],
  ])('CRD-16: a recorded %s frame draws %s as the printing the engine chose', (mechanic, name, key) => {
    const card = recorded(mechanic, name)
    expect(cardKey(card)).toBe(key)
    expect(cardKey(abilityOf(card))).toBe(key)
  })

  it('CRD-16: a plane is drawn as its Planechase card', () => {
    const plane = view({ name: 'Plane - Bant', expansionSetCode: 'PCA' })
    expect(cardKey(plane)).toBe('opca/15')
    expect(cardKey(abilityOf(plane))).toBe('opca/15')
  })

  it('CRD-16: two emblems of one name in a set are told apart by the image number', () => {
    const chandra = (imageNumber: number) => view({ name: 'Emblem Chandra', expansionSetCode: 'CMM', cardNumber: '', imageNumber })
    expect(cardKey(chandra(1))).toBe('tcmm/78')
    expect(cardKey(chandra(2))).toBe('tcmm/79')
  })

  it('CRD-16: an emblem made from a card keeps the art of that card', () => {
    const omniscience = view({ id: 'emblem-of-card', name: 'Omniscience', expansionSetCode: 'M19', cardNumber: '65' })
    expect(cardKey(omniscience)).toBe('M19/65')

    const ability = abilityOf(omniscience)
    rememberPrints({ players: [] as PlayerView[], stack: { [String(ability.id)]: ability } } as unknown as GameView)
    expect(cardKey(ability)).toBe('M19/65')

    // Even when the engine has an object of that very name in the same set.
    expect(cardKey(view({ name: 'Undercity', expansionSetCode: 'CLB', cardNumber: '361' }))).toBe('CLB/361')
  })

  it('CRD-16: an object the table does not know is still looked up by name', () => {
    const karn = view({ name: 'Emblem Karn', expansionSetCode: 'DMU', cardNumber: '' })
    expect(cardKey(karn)).toBe('named:Emblem Karn')
    expect(cardKey(abilityOf(karn))).toBe('named:Emblem Karn')
    expect(cardKey(view({ name: 'Emblem Gideon' }))).toBe('named:Emblem Gideon')
  })
})

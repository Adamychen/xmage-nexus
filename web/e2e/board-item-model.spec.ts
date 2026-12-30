import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { richCommanderGame, showGame } from './support/rich-game'
import { itemModel, type ItemKind, type ItemOpts } from '../src/board/layout/itemModel'

fakeOnly()

type Rec = Record<string, unknown>

const WIDTHS = [100, 160]
const TOLERANCE_PX = 1
const PROBE_STYLE_ID = 'brd28-card-width'

interface Measured {
  label: string
  kind: ItemKind
  footprint: number
}

function perm(id: string, name: string, types: string[], extra: Rec = {}): Rec {
  return { id, parentId: id, name, displayName: name, cardTypes: types, manaValue: 2, expansionSetCode: '', cardNumber: '0', ...extra }
}

function token(id: string, name: string): Rec {
  return { ...perm(id, name, ['ARTIFACT'], { manaValue: 0 }), isToken: true, mageObjectType: 'TOKEN' }
}

function commander(id: string, name: string, manaValue: number): Rec {
  return { id, name, mageObjectType: 'COMMANDER', cardTypes: ['CREATURE'], manaValue, rules: ['<b>Commander</b>'] }
}

function ownBattlefield(): Record<string, Rec> {
  const creature = { power: '2', toughness: '2' }
  const cards: Rec[] = [
    perm('bear-u', 'Bear Untapped', ['CREATURE'], creature),
    perm('bear-t', 'Bear Tapped', ['CREATURE'], { ...creature, tapped: true }),
    perm('bear-a1', 'Bear With Aura', ['CREATURE'], { ...creature, attachments: ['aura-1'] }),
    perm('bear-a1t', 'Tapped Bear With Aura', ['CREATURE'], { ...creature, tapped: true, attachments: ['aura-2'] }),
    perm('bear-a2', 'Bear With Two Auras', ['CREATURE'], { ...creature, attachments: ['aura-3', 'aura-4'] }),
    perm('mutant', 'Mutant', ['CREATURE'], {
      ...creature,
      mutated: true,
      mutateView: { cards: { 'mutant-p1': perm('mutant-p1', 'Mutant Part One', ['CREATURE']), 'mutant-p2': perm('mutant-p2', 'Mutant Part Two', ['CREATURE']) } },
    }),
    ...[['mutant-t', []], ['mutant-at', ['aura-6']]].map(([id, attachments]) => perm(id as string, 'Tapped Mutant', ['CREATURE'], {
      ...creature,
      tapped: true,
      mutated: true,
      attachments,
      mutateView: { cards: { [`${id}-p1`]: perm(`${id}-p1`, 'Mutant Part One', ['CREATURE']) } },
    })),
    perm('room-u', 'Room Untapped', ['ENCHANTMENT'], { subTypes: ['ROOM'] }),
    perm('room-t', 'Room Tapped', ['ENCHANTMENT'], { subTypes: ['ROOM'], tapped: true }),
    perm('room-a', 'Room With Aura', ['ENCHANTMENT'], { subTypes: ['ROOM'], attachments: ['aura-5'] }),
    perm('aura-1', 'Rancor', ['ENCHANTMENT']),
    perm('aura-2', 'Pacifism', ['ENCHANTMENT']),
    perm('aura-3', 'Journey to Nowhere', ['ENCHANTMENT']),
    perm('aura-4', 'Ghostly Prison', ['ENCHANTMENT']),
    perm('aura-5', 'Imprisoned in the Moon', ['ENCHANTMENT']),
    perm('aura-6', 'Rancor', ['ENCHANTMENT']),
  ]
  const lands: [string, number, number][] = [
    ['Forest', 3, 0],
    ['Island', 4, 0],
    ['Swamp', 5, 0],
    ['Mountain', 3, 3],
    ['Plains', 4, 4],
    ['Tundra', 5, 5],
  ]
  for (const [name, count, tapped] of lands) {
    for (let i = 0; i < count; i++) cards.push(perm(`land-${name}-${i}`, name, ['LAND'], { manaValue: 0, tapped: i < tapped }))
  }
  const tokens: [string, number, number][] = [
    ['Treasure', 3, 0],
    ['Clue', 5, 0],
    ['Food', 4, 4],
    ['Blood', 3, 3],
  ]
  for (const [name, count, tapped] of tokens) {
    for (let i = 0; i < count; i++) cards.push({ ...token(`token-${name}-${i}`, name), tapped: i < tapped })
  }
  return Object.fromEntries(cards.map((card) => [String(card.id), card]))
}

function boardGame(seats: number): Rec {
  const base = richCommanderGame() as { players: Rec[] }
  const [adam, mira, tobias, ilse] = base.players
  const players = [
    {
      ...adam,
      battlefield: ownBattlefield(),
      commandList: [
        commander('cmd-adam', 'Korvold, Fae-Cursed King', 5),
      ],
    },
    {
      ...mira,
      battlefield: {},
      commandList: [commander('cmd-mira-1', 'Yuriko, the Tiger’s Shadow', 2), commander('cmd-mira-2', 'Second Commander', 4)],
    },
    tobias,
    ilse,
  ].slice(0, seats)
  return { ...base, players }
}

async function showBoard(page: Page, game: Rec, settings: Rec): Promise<void> {
  await page.goto('/')
  await dismissSetupWizard(page)
  await showGame(page, game, settings)
  await expect(page.locator('.bz-band').first()).toBeVisible({ timeout: 10_000 })
}

async function setCardWidth(page: Page, px: number): Promise<void> {
  await page.evaluate(
    ({ px, id }) => {
      let style = document.getElementById(id) as HTMLStyleElement | null
      if (!style) {
        style = document.createElement('style')
        style.id = id
        document.head.appendChild(style)
      }
      style.textContent = `.board-zone .bz-band, .board-zone .bz-commander { --card-w: ${px}px !important; }`
    },
    { px, id: PROBE_STYLE_ID },
  )
  for (let frame = 0; frame < 200; frame++) {
    const busy = await page.evaluate(
      () =>
        new Promise<number>((resolve) =>
          requestAnimationFrame(() =>
            resolve(
              document.getAnimations().filter((a) => {
                const end = a.effect?.getComputedTiming().endTime
                return a.playState === 'running' && typeof end === 'number' && Number.isFinite(end)
              }).length,
            ),
          ),
        ),
    )
    if (busy === 0 && frame > 1) return
  }
}

async function measure(page: Page): Promise<Measured[]> {
  return page.evaluate(() => {
    const footprint = (el: HTMLElement): number => {
      const cs = getComputedStyle(el)
      return el.offsetWidth + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0)
    }
    const isTapped = (el: Element) => el.classList.contains('tapped')
    const lying = (el: Element | null) => (el?.classList.contains('is-sideways') ? { sideways: true } : null)
    const items = [
      ...document.querySelectorAll<HTMLElement>('.bz-band > *'),
      ...document.querySelectorAll<HTMLElement>('.bz-commander > .command-zone'),
    ]
    const out: { label: string; kind: unknown; footprint: number }[] = []
    for (const el of items) {
      if (el.matches('.command-zone')) {
        const slots = el.querySelectorAll('.commander-slot').length
        out.push({
          label: `commander x${slots}`,
          kind: {
            kind: 'commander',
            commanders: slots,
            compactPod: el.classList.contains('compact'),
          },
          footprint: footprint(el),
        })
      } else if (el.matches('.stack-group')) {
        const cards = [...el.querySelectorAll<HTMLElement>(':scope > .card-slot')]
        out.push({
          label: `${cards[0]?.dataset.cardName ?? '?'} pile of ${cards.length}`,
          kind: {
            kind: 'pile',
            pile: el.classList.contains('land-group') ? 'land' : 'token',
            count: cards.length,
            tapped: cards.filter(isTapped).length,
          },
          footprint: footprint(el),
        })
      } else if (el.matches('.card-attachment-group, .card-mutate-pile')) {
        const host = el.querySelector<HTMLElement>(':scope > .card-slot')
        out.push({
          label: `${host?.dataset.cardName ?? '?'} with attachments`,
          kind: {
            kind: 'card',
            tapped: host ? isTapped(host) : false,
            attachments: el.querySelectorAll(':scope > .attachments-list > .attachment-subcard').length,
            mutateParts: el.querySelectorAll(':scope > .mutate-parts > .mutate-part').length,
            ...lying(host),
          },
          footprint: footprint(el),
        })
      } else if (el.matches('.card-slot')) {
        out.push({
          label: el.dataset.cardName ?? '?',
          kind: { kind: 'card', tapped: isTapped(el), attachments: 0, mutateParts: 0, ...lying(el) },
          footprint: footprint(el),
        })
      } else {
        out.push({ label: `unclassified ${el.className}`, kind: { kind: 'unknown' }, footprint: footprint(el) })
      }
    }
    return out as unknown as Measured[]
  })
}

function predicted(item: ItemKind, opts: ItemOpts, c: number): number {
  const model = itemModel(item, opts)
  return model.a * c + model.b
}

const card = (tapped: boolean, attachments: number, mutateParts = 0): ItemKind => ({ kind: 'card', tapped, attachments, mutateParts })
const pile = (pileKind: 'land' | 'token', count: number, tapped: number): ItemKind => ({ kind: 'pile', pile: pileKind, count, tapped })

/** BRD-81: the three Rooms lie down, except as compact tiles. */
const roomKinds = (compact: boolean): ItemKind[] =>
  [card(false, 0), card(true, 0), card(false, 1)].map((item) => (compact ? item : { ...item, sideways: true }) as ItemKind)

const BOARD_KINDS: ItemKind[] = [
  card(false, 0),
  card(true, 0),
  card(false, 1),
  card(true, 1),
  card(false, 2),
  card(false, 0, 2),
  card(true, 0, 1),
  card(true, 1, 1),
  pile('land', 3, 0),
  pile('land', 4, 0),
  pile('land', 5, 0),
  pile('land', 3, 3),
  pile('land', 4, 4),
  pile('land', 5, 5),
  pile('token', 3, 0),
  pile('token', 5, 0),
  pile('token', 4, 4),
  pile('token', 3, 3),
]

const sortedJson = (items: ItemKind[]) => items.map((item) => JSON.stringify(item)).sort()

const STYLE_CASES = [
  { cardStyle: 'classic', tapStyle: 'upright' },
  { cardStyle: 'classic', tapStyle: 'tilted' },
  { cardStyle: 'compact', tapStyle: 'upright' },
  { cardStyle: 'compact', tapStyle: 'tilted' },
] as const

for (const { cardStyle, tapStyle } of STYLE_CASES) {
  const compact = cardStyle === 'compact'
  const tilted = tapStyle === 'tilted'
  const title = `${cardStyle} cards with ${tapStyle} tapped cards`
  test(`BRD-28, BRD-85, BRD-88: ${title}: every battlefield item and command zone is as wide as itemModel predicts`, async ({ page }) => {
    const settings = { boardSpotlight: false, cardStyle, tapStyle }
    await showBoard(page, boardGame(2), settings)
    await expect(page.locator('.board-zone.card-style-compact')).toHaveCount(compact ? 2 : 0)
    await expect(page.locator('.board-zone.tap-tilted')).toHaveCount(tilted ? 2 : 0)

    const opts: ItemOpts = { compact, tilted }
    const failures: string[] = []
    for (const width of WIDTHS) {
      await setCardWidth(page, width)
      const measured = (await measure(page)).filter((m) => m.kind.kind !== 'commander')
      expect(sortedJson(measured.map((m) => m.kind)), `${title}: items drawn at ${width}px`).toEqual(sortedJson([...BOARD_KINDS, ...roomKinds(compact)]))
      failures.push(...await page.evaluate((px) => [...document.querySelectorAll<HTMLElement>('.card-attachment-group')].flatMap((group) => {
        const box = group.getBoundingClientRect()
        const cards = [...group.querySelectorAll('.card-slot')].map((el) => el.getBoundingClientRect())
        const over = Math.max(box.left - Math.min(...cards.map((r) => r.left)), Math.max(...cards.map((r) => r.right)) - box.right)
        return over > 1 ? [`BRD-88: ${group.dataset.attachmentHost} at ${px}px is drawn ${over}px out of its own width`] : []
      }), width))
      for (const m of measured) {
        const want = predicted(m.kind, opts, width)
        const deviation = Math.abs(m.footprint - want)
        if (deviation > TOLERANCE_PX) {
          failures.push(`${m.label} ${JSON.stringify(m.kind)} at ${width}px: measured ${m.footprint}px, predicted ${want}px`)
        }
      }
    }
    expect(failures, 'items whose width differs from itemModel').toEqual([])
  })
}

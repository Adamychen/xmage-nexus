import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { richCommanderGame, showGame } from './support/rich-game'
import { dismissSetupWizard } from './support/start-game'

fakeOnly()

type Rec = Record<string, unknown>

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots', 'plaques')

/** The rich table with everything a plaque can say on the own seat; the rivals keep a dungeon, the monarch and the initiative. */
function table(seats: number, bare = false, everything = false): Rec {
  const base = richCommanderGame() as { players: Rec[] }
  const players = base.players.slice(0, seats).map((p, i) => {
    const commander = (p.commandList as Rec[]).filter((c) => c.mageObjectType === 'COMMANDER')
    if (bare) return { ...p, commandList: commander, monarch: false, initiative: false, designationNames: [] }
    if (i !== 0) return p
    return {
      ...p,
      ...(everything ? { monarch: true, initiative: true } : null),
      designationNames: ["City's Blessing", 'Speed'],
      commandList: [
        ...(p.commandList as Rec[]),
        { id: 'emb-adam-2', name: 'Emblem - Chandra', mageObjectType: 'EMBLEM', cardTypes: ['EMBLEM'], manaValue: 0, rules: ['At the beginning of your upkeep, this emblem deals 1 damage.'] },
        { id: 'emb-adam-3', name: 'Emblem - Chandra', mageObjectType: 'EMBLEM', cardTypes: ['EMBLEM'], manaValue: 0, rules: ['At the beginning of your upkeep, this emblem deals 1 damage.'] },
        ...(everything ? [{ id: 'dun-adam', name: 'Lost Mine of Phandelver', mageObjectType: 'DUNGEON', cardTypes: ['DUNGEON'], manaValue: 0, rules: ['(Currently in Dark Pool)'] }] : []),
      ],
    }
  })
  return { ...base, players, stack: {} }
}

async function open(page: Page, width: number, height: number, game: Rec, boardSpotlight = false): Promise<void> {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await dismissSetupWizard(page)
  await page.evaluate(() => (globalThis as unknown as { __mageStore: { setState: (s: unknown) => void } }).__mageStore.setState({ speedLevels: { 'g-v2‖adam': 3 } }))
  await showGame(page, game, { boardSpotlight })
  await expect(page.locator('.bz-band').first()).toBeVisible({ timeout: 10_000 })
  await page.mouse.move(1, 1)
}

async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

/** Every column against the board it belongs to: outside it, over one of its cards, over the chip, or off its left half. */
async function misplaced(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hits = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    const out: string[] = []
    for (const zone of document.querySelectorAll<HTMLElement>('.board-zone')) {
      const box = zone.getBoundingClientRect()
      for (const plaque of zone.querySelectorAll<HTMLElement>('.plaque')) {
        const p = plaque.getBoundingClientRect()
        const who = `${zone.dataset.playerId} ${plaque.dataset.plaque}`
        if (p.left < box.left - 1 || p.right > box.right + 1 || p.top < box.top - 1 || p.bottom > box.bottom + 1) out.push(`${who} leaves its board`)
        if (p.left > box.left + box.width / 2) out.push(`${who} is not on the left`)
        for (const other of zone.querySelectorAll<HTMLElement>('.bz-band .card-slot, .pile-slot, .player-avatar, .life-counter, .hand-zone .card-slot')) {
          if (hits(p, other.getBoundingClientRect())) out.push(`${who} covers ${other.dataset.cardName ?? other.className}`)
        }
      }
    }
    return out
  })
}

const kindsOf = (page: Page, playerId: string) =>
  page.locator(`.board-zone[data-player-id="${playerId}"] .plaque`).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.plaque))

const LAYOUTS = [
  { name: '2-players-1600', width: 1600, height: 900, seats: 2 },
  { name: '2-players-1366', width: 1366, height: 768, seats: 2 },
  { name: '4-players-1600', width: 1600, height: 900, seats: 4 },
  { name: '4-players-1366', width: 1366, height: 768, seats: 4 },
  { name: '4-players-panel', width: 1600, height: 900, seats: 4, panel: true },
]

for (const layout of LAYOUTS) {
  test(`BRD-78: each player's plaques hold the left edge of their own board, clear of its cards (${layout.name}) @board`, async ({ page }) => {
    await open(page, layout.width, layout.height, table(layout.seats), layout.panel)
    const expected: Record<string, string[]> = { 'p-mira': ['dungeon'], 'p-tobias': ['monarch'], 'p-ilse': ['blessing', 'initiative'] }
    for (const [id, kinds] of Object.entries(expected).slice(0, layout.seats - 1)) expect(await kindsOf(page, id)).toEqual(kinds)
    await expect.poll(() => kindsOf(page, 'p-adam'), 'the column has room for the five').toEqual(['emblem', 'emblem', 'ring', 'speed', 'blessing'])
    await expect.poll(() => misplaced(page)).toEqual([])
    await expect(page.locator('.command-zone [data-card-id^="emb-"], .player-info-bar .badge')).toHaveCount(0)
    await shot(page, layout.name)
  })
}

test('BRD-78: a board with no plaques keeps the room of the column for its cards @board', async ({ page }) => {
  const firstLand = () => page.evaluate(() => {
    const zone = document.querySelector('.board-zone[data-player-id="p-adam"]')!
    return Math.min(...[...zone.querySelectorAll('.lands-band .card-slot, [data-testid="lands-band"] .card-slot')].map((el) => el.getBoundingClientRect().left))
  })
  await open(page, 1366, 768, table(2, true))
  await expect(page.getByTestId('plaque-column')).toHaveCount(0)
  const bare = await firstLand()
  await showGame(page, table(2), { boardSpotlight: false })
  await expect(page.getByTestId('plaque-column').first()).toBeVisible()
  await expect.poll(firstLand).toBeGreaterThan(bare + 40)
})

test('BRD-78: a column that appears in the middle of a game stops at the piles, with the rest in its list @board', async ({ page }) => {
  await open(page, 1366, 768, table(2, true))
  await expect(page.getByTestId('plaque-column')).toHaveCount(0)
  await showGame(page, table(2, false, true), { boardSpotlight: false })
  await expect.poll(() => kindsOf(page, 'p-adam')).toContain('more')
  await expect.poll(() => misplaced(page)).toEqual([])
  const outside = await page.locator('.plaque-glyph').evaluateAll((icons) => icons.filter((icon) => {
    const i = icon.getBoundingClientRect()
    const f = icon.closest('.plaque-face')!.getBoundingClientRect()
    return i.width > f.width / 2 || i.top < f.top || i.bottom > f.bottom
  }).length)
  expect(outside, 'icons that leave their frame').toBe(0)

  await page.locator('.board-zone[data-player-id="p-adam"] [data-plaque="more"]').click()
  await expect(page.locator('.plaque-list-row')).toHaveCount(8)
  const overlaps = await page.locator('.plaque-list-row').evaluateAll((rows) => rows.flatMap((row) => {
    const texts = [...row.querySelectorAll('.plaque-list-name, .plaque-list-status')].map((el) => {
      const range = document.createRange()
      range.selectNodeContents(el)
      return range.getBoundingClientRect()
    })
    return texts.length === 2 && texts[0].right > texts[1].left ? [row.textContent] : []
  }))
  expect(overlaps, 'rows whose name runs into their status').toEqual([])
  await shot(page, 'list-of-everything')
})

test('BRD-79: the dungeon map opens on hover and stays with a right click, inside the window @board', async ({ page }) => {
  await open(page, 1366, 768, table(4))
  const dungeon = page.locator('.board-zone[data-player-id="p-mira"] [data-plaque="dungeon"]')
  const detail = page.getByTestId('plaque-detail')
  await dungeon.hover()
  await expect(detail.locator('.dungeon-room-node').first()).toBeVisible()
  await shot(page, 'detail-dungeon')
  await page.mouse.move(700, 400)
  await expect(detail).toHaveCount(0)
  await dungeon.click({ button: 'right' })
  await page.mouse.move(700, 400)
  await expect(detail).toBeVisible()
  const box = (await detail.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(1366)
  expect(box.y + box.height).toBeLessThanOrEqual(768)
  await page.keyboard.press('Escape')
  await expect(detail).toHaveCount(0)
})

test('BRD-79: a plaque of a side panel copy is read at full size and does not swap the boards @board', async ({ page }) => {
  await open(page, 1600, 900, table(4), true)
  const main = () => page.locator('.spotlight-seat .board-zone, .spotlight-main .board-zone').first().getAttribute('data-player-id')
  const before = await main()
  const copy = page.locator('.board-zone[data-player-id="p-ilse"] [data-plaque="blessing"]')
  const column = page.locator('.board-zone[data-player-id="p-adam"] [data-plaque="ring"]')
  await column.click()
  const normal = (await page.getByTestId('plaque-detail').boundingBox())!.width
  await page.keyboard.press('Escape')
  await copy.click()
  await expect(page.getByTestId('plaque-detail')).toBeVisible()
  expect(Math.abs((await page.getByTestId('plaque-detail').boundingBox())!.width - normal)).toBeLessThanOrEqual(1)
  expect(await main()).toBe(before)
  await shot(page, 'detail-panel-copy')
})

for (const seats of [2, 4]) {
  test(`BRD-80: at 390 px with ${seats} players the own plaques are a row over the chip and each rival has one @board`, async ({ page }) => {
    await open(page, 390, 844, table(seats))
    const own = page.locator('.board-zone[data-player-id="p-adam"]')
    await expect(page.locator('.plaque-column.is-column')).toHaveCount(0)
    expect(await kindsOf(page, 'p-adam')).toEqual(['emblem', 'emblem', 'ring', 'more'])
    const row = (await own.locator('.plaque-column.is-row').boundingBox())!
    const chip = (await own.locator('.player-info-bar').boundingBox())!
    expect(row.y + row.height).toBeLessThanOrEqual(chip.y + 1)
    expect(chip.x, 'the chip stays at the left edge').toBeLessThan(30)
    expect(await misplaced(page)).toEqual([])
    expect(row.x + row.width).toBeLessThanOrEqual(391)
    const rivals = page.locator('.plaque-column.is-single')
    await expect(rivals).toHaveCount(seats - 1)
    for (let i = 0; i < seats - 1; i++) await expect(rivals.nth(i).locator('.plaque')).toHaveCount(1)
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.plaque')].flatMap((el) => {
      const b = el.getBoundingClientRect()
      const x = b.left + b.width / 2
      const y = b.top + b.height / 2
      return [y, y - 21, y + 21].map((py) => document.elementFromPoint(x, py)).filter((hit) => !el.contains(hit)).map((hit) => `${el.dataset.plaque}: ${hit?.className}`)
    })), 'what takes the 44 px touch area of a plaque').toEqual([])
    await shot(page, `${seats}-players-390`)
    if (seats === 4) {
      await rivals.last().locator('[data-plaque="more"]').click()
      await expect(page.getByTestId('plaque-detail').locator('.plaque-list-row')).toHaveCount(2)
      await shot(page, '4-players-390-list')
    }
  })
}

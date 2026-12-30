import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'

fakeOnly()

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/** Where a battle prints its defense once it lies down, as a share of its width and height (Scryfall `normal`, MOM 194). */
const PRINTED_DEFENSE = { x: 0.938, y: 0.922 }

type Store = { getState: () => { game: { players: { battlefield: Record<string, { name: string; tapped?: boolean }> }[] } }; setState: (s: unknown) => void; setSetting: (k: string, v: unknown) => void }

async function openEntry(page: Page, id: string, name: string) {
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) =>
    route.request().resourceType() === 'image' ? route.fulfill({ contentType: 'image/png', body: PNG }) : route.abort())
  await page.route('**/api.scryfall.com/cards/**', (route) => route.fulfill({ json: { name, image_uris: { normal: 'https://cards.scryfall.io/normal/front/a/b/card.png' } } }))
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/gallery')
  await page.locator(`[data-gallery-entry="${id}"]`).click()
  await page.locator('[data-gallery-collapse]').click()
  // Without effects the preview does not tilt, so its boxes are measured flat.
  await page.evaluate(() => document.documentElement.classList.add('fx-off'))
  const slot = page.locator(`.card-slot[data-card-name="${name}"]`).first()
  await expect(slot).toBeVisible({ timeout: 30_000 })
  return slot
}

const set = (page: Page, key: string, value: unknown) =>
  page.evaluate(([k, v]) => (globalThis as unknown as { __mageStore: Store }).__mageStore.setSetting(k as string, v), [key, value])

test('BRD-81: a Room lies down in the height of its row, and tapped it stands up @board', async ({ page }) => {
  const room = await openEntry(page, 'board:card-shapes', 'Walk-In Closet')
  const standing = page.locator('.card-slot[data-card-name="Wizard Class"]').first()
  const size = async (of: typeof room) => (await of.boundingBox())!
  const card = await size(standing)

  await expect.poll(async () => (await size(room)).width).toBeCloseTo(card.height, 0)
  const lying = await size(room)
  expect(lying.height).toBeCloseTo(card.width, 0)
  expect(lying.y + lying.height / 2, 'centred on its row').toBeCloseTo(card.y + card.height / 2, 0)
  expect(lying.x, 'beside the next card, not over it').toBeGreaterThanOrEqual(card.x + card.width)

  await page.evaluate(() => {
    const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
    const game = structuredClone(store.getState().game)
    for (const p of game.players) for (const c of Object.values(p.battlefield)) if (c.name === 'Walk-In Closet') c.tapped = true
    store.setState({ game })
  })
  await expect.poll(async () => { const b = await size(room); return b.height > b.width }).toBe(true)

  for (const [key, value] of [['cardStyle', 'compact'], ['cardRender', 'rendered']]) {
    await set(page, key, value)
    await expect(room, `${key} ${value}`).not.toHaveClass(/is-sideways/)
  }
})

test('BRD-83: the locked door of a Room is covered on its own half, on the board and in the preview @board', async ({ page }) => {
  const room = await openEntry(page, 'board:card-shapes', 'Walk-In Closet')
  await expect(room).toHaveClass(/is-sideways/)
  await room.hover()
  const preview = page.locator('.floating-card-main')
  await expect(preview).toBeVisible()
  await page.locator('.floating-card-preview').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  for (const card of [room, preview]) {
    await expect(card.locator('.room-lock')).toHaveCount(1)
    const box = (await card.boundingBox())!
    const lock = (await card.locator('.room-lock').boundingBox())!
    const mark = (await card.locator('.room-lock-mark').boundingBox())!
    expect(lock.x).toBeGreaterThan(box.x + box.width / 2)
    expect(lock.x + lock.width).toBeLessThanOrEqual(box.x + box.width + 1)
    // The name and the cost of the door are printed in the top 13 % of the card.
    expect(mark.y).toBeGreaterThan(box.y + box.height * 0.13)
  }
})

test('BRD-81: the preview of a battle lies down and its plate covers the printed defense @board', async ({ page }) => {
  const battle = await openEntry(page, 'board:commander-showcase', 'Invasion of Zendikar')
  await battle.hover()
  const preview = page.locator('.floating-card-main')
  await expect(preview).toBeVisible()
  await page.locator('.floating-card-preview').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  for (const [card, plate] of [[preview, preview.locator('.defense-badge')], [battle, battle.locator('.defense-badge')]] as const) {
    const box = (await card.boundingBox())!
    const badge = (await plate.boundingBox())!
    expect(box.width).toBeGreaterThan(box.height)
    const x = box.x + box.width * PRINTED_DEFENSE.x
    const y = box.y + box.height * PRINTED_DEFENSE.y
    // The printed shield is a tenth of the card's height wide, and none of it may be left out.
    const half = box.height * 0.055
    expect(badge.x).toBeLessThanOrEqual(x - half)
    expect(badge.x + badge.width).toBeGreaterThanOrEqual(x + half)
    expect(badge.y).toBeLessThanOrEqual(y - half)
    expect(badge.y + badge.height).toBeGreaterThanOrEqual(y + half)
  }
})

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
  test(`BRD-81: a battle lies down whole in the inspector at ${viewport.width}x${viewport.height} @game`, async ({ page }) => {
    const battle = await openEntry(page, 'board:commander-showcase', 'Invasion of Zendikar')
    // The table asks Scryfall for its cards one by one.
    await expect(battle.locator('img.sideways-art')).toBeVisible({ timeout: 40_000 })
    await battle.click({ button: 'right' })
    const art = page.locator('.card-inspector-img')
    await expect(art).toHaveClass(/sideways-art/)
    await page.setViewportSize(viewport)
    await expect.poll(async () => {
      const box = (await art.boundingBox())!
      const frame = (await page.locator('.card-inspector').boundingBox())!
      return box.width > box.height && box.x >= frame.x && box.x + box.width <= frame.x + frame.width && box.y >= frame.y
    }).toBe(true)
  })
}

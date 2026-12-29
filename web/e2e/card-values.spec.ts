import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'

fakeOnly()

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

type Store = { setSetting: (k: string, v: unknown) => void }

const set = (page: Page, key: string, value: unknown) =>
  page.evaluate(([k, v]) => (globalThis as unknown as { __mageStore: Store }).__mageStore.setSetting(k as string, v), [key, value])

/** Every card that draws its number: whether it stands inside the card and the marks it touches. */
const measure = (page: Page) =>
  page.evaluate(() => {
    // A turned mark has a box larger than itself, so the cards are read upright. The places the
    // layout gave the marks stay: straightening a card does not run it again.
    const upright = document.createElement('style')
    upright.textContent = '.card-slot.tapped { transform: none !important; transition: none !important; }'
    document.head.append(upright)
    const found = [...document.querySelectorAll<HTMLElement>('.card-slot:not([data-hint-short]):has(> .hint-value)')].map((slot) => {
      const plate = slot.querySelector<HTMLElement>(':scope > .hint-value')!
      const card = slot.getBoundingClientRect()
      const a = plate.getBoundingClientRect()
      const marks = [
        ...slot.querySelectorAll('[data-badge-zone]:not(.hint-value):not(.keyword-badges):not(.card-counters-wrap):not(.card-icons)'),
        ...slot.querySelectorAll('.keyword-badge, .counter-badge, .card-icon, .rc-stats, .rc-badge'),
      ]
      const touched = marks
        .filter((m) => getComputedStyle(m).visibility !== 'hidden')
        .filter((m) => {
          const b = m.getBoundingClientRect()
          return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
        })
        .map((m) => m.className)
      return {
        id: slot.dataset.cardId ?? slot.getAttribute('data-card-name'),
        number: plate.textContent,
        hidden: getComputedStyle(plate).visibility === 'hidden',
        inside: a.left >= card.left - 0.5 && a.right <= card.right + 0.5 && a.top >= card.top - 0.5 && a.bottom <= card.bottom + 0.5,
        touched,
      }
    })
    upright.remove()
    return found
  })

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) =>
    route.request().resourceType() === 'image' ? route.fulfill({ contentType: 'image/png', body: PNG }) : route.abort())
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/gallery')
  await page.locator('[data-gallery-entry="board:card-values"]').click()
  await page.locator('[data-gallery-collapse]').click()
  await expect(page.locator('.hint-value').first()).toBeVisible({ timeout: 30_000 })
})

const hiddenStats = (page: Page) => page.locator('.card-slot [data-badge-zone="stats"][data-badge-hidden]').count()

for (const look of [
  { name: 'printed', cardStyle: 'classic', cardRender: 'image', tapStyle: 'sideways' },
  { name: 'printed and tilted', cardStyle: 'classic', cardRender: 'image', tapStyle: 'tilted' },
  { name: 'drawn', cardStyle: 'classic', cardRender: 'rendered', tapStyle: 'sideways' },
  { name: 'compact', cardStyle: 'compact', cardRender: 'image', tapStyle: 'sideways' },
]) {
  test(`BRD-82: the number touches no other mark on a ${look.name} card, large or small, upright or tapped @board`, async ({ page }) => {
    await set(page, 'cardStyle', look.cardStyle)
    await set(page, 'cardRender', look.cardRender)
    await set(page, 'tapStyle', look.tapStyle)
    for (const size of [{ width: 1600, height: 900 }, { width: 2200, height: 1300 }, { width: 1100, height: 620 }]) {
      await page.setViewportSize(size)
      await page.waitForTimeout(500)
      const cards = await measure(page)
      // The smallest window makes cards too short for the number: they keep their power and toughness.
      if (size.width >= 1600) expect(cards.length).toBeGreaterThanOrEqual(12)
      expect(cards.filter((c) => c.hidden || !c.inside || c.touched.length > 0), `${look.name} at ${size.width}px`).toEqual([])
      expect(await hiddenStats(page), `power and toughness hidden, ${look.name} at ${size.width}px`).toBe(0)
    }
  })
}

test('BRD-52: keyword badges that shrank on a small card grow back with it @board', async ({ page }) => {
  const badge = page.locator('.card-slot:not(.hand-card):has(> .hint-value) .keyword-badge').first()
  const width = async () => Math.round((await badge.boundingBox())!.width)
  await page.waitForTimeout(500)
  const before = await width()
  await page.setViewportSize({ width: 1100, height: 620 })
  await expect.poll(width).toBeLessThan(before)
  await page.setViewportSize({ width: 1600, height: 900 })
  await expect.poll(width).toBe(before)
})

test('BRD-82: in hand the number is in the part of the card that shows, and says what it counts @board', async ({ page }) => {
  const plate = page.locator('.hand-card > .hint-value').first()
  const box = (await plate.boundingBox())!
  expect(box.y + box.height).toBeLessThan(900)
  // The card grows under the pointer and takes its number along, so the pointer follows it.
  const small = box.width
  await plate.hover()
  await expect.poll(async () => (await plate.boundingBox())!.width).toBeGreaterThan(small)
  await plate.hover()
  await expect(page.getByRole('tooltip')).toContainText('Devotion to red: 7')
})

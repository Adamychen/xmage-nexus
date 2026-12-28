import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import type { Page } from '@playwright/test'

fakeOnly()

/** Where the frames of 2010 to today print the loyalty shield, in pixels of the 320x448 preview from its bottom-right corner. */
const PRINTED_LOYALTY = { right: 14, bottom: 24, left: 62, top: 53 }

const PERMANENTS = [
  { name: 'Walker', cardTypes: ['PLANESWALKER'], loyalty: '3' },
  { name: 'Walker Creature', cardTypes: ['PLANESWALKER', 'CREATURE'], loyalty: '12', power: '10', toughness: '10', counters: [{ name: '+1/+1', count: 10 }], rules: ['Flying', '+1: Draw a card.'] },
  { name: 'Battle Creature', cardTypes: ['BATTLE', 'CREATURE'], defense: '5', power: '4', toughness: '4', counters: [{ name: '+1/+1', count: 2 }] },
]

async function openBoard(page: Page): Promise<void> {
  await page.route('**/*scryfall*/**', (route) => route.abort())
  await page.goto('/#/gallery')
  await page.locator('[data-gallery-entry="board:arena-kind-columns"]').click()
  await expect(page.locator('.card-slot').first()).toBeVisible()
  await page.evaluate((cards) => {
    // Without effects the preview does not tilt, so its boxes are measured flat.
    document.documentElement.classList.add('fx-off')
    const battlefield = Object.fromEntries(cards.map((c, i) => [`stat-${i}`, { id: `stat-${i}`, displayName: c.name, manaValue: 3, expansionSetCode: '', cardNumber: '0', rules: [], ...c }]))
    const player = (id: string, controlled: boolean, field: object) => ({ playerId: id, name: id, life: 20, controlled, handCount: 0, libraryCount: 40, battlefield: field })
    const store = (globalThis as unknown as { __mageStore: { setState: (s: unknown) => void } }).__mageStore
    store.setState({ playableIds: [], game: { turn: 1, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'me', priorityPlayerId: 'me', players: [player('me', true, battlefield), player('op', false, {})], myHand: {}, canPlayObjects: { objects: {} } } })
  }, PERMANENTS)
}

const set = (page: Page, key: string, value: unknown) =>
  page.evaluate(([k, v]) => (globalThis as unknown as { __mageStore: { setSetting: (k: unknown, v: unknown) => void } }).__mageStore.setSetting(k, v), [key, value])

/** The boxes drawn over the previewed card, in pixels of the 320x448 card from its bottom-right corner. */
async function boxes(page: Page, name: string) {
  await page.mouse.move(2, 2)
  await expect(page.locator('.floating-card-preview')).toHaveCount(0)
  await page.locator(`.card-slot[data-card-name="${name}"]`).hover()
  await expect(page.locator('.floating-card-preview')).toBeVisible()
  await page.locator('.floating-card-preview').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  return page.locator('.floating-card-main').evaluate((main) => {
    const card = main.getBoundingClientRect()
    const px = card.width / 320
    const box = (selector: string) => {
      const r = main.querySelector(selector)?.getBoundingClientRect()
      return r ? { right: (card.right - r.right) / px, bottom: (card.bottom - r.bottom) / px, left: (card.right - r.left) / px, top: (card.bottom - r.top) / px } : null
    }
    return { stat: box('.loyalty-badge, .defense-badge, .rc-badge'), pt: box('.floating-card-pt, .rc-stats'), chip: box('.floating-card-plusminus') }
  })
}

for (const cardRender of ['image', 'rendered']) {
  test(`BRD-43: the preview stacks the loyalty or the defense over the power and toughness (${cardRender}) @board`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1200 })
    await openBoard(page)
    await set(page, 'cardRender', cardRender)
    for (const scale of [0.75, 1, 2]) {
      await set(page, 'cardPreviewScale', scale)
      for (const name of ['Walker Creature', 'Battle Creature']) {
        const { stat, pt, chip } = await boxes(page, name)
        const at = `${name} at ${scale}`
        expect(stat, `${at}: loyalty or defense`).not.toBeNull()
        expect(pt, `${at}: power and toughness`).not.toBeNull()
        expect(stat!.bottom, `${at}: one above the other`).toBeGreaterThanOrEqual(pt!.top)
        expect(pt!.bottom, `${at}: inside the card`).toBeGreaterThan(0)
        if (chip) expect(chip.right, `${at}: clear of the +1/+1 chip`).toBeGreaterThan(Math.max(stat!.left, pt!.left))
      }
    }
  })
}

test('BRD-43: a planeswalker that is not a creature covers the loyalty its card prints @board', async ({ page }) => {
  await openBoard(page)
  const { stat, pt } = await boxes(page, 'Walker')
  expect(pt).toBeNull()
  expect(stat!.right).toBeLessThanOrEqual(PRINTED_LOYALTY.right)
  expect(stat!.bottom).toBeLessThanOrEqual(PRINTED_LOYALTY.bottom)
  expect(stat!.left).toBeGreaterThanOrEqual(PRINTED_LOYALTY.left)
  expect(stat!.top).toBeGreaterThanOrEqual(PRINTED_LOYALTY.top)
})

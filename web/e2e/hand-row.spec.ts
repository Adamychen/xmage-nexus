import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { richCommanderGame, showGame } from './support/rich-game'

fakeOnly()

// A hand that scrolls draws a bar, and the cards have to be whole with it there.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1600, height: 900 },
  { width: 1920, height: 1080 },
]

/** What is wrong with the own board and the row under it; nothing when both are seen whole. */
function faults(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const hand = document.querySelector('.hand-row')
    const row = hand?.getBoundingClientRect()
    const zone = document.querySelector('.board-zone.arena-own')
    if (!hand || !row || !zone) return ['no row or no own board']
    const out: string[] = []
    const board = zone.getBoundingClientRect()
    const cards = [...zone.querySelectorAll<HTMLElement>('.bz-creatures-row .card-slot, .bz-permanents-row .card-slot')]
    if (cards.length === 0) out.push('no permanents')
    for (const card of cards) {
      const r = card.getBoundingClientRect()
      if (r.top < board.top - 1 || r.bottom > row.top + 1) out.push(`${card.dataset.cardId} is cut`)
    }
    const creature = zone.querySelector<HTMLElement>('.bz-creatures-row .creatures-band .card-slot')
    if (creature && creature.offsetWidth < 60) out.push(`creatures ${creature.offsetWidth}px wide`)
    const first = document.querySelector('.hand-row [data-hand-id]')!.getBoundingClientRect()
    if (first.top < row.top || first.bottom > Math.min(row.top + hand.clientHeight, innerHeight)) out.push('hand card cut')
    const piles = zone.querySelector('[data-testid="arena-own-piles"]')!.getBoundingClientRect()
    const dock = document.querySelector('[data-testid="game-dock"]')!.getBoundingClientRect()
    if (row.left < piles.right) out.push('row over the piles')
    if (row.right > dock.left) out.push('row under the action button')
    return out
  })
}

for (const entry of ['board:commander-showcase', 'game:hand-15']) {
  test(`HND-7, BRD-16: with the hand as a row the own board keeps its permanents in sight, ${entry} @board`, async ({ page }) => {
    await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
    await page.addInitScript(() => localStorage.setItem('mage-web-appearance', JSON.stringify({ handRow: true })))
    await page.setViewportSize(SIZES[0])
    await page.goto('/#/gallery')
    await page.locator(`[data-gallery-entry="${entry}"]`).click()
    await page.locator('[data-gallery-collapse]').click()
    await expect(page.getByTestId('hand-row')).toBeVisible({ timeout: 30_000 })
    for (const size of SIZES) {
      await page.setViewportSize(size)
      await expect.poll(() => faults(page), { message: `${size.width}x${size.height}` }).toEqual([])
    }
  })
}

test('HND-7, BRD-16: the row picked in Settings leaves the board in sight, and pointing at a card shows it large @board', async ({ page }) => {
  await page.goto('/')
  await dismissSetupWizard(page)
  await showGame(page, richCommanderGame())
  await expect(page.getByTestId('hand-bar')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('game-menu-btn').click()
  await page.getByTestId('game-menu-settings').click()
  await page.getByTestId('settings-nav-board').click()
  await page.getByTestId('settings-hand-layout-row').click()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('settings-modal')).toHaveCount(0)
  await expect.poll(() => faults(page)).toEqual([])

  await page.locator('.hand-row [data-hand-id="h-bolt"]').hover()
  await expect(page.locator('.floating-card-preview')).toBeVisible()
  await page.mouse.move(800, 20)
  await expect(page.locator('.floating-card-preview')).toHaveCount(0)
})

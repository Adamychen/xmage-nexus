/**
 * Helpers for My decks and the deck editor (`.deck-builder`). Its Piles view is the default; the
 * Text view lists one line per card, which specs about lines switch to first.
 */

import { expect, type Locator, type Page } from '@playwright/test'

export const DECK_BOX = '.deck-box'

export async function createDeck(page: Page) {
  await page.getByTestId('decks-create').click()
  await expect(page.locator('.deck-builder')).toBeVisible({ timeout: 8000 })
}

export async function openDeckBox(box: Locator) {
  await box.locator('.deck-box-open').click()
}

export async function openCatalogue(page: Page) {
  const toggle = page.locator('.deck-editor-drawer-toggle')
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
  await expect(page.locator('.builder-left')).toBeVisible()
}

export async function showDeckTextView(page: Page) {
  const tab = page.getByTestId('deck-view-text')
  await tab.click()
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.deck-builder[data-view="text"]')).toBeVisible()
}

export function mainLines(page: Page): Locator {
  return page.locator('[data-testid="deck-editor-piles"] .deck-line')
}

export function sideLines(page: Page): Locator {
  return page.locator('[data-testid="deck-editor-side-band"] .deck-line')
}

export async function waitForStacksSettled(page: Page) {
  const piles = page.locator('[data-testid="deck-editor-piles"]')
  await expect(piles.locator('.arena-stack-card.is-loading')).toHaveCount(0, { timeout: 8000 })
  await expect.poll(() => piles.evaluate(async (el) => {
    const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
    const layout = () => JSON.stringify(Array.from(el.querySelectorAll('.arena-stack-card')).map((card) => {
      const r = card.getBoundingClientRect()
      return [card.getAttribute('data-card-key'), card.getAttribute('data-front'), r.x, r.y, r.width, r.height]
    }))
    const before = layout()
    await frame()
    await frame()
    return before === layout()
  }), { timeout: 8000 }).toBe(true)
}

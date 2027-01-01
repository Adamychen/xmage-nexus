import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { fakeOnly } from './support/fake-mode'

fakeOnly()

const SIZES = [
  { width: 1600, height: 900 },
  { width: 1366, height: 768 },
  { width: 1100, height: 620 },
  { width: 390, height: 844 },
]

/** The candidates and the costs of the own hand under the order, its wash included, by what is seen of each. */
function covered(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const order = document.querySelector('.board-order')
    if (!order) return ['no order']
    const words = order.getBoundingClientRect()
    const wash = getComputedStyle(order, '::before')
    const box = {
      left: words.left + parseFloat(wash.left), right: words.right - parseFloat(wash.right),
      top: words.top + parseFloat(wash.top), bottom: words.bottom - parseFloat(wash.bottom),
    }
    const wrap = document.querySelector('.board-wrap')!
    if (!wrap.querySelector('.card-slot.targetable')) return ['no candidates']
    return [...wrap.querySelectorAll<HTMLElement>('.card-slot.targetable, .hand-card-cost')].filter((el) => {
      const r = el.getBoundingClientRect()
      const seen = { left: r.left, top: r.top, right: r.right, bottom: r.bottom }
      for (let p = el.parentElement; p && p !== wrap; p = p.parentElement) {
        if (getComputedStyle(p).overflow === 'visible') continue
        const clip = p.getBoundingClientRect()
        seen.left = Math.max(seen.left, clip.left)
        seen.top = Math.max(seen.top, clip.top)
        seen.right = Math.min(seen.right, clip.right)
        seen.bottom = Math.min(seen.bottom, clip.bottom)
      }
      if (seen.right <= seen.left || seen.bottom <= seen.top) return false
      return Math.min(seen.right, box.right) - Math.max(seen.left, box.left) > 1
        && Math.min(seen.bottom, box.bottom) - Math.max(seen.top, box.top) > 1
    }).map((el) => el.dataset.cardId ?? el.className)
  })
}

for (const panel of [false, true]) {
  for (const entry of ['board:token-copies-target', 'board:four-players-target']) {
    test(`PRM-18: the order covers no card that can be chosen, ${entry}, side panel ${panel ? 'on' : 'off'} @board`, async ({ page }) => {
      await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
      await page.addInitScript((boardSpotlight) => localStorage.setItem('mage-web-appearance', JSON.stringify({ boardSpotlight })), panel)
      await page.setViewportSize(SIZES[0])
      await page.goto('/#/gallery')
      await page.locator(`[data-gallery-entry="${entry}"]`).click()
      await page.locator('[data-gallery-collapse]').click()
      await expect(page.getByTestId('board-order')).toBeVisible({ timeout: 30_000 })
      for (const size of SIZES) {
        await page.setViewportSize(size)
        await expect.poll(() => covered(page), { message: `${size.width}x${size.height}` }).toEqual([])
      }
    })
  }
}

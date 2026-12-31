import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { manaPreviewScenario } from '../fixtures/scenarios/manaPreview'
fakeOnly()

test.describe('What a card would tap', () => {
  test('MNA-15: the sources of the hovered card light up in white and go out with the pointer', async ({ page }) => {
    await withFakeServer(manaPreviewScenario, async () => {
      const { pageErrors } = await quickStartGame(page, { prefix: 'mv' })
      await page.evaluate(() => {
        const store = (globalThis as any).__mageStore
        store.setSetting('manaPayment', { ...store.getState().settings.manaPayment, smart: true })
      })
      const lit = page.locator('.player-zone:not(.mirrored) .card-slot[data-state="pays"]')
      const names = () => lit.evaluateAll((els) => els.map((el) => el.getAttribute('data-card-name')).sort())
      const inHand = (id: string) => page.locator(`[data-testid="hand-bar"] [data-hand-id="${id}"]`)
      await expect(inHand('solidarity')).toBeVisible({ timeout: 30_000 })
      await expect(lit).toHaveCount(0)

      await inHand('solidarity').hover()
      await expect.poll(names).toEqual(['Forest', 'Mountain', 'Plains'])
      const ring = () => lit.first().evaluate((el) => getComputedStyle(el, '::after').borderTopColor)
      await expect.poll(ring, 'the ring is white').toBe('rgb(255, 255, 255)')

      // The hovered card grows over its neighbour, so the pointer leaves before the next one.
      await page.mouse.move(8, 8)
      await expect(lit).toHaveCount(0)
      await inHand('hare').hover()
      await expect(lit).toHaveCount(2)
      await page.mouse.move(8, 8)
      await expect(lit).toHaveCount(0)
      expect(pageErrors).toEqual([])
    })
  })
})

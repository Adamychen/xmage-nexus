import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { withFakeServer } from './support/fake-backend'
import { proxyPort } from './dual'
import { decksGalleryScenario } from '../fixtures/scenarios/decksGallery'
import { dismissSetupWizard } from './support/start-game'

async function openDecksWithChat(page: Page, tag: string) {
  await page.goto(`/?proxyPort=${proxyPort()}`)
  await dismissSetupWizard(page)
  await page.getByPlaceholder(/Usuario|Username/i).fill(`${tag}_${String(Date.now()).slice(-6)}`)
  await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
  await page.getByRole('button', { name: /Conectar/i }).click()
  await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
  await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
  await expect(page.locator('aside.floating-chat')).toHaveCount(0)
  await page.getByTestId('open-chat').click()
  await expect(page.locator('aside.floating-chat')).toBeVisible({ timeout: 5000 })
}

test.describe('The chat and the page under it', () => {
  test('on a wide window the open chat takes its own space and covers no deck @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await openDecksWithChat(page, 'chatov')
      const covered = await page.evaluate(() => {
        const chat = document.querySelector('aside.floating-chat')!.getBoundingClientRect()
        return Array.from(document.querySelectorAll('[data-testid="decks-create"], .deck-box'))
          .filter((el) => el.getBoundingClientRect().right > chat.left + 1).length
      })
      expect(covered).toBe(0)
    })
  })

  test('the button that opened the chat closes it on a narrow window @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.setViewportSize({ width: 1000, height: 800 })
      await openDecksWithChat(page, 'chatovn')
      const chat = await page.locator('aside.floating-chat').boundingBox()
      expect(chat!.x + chat!.width).toBeLessThanOrEqual(1000)
      await page.getByTestId('open-chat').click()
      await expect(page.locator('aside.floating-chat')).toHaveCount(0)
      await expect(page.getByTestId('decks-create')).toBeVisible()
    })
  })
})

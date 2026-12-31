import { test, expect } from './fixtures'
import { withFakeServer } from './support/fake-backend'
import { proxyPort } from './dual'
import { dismissSetupWizard } from './support/start-game'
import { decksGalleryScenario } from '../fixtures/scenarios/decksGallery'
import { createDeck, mainLines, showDeckTextView } from './support/deck-editor'

const IMG_A = 'https://img.test/m10-bolt.jpg'
const IMG_B = 'https://img.test/lea-bolt.jpg'

function scryfallCard(normal: string) {
  return {
    name: 'Lightning Bolt',
    mana_cost: '{R}',
    cmc: 1,
    type_line: 'Instant',
    colors: ['R'],
    image_uris: { normal, art_crop: normal },
  }
}

test.describe('Printing change refreshes hover preview', () => {
  test('switching edition updates the art in the card panel @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.route('**/api.scryfall.com/cards/m10/146**', (route) =>
        route.fulfill({ json: scryfallCard(IMG_A) }),
      )
      await page.route('**/api.scryfall.com/cards/lea/161**', (route) =>
        route.fulfill({ json: scryfallCard(IMG_B) }),
      )
      await page.route('**/api.scryfall.com/cards/search**', (route) =>
        route.fulfill({
          json: {
            data: [
              { id: 'a', name: 'Lightning Bolt', mana_cost: '{R}', cmc: 1, type_line: 'Instant', colors: ['R'], set: 'm10', set_name: 'Magic 2010', collector_number: '146', released_at: '2009-07-17', rarity: 'common', image_uris: { normal: IMG_A, art_crop: IMG_A } },
              { id: 'b', name: 'Lightning Bolt', mana_cost: '{R}', cmc: 1, type_line: 'Instant', colors: ['R'], set: 'lea', set_name: 'Limited Edition Alpha', collector_number: '161', released_at: '1993-08-05', rarity: 'common', image_uris: { normal: IMG_B, art_crop: IMG_B } },
            ],
          },
        }),
      )

      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `print_${String(Date.now()).slice(-8)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await createDeck(page)
      await showDeckTextView(page)

      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill('4 [M10:146] Lightning Bolt')
      await page.locator('[data-testid="import-submit-btn"]').click()
      const strip = mainLines(page).filter({ hasText: /Lightning Bolt|Relámpago/ })
      await expect(strip).toBeVisible({ timeout: 5000 })
      await expect(page.locator('[data-column="instants"]')).toBeVisible({ timeout: 15000 })

      const preview = page.locator('.card-focus-image')
      await expect(async () => {
        await page.mouse.move(8, 8)
        await strip.hover({ timeout: 5000 })
        await expect(preview).toHaveAttribute('src', IMG_A, { timeout: 3000 })
      }).toPass({ timeout: 15000 })

      await strip.locator('.deck-line-hit').click({ button: 'right' })
      await page.getByRole('menuitem', { name: /impresión|printing/i }).click()
      await expect(page.locator('.printings-modal')).toBeVisible({ timeout: 5000 })
      await page.locator('.printing-card-item', { hasText: 'LEA #161' }).dispatchEvent('click', undefined, { timeout: 15000 })
      await expect(page.locator('.printings-modal')).toBeHidden({ timeout: 5000 })

      await expect(async () => {
        await page.mouse.move(8, 8)
        await strip.hover({ timeout: 5000 })
        await expect(preview).toHaveAttribute('src', IMG_B, { timeout: 3000 })
      }).toPass({ timeout: 15000 })
    })
  })
})

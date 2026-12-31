import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { withFakeServer } from './support/fake-backend'
import { proxyPort } from './dual'
import { dismissSetupWizard } from './support/start-game'
import { decksGalleryScenario } from '../fixtures/scenarios/decksGallery'
import { createDeck, mainLines, openCatalogue, showDeckTextView } from './support/deck-editor'

const IMG = 'https://img.test/m10-bolt.jpg'

function scryfallCard() {
  return {
    name: 'Lightning Bolt',
    mana_cost: '{R}',
    cmc: 1,
    type_line: 'Instant',
    colors: ['R'],
    image_uris: { normal: IMG, art_crop: IMG },
  }
}

async function waitUntilSettled(locator: Locator) {
  let last = ''
  await expect.poll(async () => {
    const box = JSON.stringify(await locator.boundingBox())
    const settled = box === last
    last = box
    return settled
  }, { timeout: 5000, intervals: [100] }).toBe(true)
}

const MOUNTAIN_IMG = 'https://img.test/m10-mountain.jpg'

async function openBuilderWithBolt(page: Page, username: string): Promise<Locator> {
  await page.route('**/api.scryfall.com/cards/m10/146**', (route) => route.fulfill({ json: scryfallCard() }))
  await page.route('**/api.scryfall.com/cards/lea/292**', (route) => route.fulfill({
    json: { ...scryfallCard(), name: 'Mountain', mana_cost: '', cmc: 0, type_line: 'Basic Land — Mountain', image_uris: { normal: MOUNTAIN_IMG, art_crop: MOUNTAIN_IMG } },
  }))
  await page.route('**/api.scryfall.com/cards/search**', (route) =>
    route.fulfill({
      json: {
        data: [
          { id: 'a', name: 'Lightning Bolt', mana_cost: '{R}', cmc: 1, type_line: 'Instant', colors: ['R'], set: 'm10', set_name: 'Magic 2010', collector_number: '146', released_at: '2009-07-17', rarity: 'common', image_uris: { normal: IMG, art_crop: IMG } },
        ],
      },
    }),
  )

  await page.goto(`/?proxyPort=${proxyPort()}`)
  await dismissSetupWizard(page)
  await page.getByPlaceholder(/Usuario|Username/i).fill(username)
  await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
  await page.getByRole('button', { name: /Conectar/i }).click()
  await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
  await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
  await createDeck(page)
  await showDeckTextView(page)

  await page.getByRole('button', { name: /Importar Mazo/i }).click()
  await page.locator('.deck-import-textarea').fill('4 [M10:146] Lightning Bolt\n1 [LEA:292] Mountain')
  await page.locator('[data-testid="import-submit-btn"]').click()
  const strip = mainLines(page).filter({ hasText: /Lightning Bolt|Relámpago/ })
  await expect(strip).toBeVisible({ timeout: 5000 })
  await expect(strip.locator('.deck-line-cost').locator('> *').first()).toBeAttached({ timeout: 15000 })
  await waitUntilSettled(strip)
  return strip
}

test.describe('ACC-9: hover-only information has a keyboard and tap equivalent', () => {
  test('ACC-9: focusing a deck card with the keyboard shows it in the card panel @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      const bolt = await openBuilderWithBolt(page, `a11y_${String(Date.now()).slice(-8)}`)
      const mountain = mainLines(page).filter({ hasText: /Mountain|Montaña/ })
      const panel = page.locator('.card-focus-image')
      await page.mouse.move(8, 8)

      await bolt.locator('.deck-line-hit').focus()
      await expect(panel).toHaveAttribute('src', IMG, { timeout: 15000 })
      await mountain.locator('.deck-line-hit').focus()
      await expect(panel).toHaveAttribute('src', MOUNTAIN_IMG)
    })
  })

  test('ACC-9: focusing a search grid tile shows its preview and blurring hides it @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openBuilderWithBolt(page, `a11y_${String(Date.now()).slice(-8)}`)
      await openCatalogue(page)
      await page.locator('.arena-search-input').fill('bolt')
      const tile = page.locator('.arena-grid-card').first()
      await expect(tile).toBeVisible({ timeout: 15000 })
      await page.mouse.move(8, 8)

      await expect(async () => {
        await tile.evaluate((el) => (el as HTMLElement).blur())
        await tile.focus()
        await expect(page.locator('.arena-floating-preview img').first()).toHaveAttribute('src', IMG, { timeout: 1000 })
      }).toPass({ timeout: 15000 })

      await tile.evaluate((el) => (el as HTMLElement).blur())
      await expect(page.locator('.arena-floating-preview')).toHaveCount(0)
    })
  })

  test.describe('touch', () => {
    test.use({ hasTouch: true })

    test('ACC-9: tapping a deck card shows it in the card panel, whose buttons change the count @decks', async ({ page }) => {
      await withFakeServer(decksGalleryScenario, async () => {
        const bolt = await openBuilderWithBolt(page, `a11y_${String(Date.now()).slice(-8)}`)
        const mountain = mainLines(page).filter({ hasText: /Mountain|Montaña/ })
        const panel = page.locator('.card-focus-image')

        await mountain.locator('.deck-line-hit').tap()
        await expect(panel).toHaveAttribute('src', MOUNTAIN_IMG, { timeout: 15000 })
        await bolt.locator('.deck-line-hit').tap()
        await expect(panel).toHaveAttribute('src', IMG)

        await page.locator('.card-focus-dec').tap()
        await expect(bolt.locator('.deck-line-qty')).toHaveText('3')
        await expect(panel).toHaveAttribute('src', IMG)
      })
    })
  })
})

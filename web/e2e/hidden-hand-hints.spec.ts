import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import type { Page } from '@playwright/test'

fakeOnly()

const LANDS = 'Land cards in your hand: 2'
const SIZE = 'cards in your hand: 5'

type Store = { setState: (s: unknown) => void; setSetting: (k: string, v: unknown) => void; handleMessage: (m: unknown) => void }

/** Ana's permanent as the server sends it to `viewer`, taken in by the client as any other update. */
async function watch(page: Page, viewer: 'ana' | 'luis' | 'nobody'): Promise<void> {
  await page.evaluate(([viewer, lands, size]) => {
    const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
    const field = {
      stove: {
        id: 'stove', name: 'Counting Stove', displayName: 'Counting Stove', manaValue: 3, expansionSetCode: '', cardNumber: '0',
        cardTypes: ['ARTIFACT'], controllerId: 'ana', rules: ['Discard a card: Add {R}.', '<br/><hintstart/>', lands, size],
      },
    }
    const player = (id: string, battlefield: object) => ({ playerId: id, name: id, life: 20, controlled: id === viewer, handCount: 5, libraryCount: 40, battlefield })
    store.setState({ gameId: 'hidden', phase: 'game', game: null, playableIds: [], inspectedCard: null })
    store.handleMessage({
      type: 'event', method: 'GAME_UPDATE', objectId: 'hidden',
      data: { turn: 1, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'ana', players: [player('ana', field), player('luis', {})], myHand: {}, stack: {}, combat: [], canPlayObjects: { objects: {} } },
    })
  }, [viewer, LANDS, SIZE] as const)
}

test.beforeEach(async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
  await page.goto('/?mute=1#/gallery')
  await page.locator('[data-gallery-entry="board:card-values"]').click()
  await page.locator('[data-gallery-collapse]').click()
  await expect(page.locator('.card-slot').first()).toBeVisible({ timeout: 30_000 })
})

for (const { viewer, who, reads } of [
  { viewer: 'ana', who: 'the player who controls the card reads', reads: true },
  { viewer: 'luis', who: 'a rival does not read', reads: false },
  { viewer: 'nobody', who: 'a spectator does not read', reads: false },
] as const) {
  test(`CRD-22: ${who} what it counts in a hand @board`, async ({ page }) => {
    await watch(page, viewer)
    const slot = page.locator('.card-slot[data-card-name="Counting Stove"]')
    await expect(slot.locator('.hint-value-number')).toHaveText(reads ? '2' : '5')

    for (const cardRender of ['image', 'rendered']) {
      await page.evaluate((v) => (globalThis as unknown as { __mageStore: Store }).__mageStore.setSetting('cardRender', v), cardRender)
      await page.mouse.move(2, 2)
      await expect(page.locator('.floating-card-preview')).toHaveCount(0)
      await slot.hover()
      const preview = page.locator('.floating-card-preview')
      await expect(preview).toContainText(SIZE)
      await expect(preview.getByText(LANDS)).toHaveCount(reads ? 1 : 0)
      await page.screenshot({ path: test.info().outputPath(`${viewer}-preview-${cardRender}.png`) })
    }

    await slot.click({ button: 'right' })
    const inspector = page.locator('.card-inspector')
    await expect(inspector).toContainText(SIZE)
    await expect(inspector.getByText(LANDS)).toHaveCount(reads ? 1 : 0)
    await page.screenshot({ path: test.info().outputPath(`${viewer}-inspector.png`) })
  })
}

import { fakeOnly } from './support/fake-mode'
import { test, expect } from './fixtures'
import { quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { cardShapesScenario } from '../fixtures/scenarios/cardShapes'

fakeOnly()

test.describe('card shapes @board', () => {
  test('TST-10, BRD-84: the shapes scenario puts the shapes on the table @board', async ({ page }) => {
    await withFakeServer(cardShapesScenario, async () => {
      const { pageErrors } = await quickStartGame(page, { prefix: 'shape', skipAsks: true })
      for (const name of ['Wizard Class', 'Walk-In Closet', 'Disguise: Unyielding Gatekeeper', 'Manifest', 'Elvish Mystic', 'Insectile Aberration', 'Kenzo the Hardhearted']) {
        await expect(page.locator(`.card-slot[data-card-name="${name}"]`).first(), name).toBeVisible({ timeout: 30_000 })
      }
      await expect(page.locator('.card-mutate-pile')).toHaveCount(2)
      for (const zone of ['.player-zone', '.opponent-zone']) {
        const away = page.locator(`${zone} .card-slot.is-phased-out`)
        await expect(away, 'BRD-84: a phased-out permanent stays in sight on both sides').toHaveAttribute('data-card-name', 'Runeclaw Bear')
        await expect(away.locator('.phased-out-mark')).toBeVisible()
      }
      expect(pageErrors).toEqual([])
    })
  })
})

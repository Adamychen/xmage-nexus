import { fakeOnly } from './support/fake-mode'
import { test, expect } from './fixtures'
import { quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { cardShapesScenario } from '../fixtures/scenarios/cardShapes'

fakeOnly()

test.describe('card shapes @board', () => {
  test('TST-10, BRD-84, BRD-85, BRD-86: the shapes scenario puts the shapes on the table @board', async ({ page }) => {
    await withFakeServer(cardShapesScenario, async () => {
      const { pageErrors } = await quickStartGame(page, { prefix: 'shape', skipAsks: true })
      for (const name of ['Wizard Class', 'Walk-In Closet', 'Disguise: Unyielding Gatekeeper', 'Manifest', 'Elvish Mystic', 'Insectile Aberration', 'Kenzo the Hardhearted']) {
        await expect(page.locator(`.card-slot[data-card-name="${name}"]`).first(), name).toBeVisible({ timeout: 30_000 })
      }
      await expect(page.locator('.card-mutate-pile')).toHaveCount(2)
      const tappedPile = page.locator('.opponent-zone .card-mutate-pile')
      await expect(tappedPile.locator('.card-slot.tapped'), 'BRD-85: the cards under a tapped mutated one turn with it').toHaveCount(2)
      const over = await tappedPile.evaluate((pile) => {
        const next = pile.nextElementSibling!.getBoundingClientRect()
        return Math.max(...[...pile.querySelectorAll('.card-slot')].map((c) => c.getBoundingClientRect().right)) - next.left
      })
      expect(over, 'the pile stays off its neighbour').toBeLessThanOrEqual(1)
      const insect = page.locator('.player-zone .card-slot[data-card-name="Insectile Aberration"]')
      const mark = insect.locator('.card-transform-badge')
      await expect(mark, 'BRD-86: a transformed card says it has another face').toBeVisible()
      const [cardBox, markBox] = [(await insect.boundingBox())!, (await mark.boundingBox())!]
      expect(markBox.y - cardBox.y, 'BRD-86: under the printed name, not over it').toBeGreaterThan(cardBox.height * 0.11)
      for (const zone of ['.player-zone', '.opponent-zone']) {
        const away = page.locator(`${zone} .card-slot.is-phased-out`)
        await expect(away, 'BRD-84: a phased-out permanent stays in sight on both sides').toHaveAttribute('data-card-name', 'Runeclaw Bear')
        await expect(away.locator('.phased-out-mark')).toBeVisible()
      }
      expect(pageErrors).toEqual([])
    })
  })
})

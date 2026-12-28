import { fakeOnly } from './support/fake-mode'
import { test, expect } from './fixtures'
import { quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { cardShapesScenario } from '../fixtures/scenarios/cardShapes'

fakeOnly()

test.describe('card shapes @board', () => {
  test('TST-10: the shapes scenario puts the shapes on the table @board', async ({ page }) => {
    await withFakeServer(cardShapesScenario, async () => {
      const { pageErrors } = await quickStartGame(page, { prefix: 'shape', skipAsks: true })
      for (const name of ['Wizard Class', 'Walk-In Closet', 'Disguise: Unyielding Gatekeeper', 'Manifest', 'Elvish Mystic', 'Insectile Aberration', 'Kenzo the Hardhearted']) {
        await expect(page.locator(`.card-slot[data-card-name="${name}"]`).first(), name).toBeVisible({ timeout: 30_000 })
      }
      await expect(page.locator('.card-mutate-pile')).toHaveCount(2)
      const phasedOut = await page.evaluate(() => {
        type Perm = { name: string; phasedIn?: boolean }
        const view = (window as unknown as { __mageScene?: { gameView?: { players: { battlefield: Record<string, Perm> }[] } } }).__mageScene?.gameView
        return view?.players.flatMap((p) => Object.values(p.battlefield)).filter((p) => p.phasedIn === false).map((p) => p.name)
      })
      expect(phasedOut).toEqual(['Runeclaw Bear'])
      expect(pageErrors).toEqual([])
    })
  })
})

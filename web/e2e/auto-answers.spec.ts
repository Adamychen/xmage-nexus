import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { openGameSettings, quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { autoAnswersScenario } from '../fixtures/scenarios/autoAnswers'
fakeOnly()

test.describe('Auto-answers', { tag: '@autoanswers' }, () => {
  test('SET-8: remember checkbox auto-answers the repeat and Settings forgets it', async ({ page }) => {
    await withFakeServer(autoAnswersScenario, async () => {
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'aa',
        skipAsks: true,
      })
      expect(pageErrors).toEqual([])

      // PRM-18/PRM-19: the ask is a bare strip with the second key and the remember box now.
      const dialog = page.locator('.ask-prompt-bar')
      await expect(dialog).toBeVisible()
      // PRM-18: the question itself is read across the board now, not inside the bar.
      await expect(page.getByTestId('board-order')).toContainText('Would you like to draw a card?')
      const remember = dialog.locator('.feedback-remember-answer input')
      await expect(remember).toBeVisible()
      await remember.check()
      await page.getByTestId('prompt-action').click()

      await expect(dialog).toBeHidden({ timeout: 5000 })
      await page.waitForTimeout(1500)
      await expect(dialog).toBeHidden()

      const rules = (await openGameSettings(page)).locator('[data-setting="auto-answers"]')
      await expect(rules.locator('.settings-group-title')).toContainText('(1)')
      const row = rules.getByTestId('settings-auto-answers-row')
      await expect(row).toContainText('would you like to draw a card?')
      await expect(row).toContainText('Sí')
      await row.getByRole('button').click()
      await expect(rules.locator('.settings-group-title')).toContainText('(0)')
    })
  })
})

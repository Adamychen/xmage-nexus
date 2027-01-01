import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { parseSent, sentOf } from './support/frames'
import { autoAnswersScenario } from '../fixtures/scenarios/autoAnswers'
fakeOnly()

test('KEY-7: 1 and 2 answer a yes/no right after a click on the board @prompts', async ({ page }) => {
  await withFakeServer(autoAnswersScenario, async () => {
    const { pageErrors } = await quickStartGame(page, { prefix: 'dg', skipAsks: true })
    const answers = () => parseSent(sentOf(page)).filter((s) => s.action === 'sendPlayerBoolean').map((s) => s.args?.value)
    const ask = page.locator('.ask-prompt-bar')
    const clickBoard = async () => {
      await page.locator('.board-wrap').click({ position: { x: 500, y: 330 } })
      expect(await ask.evaluate((bar) => bar.contains(document.activeElement))).toBe(false)
    }

    await expect(ask).toBeVisible()
    await clickBoard()
    const first = await page.getByTestId('prompt-action').elementHandle()
    await page.keyboard.press('1')
    await expect.poll(answers).toEqual([true])

    // The scenario asks the same again: a new question, answered by its own press.
    await expect.poll(() => first!.evaluate((el) => el.isConnected)).toBe(false)
    await expect(page.getByTestId('prompt-action')).toBeEnabled()
    await clickBoard()
    await page.keyboard.press('2')
    await expect.poll(answers).toEqual([true, false])
    await expect(ask).toBeHidden()
    expect(pageErrors).toEqual([])
  })
})

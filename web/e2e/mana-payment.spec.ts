import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { openGameSettings, quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { manaFullHandScenario, manaPaymentScenario, MANA_ACTIONS, MANA_TYPES, MANA_PREFS } from '../fixtures/scenarios/manaPayment'
fakeOnly()

/** The player's pools on screen, and what lies on top of any of their symbols. */
async function poolOnScreen(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const own = Array.from(document.querySelectorAll('.mana-inline')).filter(
      (el) => el.getBoundingClientRect().width > 0 && !el.closest('.opponent-zone'),
    )
    const symbols = own.flatMap((el) => Array.from(el.querySelectorAll('.mana-inline-pip')))
    const covered = symbols.flatMap((el) => {
      const r = el.getBoundingClientRect()
      const top = document.elementsFromPoint(r.x + r.width / 2, r.y + r.height / 2)[0]
      return top && el.contains(top) ? [] : [top?.className ?? 'off screen']
    })
    return { pools: own.length, symbols: symbols.length, covered }
  })
}

test.describe('Mana payment prefs', { tag: '@manapayment' }, () => {
  test('MNA-4: syncs prefs on game start and toggles send server actions', async ({ page }) => {
    MANA_ACTIONS.length = 0
    await withFakeServer(manaPaymentScenario, async () => {
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'mp',
        skipAsks: true,
      })
      expect(pageErrors).toEqual([])

      await expect.poll(() => MANA_ACTIONS.length, { timeout: 5000 }).toBeGreaterThanOrEqual(3)
      expect(MANA_ACTIONS).toContain('MANA_AUTO_PAYMENT_ON')
      expect(MANA_ACTIONS).toContain('MANA_AUTO_PAYMENT_RESTRICTED_ON')
      expect(MANA_ACTIONS).toContain('USE_FIRST_MANA_ABILITY_OFF')

      const gameplay = await openGameSettings(page)
      const auto = gameplay.locator('[data-setting="mana-auto"] [role="switch"]')
      await expect(auto).toBeChecked()
      const before = MANA_ACTIONS.length
      await auto.click()
      await expect.poll(() => MANA_ACTIONS.slice(before), { timeout: 5000 }).toEqual(['MANA_AUTO_PAYMENT_OFF'])

      const restricted = gameplay.locator('[data-setting="mana-restricted"] [role="switch"]')
      await expect(restricted).toBeChecked()
      const before2 = MANA_ACTIONS.length
      await restricted.click()
      await expect.poll(() => MANA_ACTIONS.slice(before2), { timeout: 5000 }).toEqual(['MANA_AUTO_PAYMENT_RESTRICTED_OFF'])
    })
  })

  test('MNA-3: pool pips pay mana manually via sendPlayerManaType', async ({ page }) => {
    MANA_TYPES.length = 0
    await withFakeServer(manaPaymentScenario, async () => {
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'mp',
        skipAsks: true,
      })
      expect(pageErrors).toEqual([])

      // MNA-12: the own pool lives in the dock, over the action button.
      await page.locator('[data-testid="game-dock-pool"] [data-testid="mana-pay-R"]').click()
      await expect.poll(() => MANA_TYPES.length, { timeout: 5000 }).toBeGreaterThan(0)
      expect(MANA_TYPES[0]).toEqual({ playerId: 'human-1', manaType: 'RED' })
    })
  })

  for (const [width, height] of [[1280, 800], [1366, 768], [1920, 1080]] as const) {
    test(`MNA-12: a full hand never covers the floating mana at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await withFakeServer(manaFullHandScenario, async () => {
        const { pageErrors } = await quickStartGame(page, { prefix: 'mp', skipAsks: true })
        await expect(page.locator('.hand-bar .hand-card')).toHaveCount(7)
        await expect.poll(() => poolOnScreen(page)).toEqual({ pools: 1, symbols: 6, covered: [] })

        const place = await page.evaluate(() => {
          const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
          return { pool: box('[data-testid="game-dock-pool"] .mana-inline'), row: box('.game-dock-row') }
        })
        expect(place.pool.right, 'flush with the button').toBeCloseTo(place.row.right, 0)
        expect(place.pool.bottom, 'and above it').toBeLessThanOrEqual(place.row.top)

        // During a payment the same place holds the one pool there is, still above what the dock grew.
        await page.locator('[data-testid="game-dock-pool"] [data-testid="mana-pay-R"]').click()
        await expect(page.getByTestId('game-dock-action-slot')).toBeVisible()
        await expect.poll(() => poolOnScreen(page)).toEqual({ pools: 1, symbols: 6, covered: [] })
        expect(pageErrors).toEqual([])
      })
    })
  }

  test('MNA-5: confirm switch syncs the server flag and pass goes straight through', async ({ page }) => {
    MANA_PREFS.length = 0
    await withFakeServer(manaPaymentScenario, async () => {
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'mp',
        skipAsks: true,
      })
      expect(pageErrors).toEqual([])

      await expect.poll(() => MANA_PREFS.length, { timeout: 5000 }).toBeGreaterThan(0)
      expect(MANA_PREFS[0]).toBe(true)

      await page.locator('.big-action-btn.interactive').click()
      await page.waitForTimeout(800)
      await expect(page.locator('.mana-confirm-dialog')).toHaveCount(0)

      const confirmPref = (await openGameSettings(page)).locator('[data-setting="mana-confirm"] [role="switch"]')
      await expect(confirmPref).toBeChecked()
      await confirmPref.click()
      await expect.poll(() => MANA_PREFS.length, { timeout: 5000 }).toBeGreaterThan(1)
      expect(MANA_PREFS[MANA_PREFS.length - 1]).toBe(false)
    })
  })
})

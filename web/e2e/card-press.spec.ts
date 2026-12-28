import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { spellsScenario } from '../fixtures/scenarios/spells'
import { stackTargetScenario } from '../fixtures/scenarios/stackTarget'
import type { Scenario } from '../fixtures/fake'
import type { Page } from '@playwright/test'

fakeOnly()

/** Holds every answer from Scryfall until the returned function is called. */
async function holdArt(page: Page): Promise<() => void> {
  let release = () => {}
  const released = new Promise<void>((resolve) => { release = resolve })
  await page.route('**/api.scryfall.com/**', async (route) => {
    await released
    await route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: { object: 'card', name: 'Probe', image_uris: { normal: 'https://cards.scryfall.io/normal/front/p/r/probe.svg' } },
    }).catch(() => {})
  })
  await page.route('**/cards.scryfall.io/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="100%" height="100%" fill="#9ecbff"/></svg>' }),
  )
  return release
}

const PLACES: Array<{ where: string; scenario: () => Scenario; card: string; empty: string }> = [
  { where: 'on the stack', scenario: stackTargetScenario, card: '.stack-card[data-card-id="stack-growth"]', empty: '.stack-thumb-placeholder' },
  { where: 'in hand', scenario: () => spellsScenario('blaze'), card: '.hand-bar .card-slot.playable[data-card-name="Blaze"]', empty: '.card-placeholder' },
]

for (const { where, scenario, card, empty } of PLACES) {
  test(`CRD-18: a card ${where} takes the click when its art arrives in the middle of the press`, async ({ page }) => {
    const release = await holdArt(page)
    await withFakeServer(scenario, async () => {
      const { pageErrors, sent } = await quickStartGame(page, { prefix: 'cp', skipAsks: true })
      const target = page.locator(card).first()
      await expect(target.locator(empty), 'the card has no art yet').toBeVisible({ timeout: 30_000 })
      const id = await target.getAttribute('data-card-id')

      await target.hover()
      await page.mouse.down()
      release()
      await expect(target.locator('img').first(), 'the art arrives with the button held').toBeAttached({ timeout: 20_000 })
      await page.mouse.up()

      const clicks = () => sent.filter((f) => f?.action === 'sendPlayerUUID' && (f.args as { value?: string }).value === id).length
      await expect.poll(clicks, 'the click reaches the server').toBe(1)
      expect(pageErrors).toEqual([])
    })
  })
}

import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { cleanupUser } from './cleanup'
import { login } from './support/start-game'
import { FakeServer } from '../fixtures/fake'
import { finishedMatchesScenario } from '../fixtures/scenarios/finishedMatches'
import { FAKE_MODE } from './dual'
import { getFakePort, setFakePort } from './support/fake-port'

// 2026-09-14 regression: the History panel overflowed `.lobby-main`
// (overflow:hidden) and the list could not be scrolled.

const historyTest = test.extend<{ historyServer: FakeServer | null }>({
  historyServer: [
    async ({}, use) => {
      if (!FAKE_MODE) {
        await use(null)
        return
      }
      const server = await FakeServer.start(0, () => finishedMatchesScenario())
      const previousPort = getFakePort()
      setFakePort(server.port)
      try {
        await use(server)
      } finally {
        try {
          await server.stop()
        } finally {
          setFakePort(previousPort)
        }
      }
    },
    { scope: 'test' },
  ],
})

async function openServerMatches(page: Page) {
  await page.getByRole('button', { name: /^Historial$/ }).click()
  await page.getByRole('tab', { name: 'Partidas del servidor' }).click()
  await expect(page.locator('.finished-matches-panel')).toBeVisible({ timeout: 10_000 })
}

historyTest(
  'historial: la lista de partidas terminadas se desplaza hasta la última',
  { tag: '@history' },
  async ({ page, historyServer }) => {
    void historyServer
    const username = `hist-${String(Date.now()).slice(-9)}`
    cleanupUser(username)

    await login(page, username)
    await openServerMatches(page)

    const list = page.locator('.history-scroll')
    const rows = page.locator('.finished-matches-panel .match-row')
    await expect(rows).toHaveCount(14)

    if (FAKE_MODE) {
      const pod = rows.filter({ hasText: 'Ari' }).filter({ hasText: 'Dora' })
      await expect(pod).toHaveCount(1)
      await pod.click()
      const details = page.locator('.match-details')
      await expect(details).toBeVisible()
      for (const name of ['Ari', 'Bea', 'Cid', 'Dora']) {
        await expect(details.locator('.match-details-player', { hasText: name })).toBeVisible()
      }
      await page.keyboard.press('Escape')
      await expect(details).toHaveCount(0)
    }

    const metrics = await list.evaluate((el) => ({
      scrollH: el.scrollHeight,
      clientH: el.clientHeight,
      overflowY: getComputedStyle(el).overflowY,
    }))
    expect(metrics.overflowY).toBe('auto')
    expect(metrics.scrollH).toBeGreaterThan(metrics.clientH)

    await list.evaluate((el) => { el.scrollTop = el.scrollHeight })
    const scrollTop = await list.evaluate((el) => el.scrollTop)
    expect(scrollTop).toBeGreaterThan(0)
    await expect(rows.last()).toBeVisible()
  },
)

historyTest(
  'historial: the title and the replay button stay inside the toolbar and keyboard focus has no ring',
  { tag: '@history' },
  async ({ page, historyServer }) => {
    void historyServer
    const username = `hist-${String(Date.now()).slice(-9)}`
    cleanupUser(username)

    await login(page, username)
    await openServerMatches(page)

    const toolbar = await page.locator('.history .menu-toolbar').boundingBox()
    const title = await page.locator('.history .menu-title').boundingBox()
    const replay = await page.getByTestId('replay-open').boundingBox()
    expect(toolbar && title && replay).toBeTruthy()
    expect(title!.x).toBeGreaterThanOrEqual(toolbar!.x - 1)
    expect(replay!.x + replay!.width).toBeLessThanOrEqual(toolbar!.x + toolbar!.width + 1)

    await page.getByRole('tab', { name: 'Partidas del servidor' }).focus()
    await page.keyboard.press('ArrowLeft')
    const ratesTab = page.getByRole('tab', { name: '% de victorias' })
    await expect(ratesTab).toBeFocused()
    const boxShadow = await ratesTab.evaluate((el) => getComputedStyle(el).boxShadow)
    expect(boxShadow).toBe('none')
  },
)

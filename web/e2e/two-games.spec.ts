import type { Page } from '@playwright/test'
import { fakeOnly } from './support/fake-mode'
import { test, expect } from './fixtures'
import { withFakeServer } from './support/fake-backend'
import { parseSent } from './support/frames'
import { installCapture, login, type CaptureBuffers } from './support/start-game'
import { TwoGames, type GameKey } from '../fixtures/scenarios/twoGames'

fakeOnly()

const tab = (page: Page, key: GameKey) => page.getByTestId(`match-tab-${key}`)
const card = (page: Page, key: GameKey) => page.locator(`[data-card-id="hand-${key}"]`).first()
const YOUR_TURN = /Tu turno|Your turn/i

async function playTwo(page: Page, rivals: ConstructorParameters<typeof TwoGames>[0] | undefined, run: (two: TwoGames, capture: CaptureBuffers) => Promise<void>) {
  const two = new TwoGames(rivals)
  const capture: CaptureBuffers = { frames: [], sent: [], pageErrors: [] }
  await withFakeServer(() => two.scenario(), async () => {
    installCapture(page, capture)
    await login(page, 'twogames')
    two.start('A', 3)
    await expect(page.locator('.arena-board').first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('match-switcher')).toHaveCount(0)
    two.start('B', 8)
    await expect(page.getByTestId('match-switcher')).toBeVisible()
    await run(two, capture)
    const conceded = parseSent(capture.sent).filter((f) => f.action === 'quitMatch' || f.args?.action === 'CONCEDE')
    expect(conceded, 'nothing may concede').toEqual([])
    expect(capture.pageErrors.map(String)).toEqual([])
  })
}

test('GME-3, GME-5: two games, one marked while the other is played, and back', async ({ page }, info) => {
  await playTwo(page, undefined, async (two) => {
    await expect(tab(page, 'A')).toHaveAttribute('aria-current', 'true')
    await expect(page.getByTestId('game-status')).toContainText('3')

    two.ask('B', 'Draw from B?')
    await expect(tab(page, 'B')).toContainText(YOUR_TURN)
    await expect(page.getByTestId('game-status')).toContainText('3')
    await expect(page.getByText('Draw from B?')).toHaveCount(0)
    await page.screenshot({ path: info.outputPath('marked.png') })

    await tab(page, 'B').click()
    await expect(page.getByTestId('game-status')).toContainText('8')
    await expect(page.getByText('Draw from B?').first()).toBeVisible()
    await expect(card(page, 'B')).toBeVisible()
    await expect(card(page, 'A')).toHaveCount(0)
    await expect(tab(page, 'B')).not.toContainText(YOUR_TURN)

    await tab(page, 'A').click()
    await expect(page.getByTestId('game-status')).toContainText('3')
    await expect(page.getByText('Draw from B?')).toHaveCount(0)
    await expect(tab(page, 'B')).toContainText(YOUR_TURN)
    await expect(card(page, 'A')).toBeVisible()
  })
})

test('GME-7: the lobby keeps the game, says it waits, and goes back to it', async ({ page }, info) => {
  await playTwo(page, undefined, async (two) => {
    await page.getByTestId('game-menu-btn').click()
    await page.getByTestId('game-menu-lobby').click()
    const bar = page.getByTestId('active-tables-bar')
    two.lobby()
    await expect(bar).toBeVisible()
    two.ask('A', 'Draw from A?')
    const row = bar.locator('[data-table-id="table-A"]')
    await expect(row.getByTestId('active-table-your-turn')).toBeVisible()
    await expect(bar.getByTestId('active-table-your-turn')).toHaveCount(1)
    await page.screenshot({ path: info.outputPath('lobby.png') })
    await row.getByTestId('btn-resume').click()
    await expect(page.getByText('Draw from A?').first()).toBeVisible()
    await expect(page.getByTestId('game-status')).toContainText('3')
  })
})

test('GME-7: a reload brings back the board and the mark of the other game', async ({ page }) => {
  await playTwo(page, undefined, async (two) => {
    two.ask('B', 'Draw from B?')
    await expect(tab(page, 'B')).toContainText(YOUR_TURN)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('game-status')).toContainText('3', { timeout: 30_000 })
    await expect(tab(page, 'B')).toContainText(YOUR_TURN)
  })
})

test('GME-3: another game that asks is reachable from the sideboard and while waiting for the rival', async ({ page }, info) => {
  await playTwo(page, undefined, async (two) => {
    two.sideboard('A')
    await page.locator('.end-dialog').getByRole('button', { name: /Cerrar|Close/i }).last().click()
    const board = page.locator('.sideboard-screen')
    await expect(board).toBeVisible()
    two.ask('B', 'Draw from B?')
    await expect(board.getByTestId('match-tab-B')).toContainText(YOUR_TURN)
    await page.screenshot({ path: info.outputPath('sideboard.png') })
    await board.getByTestId('match-tab-B').click()
    await expect(page.getByText('Draw from B?').first()).toBeVisible()
    await expect(board).toHaveCount(0)

    await tab(page, 'A').click()
    await expect(board).toBeVisible()
    await board.locator('.sideboard-footer .ui-btn--primary').click()
    await expect(page.locator('.sideboard-waiting')).toBeVisible()
    await page.screenshot({ path: info.outputPath('waiting.png') })
    await board.getByTestId('match-tab-B').click()
    await expect(page.getByText('Draw from B?').first()).toBeVisible()
  })
})

for (const [name, viewport] of [
  ['laptop', { width: 1280, height: 720 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`GME-3: the switcher fits the strip of a four-player game on a ${name}`, async ({ page }, info) => {
    await page.setViewportSize(viewport)
    await playTwo(page, { A: ['TigerShark', 'arackyno', 'SpartanWarrior'], B: ['LongestName14c'] }, async (two) => {
      two.ask('B', 'Draw from B?')
      const shown = page.getByTestId('match-switcher-btn').or(tab(page, 'B')).first()
      await expect(shown).toBeVisible()
      await page.screenshot({ path: info.outputPath(`strip-${name}.png`) })
      const problems = await page.evaluate(() => {
        const out: string[] = []
        const strip = document.querySelector('.game-strip')!.getBoundingClientRect()
        const parts = ['.game-strip-left', '.game-strip-center', '.game-strip-right'].map((sel) => {
          const box = document.querySelector(sel)!.getBoundingClientRect()
          if (box.left < strip.left - 1 || box.right > strip.right + 1) out.push(`${sel} leaves the strip`)
          return { sel, box }
        })
        for (let i = 1; i < parts.length; i++) {
          if (parts[i].box.left < parts[i - 1].box.right - 1) out.push(`${parts[i].sel} overlaps ${parts[i - 1].sel}`)
        }
        const switcher = document.querySelector('.match-switcher')!.getBoundingClientRect()
        if (switcher.left < strip.left - 1 || switcher.right > parts[2].box.left + 1) out.push('the switcher runs under the menu or out of the strip')
        for (const x of [switcher.left + 6, (switcher.left + switcher.right) / 2, switcher.right - 6]) {
          const hit = document.elementFromPoint(x, (switcher.top + switcher.bottom) / 2)
          if (!hit?.closest('.match-switcher')) out.push(`the switcher is covered by ${hit?.className}`)
        }
        for (const el of document.querySelectorAll<HTMLElement>('.match-tabs .match-tab, .match-switcher-menu .ui-btn')) {
          if (el.scrollWidth > el.clientWidth + 1) out.push(`clipped: ${el.textContent}`)
        }
        return out
      })
      expect(problems).toEqual([])
      if (await page.getByTestId('match-switcher-btn').isVisible()) await page.getByTestId('match-switcher-btn').click()
      await tab(page, 'B').click()
      await expect(page.getByText('Draw from B?').first()).toBeVisible()
    })
  })
}

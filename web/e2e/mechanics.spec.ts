import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from './fixtures'
import { blockLocalizedEnrich, fakeOnly } from './support/fake-mode'
import { quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { dismissInfoWindows } from './support/info-windows'
import { mechanicsScenario } from '../fixtures/scenarios/mechanics'
fakeOnly()

const SHOTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots')

test.describe('Mechanics & Reminder Tray Widget', { tag: '@mechanics' }, () => {
  test('sagas, planeswalkers and battles dock in the marquee dock @mechanics', async ({ page }) => {
    await withFakeServer(mechanicsScenario, async () => {
      await blockLocalizedEnrich(page)
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'mechq',
      })

      const myZone = page.locator('.player-zone:not(.mirrored)')
      await expect(myZone).toBeVisible({ timeout: 30_000 })

      const dock = myZone.locator('[data-testid="marquee-band"]')
      await expect(dock, 'dock marquee visible').toBeVisible({ timeout: 30_000 })
      await expect(dock.locator('.card-slot', { hasText: 'Jace' })).toHaveCount(1)
      await expect(dock.locator('.card-slot', { hasText: 'Invasion of Zendikar' })).toHaveCount(1)

      // Bard Class (encantamiento normal) se queda en la banda de permanentes.
      await expect(myZone.locator('[data-testid="others-band"] .card-slot', { hasText: 'Bard Class' })).toHaveCount(1)
      await expect(myZone.locator('[data-testid="others-band"] .card-slot', { hasText: 'Jace' })).toHaveCount(0)

      expect(pageErrors).toEqual([])
    })
  })

  test('BRD-41: an attached card peeks as itself, and its preview opens from that strip @mechanics', async ({ page }) => {
    await withFakeServer(mechanicsScenario, async () => {
      await blockLocalizedEnrich(page)
      const { pageErrors } = await quickStartGame(page, { prefix: 'mechat' })
      await dismissInfoWindows(page)

      const rancor = page.locator('.attachment-subcard[data-card-id="aura1"]')
      await expect(rancor).toBeVisible({ timeout: 30_000 })

      // The strip is the card itself, never a tab with its name written sideways.
      const tab = await rancor.evaluate((el) => getComputedStyle(el, '::after').content)
      expect(tab, 'the strip draws no text of its own').not.toContain('Rancor')

      // A whole card behind its host, pushed out by the one step the row reserves.
      const geom = await rancor.evaluate((el) => {
        const group = el.closest('.card-attachment-group') as HTMLElement
        const style = getComputedStyle(group)
        return {
          left: parseFloat(getComputedStyle(el).left),
          width: el.getBoundingClientRect().width,
          step: parseFloat(style.getPropertyValue('--attach-step')),
          cardW: parseFloat(style.getPropertyValue('--card-w')),
        }
      })
      expect(Math.abs(geom.left - geom.step), `pushed out ${geom.left} of ${geom.step}`).toBeLessThanOrEqual(1)
      expect(Math.abs(geom.width - geom.cardW), `a whole card wide: ${geom.width} of ${geom.cardW}`).toBeLessThanOrEqual(1)

      // Only that strip answers the pointer: the host covers the rest of the card.
      await rancor.hover({ position: { x: geom.width - geom.step / 2, y: 20 } })
      await expect(page.locator('.floating-card-preview')).toBeVisible({ timeout: 10_000 })

      expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
    })
  })

  test('mana pool is inline (never a dropdown) and hides the zero colours @mechanics', async ({ page }) => {
    await withFakeServer(mechanicsScenario, async () => {
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'mechm',
      })

      const myZone = page.locator('.player-zone:not(.mirrored)')
      await expect(myZone).toBeVisible({ timeout: 30_000 })

      // MNA-12: this scenario floats no mana, so the slot over the action button is there and empty.
      const slot = page.getByTestId('game-dock-pool')
      await expect(slot, 'the pool has its slot in the dock').toHaveCount(1, { timeout: 30_000 })
      await expect(slot.locator('.mana-inline')).toHaveCount(0)
      // La garantía original del test: nunca vuelve a ser un desplegable.
      await expect(myZone.locator('.resource-mana')).toHaveCount(0)
      await expect(myZone.locator('.mana-breakdown')).toHaveCount(0)

      const shotsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots', 'mana-unified')
      fs.mkdirSync(shotsDir, { recursive: true })
      await page.screenshot({ path: path.join(shotsDir, 'mana-inline.png') })

      expect(pageErrors).toEqual([])
    })
  })

  test('BRD-78, BRD-79: what each player has in play is a plaque that reads itself', async ({ page }) => {
    fs.mkdirSync(SHOTS_DIR, { recursive: true })

    await withFakeServer(mechanicsScenario, async () => {
      const { pageErrors } = await quickStartGame(page, {
        prefix: 'mech',
      })

      expect(pageErrors).toEqual([])
      // the scenario reveals a card, which latches its viewer open over the board; the Shock it
      // reveals is still asserted below, in the opponent's zone, where the server puts it
      await dismissInfoWindows(page)

      const mine = page.locator('.player-zone:not(.mirrored)').getByTestId('plaque-column')
      const theirs = page.locator('.opponent-zone').getByTestId('plaque-column')
      const kinds = (column: typeof mine) => column.locator('.plaque').evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.plaque))
      expect(await kinds(mine)).toEqual(['ring', 'blessing', 'daynight', 'monarch', 'dungeon'])
      expect(await kinds(theirs)).toEqual(['emblem', 'initiative'])
      await expect(page.locator('.player-info-bar .badge')).toHaveCount(0)
      await expect(page.locator('.game-strip-right .drawer-toggle')).toHaveCount(2)
      await page.screenshot({ path: path.join(SHOTS_DIR, 'mechanics-01-board-initial.png') })

      const detail = page.getByTestId('plaque-detail')
      await mine.locator('[data-plaque="ring"]').hover()
      await expect(detail).toContainText('El Anillo te tienta')
      await expect(detail).toContainText('Samwise Gamgee')
      await expect(detail.locator('.ring-level-card.current .level-num')).toHaveText('2.')

      await mine.locator('[data-plaque="dungeon"]').hover()
      await expect(detail).toContainText('Undercity')
      await expect(detail.locator('.dungeon-room-node.active-room')).toBeVisible()
      await page.screenshot({ path: path.join(SHOTS_DIR, 'mechanics-03-dungeon.png') })

      await mine.locator('[data-plaque="daynight"]').hover()
      await expect(detail).toContainText('NOCHE')
      await mine.locator('[data-plaque="monarch"]').hover()
      await expect(detail).toContainText('El Monarca')
      await page.mouse.move(640, 5)
      await expect(detail).toHaveCount(0)

      // 7. Implemented-but-previously-untested mechanics coverage
      // Planeswalker loyalty badge
      await expect(page.locator('.loyalty-badge').first()).toBeVisible()
      // Battle defense badge
      await expect(page.locator('.defense-badge').first()).toBeVisible()
      // Token rendering on the battlefield
      await expect(page.locator('.card-slot[data-card-name="Treasure Token"]').first()).toBeVisible()
      // Commander zone
      await expect(page.locator('.commander-slot').first()).toBeVisible()
      // Attached aura/equipment (opponent creature with attachment)
      await expect(page.locator('.opponent-zone .attachment-subcard').first()).toBeVisible()
      // Revealed / known hand (opponent)
      await expect(page.locator('.opponent-zone [data-card-name="Shock"]').first()).toBeVisible()
      // Revealed top of library (scry/mill support)
      await expect(page.locator('.player-zone [data-testid="pile-card-library"] .pile-card-face').first()).toBeVisible()

      // Full board screenshot
      const finalFullShot = await page.screenshot({ fullPage: true })
      fs.writeFileSync(path.join(SHOTS_DIR, 'mechanics-06-full-showcase.png'), finalFullShot)
    })
  })
})

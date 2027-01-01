import { fakeOnly } from './support/fake-mode'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { combatMultiBlockScenario, splitBlockerId, SPLIT_ATTACKER_ID, type MultiBlockOptions } from '../fixtures/scenarios/combatMultiBlock'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { sceneClick, waitScene } from './support/scene'
fakeOnly()
const SHOTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots')

test('combate multi-bloqueador: declaración de múltiples bloqueadores y distribución de daño @combat', async ({ page }) => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true })

  await withFakeServer(() => combatMultiBlockScenario(), async () => {
    const { pageErrors } = await quickStartGame(page, {
      prefix: 'cmb',
      skipCombat: true,
    })

    // 1. Declaración de Atacante (Colossal Dreadmaw)
    await waitScene(page, 'combat', (c) => c.active && c.mode === 'attack', 'ventana de ataque', 20_000)
    expect(await sceneClick(page, SPLIT_ATTACKER_ID), 'clic para declarar atacante').toBeTruthy()

    // Confirmar atacantes
    await page.getByTestId('prompt-action').first().click()

    // 2. Sim declara 2 bloqueadores (Grizzly Bears y Raging Goblin)
    // Captura 7: Flechas de bloqueo múltiples convergiendo en Colossal Dreadmaw
    await page.waitForTimeout(400)
    const multiBlockShot = await page.screenshot({ fullPage: true })
    fs.writeFileSync(path.join(SHOTS_DIR, 'combat-07-multiple-blockers-declared.png'), multiBlockShot)

    // 3. Aparece el diálogo de Distribución de Daño (Multi-Amount)
    const multiAmountDialog = page.locator('.feedback-multi-amount-wrap')
    await expect(multiAmountDialog).toBeVisible({ timeout: 10_000 })
    await expect(page.locator('.feedback-dialog')).toContainText('Colossal Dreadmaw')

    // Captura 9: Diálogo de asignación numérica de daño de combate
    await page.waitForTimeout(200)
    const damageShot = await page.screenshot({ fullPage: true })
    fs.writeFileSync(path.join(SHOTS_DIR, 'combat-09-damage-distribution-amounts.png'), damageShot)

    // Enviar asignación de daño
    await page.locator('.feedback-multi-amount-wrap button.ui-btn--primary').click()

    // 4. Resolución de daño: los bloqueadores son destruidos
    await expect(page.locator('.feedback-dialog')).toBeHidden({ timeout: 5_000 })
    await page.waitForTimeout(300)
    const resolvedShot = await page.screenshot({ fullPage: true })
    fs.writeFileSync(path.join(SHOTS_DIR, 'combat-10-multi-block-resolved.png'), resolvedShot)

    expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
  })
})

const RABBIT = { name: 'Rabbit Token', power: 1, toughness: 1, isToken: true, expansionSetCode: 'BLB' }
const rabbits = (count: number) => Array.from({ length: count }, () => RABBIT)

/** Attacks with an 8/8, lets the sim block it and waits for the question about its damage. */
async function askSplit(page: Page, options: MultiBlockOptions, run: () => Promise<void>) {
  await withFakeServer(() => combatMultiBlockScenario({ attacker: { name: 'Terra Stomper', power: 8, toughness: 8 }, ...options }), async () => {
    const { pageErrors } = await quickStartGame(page, { prefix: 'cmb', skipCombat: true })
    await waitScene(page, 'combat', (c) => c.active && c.mode === 'attack', 'attack window', 20_000)
    expect(await sceneClick(page, SPLIT_ATTACKER_ID)).toBeTruthy()
    await page.getByTestId('prompt-action').filter({ hasText: /Confirmar 1/i }).click()
    await expect(page.locator('.feedback-multi-amount-wrap')).toBeVisible({ timeout: 10_000 })
    await run()
    expect(pageErrors.map(String)).toEqual([])
  })
}

const row = (page: Page, index: number) => page.locator('.multi-amount-row').nth(index)
const confirmButton = (page: Page) => page.locator('.feedback-multi-amount-wrap .arena-generic-primary')
const lit = (page: Page) =>
  page.locator('.card-slot[data-pointed]').evaluateAll((slots) => slots.map((slot) => slot.getAttribute('data-card-id')))

test('CMB-8: an 8/8 blocked by six equal tokens never deals more than 8 @combat', async ({ page }) => {
  const answers: string[] = []
  await askSplit(page, { blockers: rabbits(6), answers }, async () => {
    const total = page.getByTestId('split-total')
    await expect(page.locator('.feedback-dialog')).toContainText('Terra Stomper (8/8)')
    await expect(page.locator('.multi-stepper-val')).toHaveText(['3', '1', '1', '1', '1', '1'])
    for (const more of await page.locator('.multi-stepper-more').all()) await expect(more).toBeDisabled()

    await row(page, 0).locator('.multi-stepper-less').click()
    await expect(total).toContainText('7 de 8')
    await expect(confirmButton(page)).toBeDisabled()
    await row(page, 5).locator('.multi-stepper-more').click()
    await expect(row(page, 5).locator('.multi-stepper-more')).toBeDisabled()

    // The row pointed at lights its own token, in sight next to the dialog.
    await row(page, 5).hover()
    await expect.poll(() => lit(page)).toEqual([splitBlockerId(5)])
    const token = (await page.locator(`.card-slot[data-pointed]`).boundingBox())!
    const list = (await page.locator('.feedback-multi-list').boundingBox())!
    expect(token.x + token.width, 'the lit token is not under the dialog').toBeLessThanOrEqual(list.x)

    await confirmButton(page).click()
    await expect(page.locator('.feedback-dialog')).toBeHidden({ timeout: 5_000 })
    expect(answers).toEqual(['2 1 1 1 1 2'])
  })
})

test('FX-6, CMB-6: nothing strikes until the damage has been shared out @combat', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __ghosts: number }
    w.__ghosts = 0
    document.addEventListener('DOMContentLoaded', () => {
      new MutationObserver((mutations) => {
        for (const m of mutations) m.addedNodes.forEach((n) => { if (n instanceof HTMLElement && n.classList.contains('combat-strike-ghost')) w.__ghosts++ })
      }).observe(document.body, { childList: true, subtree: true })
    })
  })
  const ghosts = () => page.evaluate(() => (window as unknown as { __ghosts: number }).__ghosts)
  await askSplit(page, { blockers: rabbits(6) }, async () => {
    await page.waitForTimeout(1000)
    expect(await ghosts(), 'the question is still open').toBe(0)
    await confirmButton(page).click()
    await expect.poll(ghosts, { timeout: 5_000 }).toBeGreaterThan(0)
  })
})

test('CMB-8: with trample the dialog counts what goes to the defender, with the keyboard alone @combat', async ({ page }) => {
  const answers: string[] = []
  await askSplit(page, { blockers: rabbits(6), trample: true, answers }, async () => {
    const rest = page.getByTestId('split-rest')
    await expect(rest).toContainText(': 2')
    await expect(page.locator('.multi-stepper-val').first()).toBeFocused()
    await page.keyboard.press('ArrowDown')
    await expect(confirmButton(page)).toBeDisabled()
    await page.keyboard.press('2')
    await expect(rest).toContainText(': 1')
    await page.keyboard.press('Enter')
    await expect(page.locator('.feedback-dialog')).toBeHidden({ timeout: 5_000 })
    expect(answers).toEqual(['2 1 1 1 1 1'])
  })
})

test('CMB-8: on a phone fifteen rows scroll and the total and Confirm stay in sight @combat', async ({ page }) => {
  await askSplit(page, { blockers: rabbits(15) }, async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await row(page, 14).scrollIntoViewIfNeeded()
    for (const part of [row(page, 14).locator('.multi-amount-all'), row(page, 14).locator('.multi-stepper-less'), page.getByTestId('split-total'), confirmButton(page)]) {
      await expect(part).toBeInViewport({ ratio: 1 })
    }
    const cut = await page.locator('.feedback-multi-list').evaluate((list) => list.scrollWidth > list.clientWidth)
    expect(cut, 'the rows fit the width').toBe(false)
    await row(page, 14).locator('.multi-amount-all').click()
    await expect(row(page, 14).locator('.multi-stepper-val')).toHaveText('8')
    await expect(confirmButton(page)).toBeEnabled()
  })
})

import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { tokensScenario } from '../fixtures/scenarios/tokens'
fakeOnly()

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '../src')

/** How many times the hover of `target` changes while the pointer stays `up` pixels above its
 *  bottom edge at rest. The mouse keeps reporting the same point, as a hand resting on it does. */
async function hoverChanges(page: Page, target: Locator, up: number): Promise<number> {
  await page.mouse.move(5, 5)
  await target.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished.catch(() => null))))
  const box = (await target.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height - up
  await page.mouse.move(x, y)
  const watching = target.evaluate(async (el) => {
    let last = el.matches(':hover')
    let changes = last ? 0 : 1
    const until = performance.now() + 500
    while (performance.now() < until) {
      await new Promise((r) => requestAnimationFrame(r))
      const now = el.matches(':hover')
      if (now !== last) changes++
      last = now
    }
    return changes
  })
  let done = false
  void watching.finally(() => { done = true })
  while (!done) await page.mouse.move(x, y)
  return watching
}

/** The real rule of each one on bare markup, at a size it has in the app. */
const RISING: Array<{ name: string; css: string; html: string }> = [
  { name: 'board card', css: 'board/CardSlot.css', html: '<div data-t class="card-slot clickable" style="--card-w:150px"></div>' },
  { name: 'tapped board card', css: 'board/CardSlot.css', html: '<div data-t class="card-slot clickable tapped" style="--card-w:150px"></div>' },
  { name: 'compact board tile', css: 'board/CardSlot.css', html: '<div data-t class="card-slot clickable" style="--card-w:110px;--card-h-ratio:0.75"></div>' },
  { name: 'mode', css: 'game/feedbackModes/GenericDialog.css', html: '<button data-t class="feedback-choice-card is-mode-card" style="width:220px">x</button>' },
  { name: 'mana colour', css: 'game/feedbackModes/GenericDialog.css', html: '<button data-t class="feedback-choice-card is-color-medallion">x</button>' },
  { name: 'vote', css: 'game/VotingDialog.css', html: '<button data-t class="voting-btn" style="width:220px">x</button>' },
  { name: 'starting player', css: 'game/feedbackModes/StartingPlayerDialog.css', html: '<button data-t class="starting-player-btn" style="width:220px">x</button>' },
  { name: 'deck box', css: 'decks/DeckBox.css', html: '<div data-t class="deck-box" style="width:240px"></div>' },
  { name: 'deck browser card', css: 'decks/DeckBrowser.css', html: '<div data-t class="browser-deck-card" style="width:240px;height:200px"></div>' },
  { name: 'printing', css: 'decks/CardPrintingsModal.css', html: '<div data-t class="printing-card-item" style="width:200px;height:300px"></div>' },
  { name: 'sample hand card', css: 'decks/SampleHandModal.css', html: '<div data-t class="sample-card-item"></div>' },
]

for (const { name, css, html } of RISING) {
  test(`CTL-6: a still pointer on the bottom edge keeps the ${name}`, async ({ page }) => {
    const styles = ['ui/tokens.css', css].map((file) => fs.readFileSync(path.join(SRC, file), 'utf8')).join('\n')
    // The doctype matters: in quirks mode `:hover` never matches an element that is not a link.
    await page.setContent(`<!doctype html><style>${styles}</style><div style="position:absolute;left:200px;top:200px">${html}</div>`)
    const seen: Record<string, number> = {}
    for (const up of [1, 3, 5]) seen[`${up}px`] = await hoverChanges(page, page.locator('[data-t]'), up)
    for (const [spot, changes] of Object.entries(seen)) expect(changes, `hover changes ${spot} above the bottom edge`).toBeLessThanOrEqual(1)
  })
}

test('CTL-6: a still pointer on the bottom edge keeps a card of a real board @board', async ({ page }) => {
  await withFakeServer(tokensScenario, async () => {
    await quickStartGame(page, { prefix: 'lift' })
    const card = page.locator('[data-card-id="treasure-5"]')
    await expect(card).toHaveClass(/clickable/, { timeout: 30_000 })
    for (const up of [1, 3, 5]) expect(await hoverChanges(page, card, up), `hover changes ${up}px above the bottom edge`).toBeLessThanOrEqual(1)
  })
})

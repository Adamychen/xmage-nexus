import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { show, table } from './support/phone-table'

fakeOnly()

type Game = ReturnType<typeof table>

/** The same table with floating mana in the player's own pool too. */
function withOwnMana(game: Game, colours: number): Game {
  const pool = Object.fromEntries(['white', 'blue', 'black', 'red', 'green', 'colorless'].map((c, k) => [c, k < colours ? 2 : 0]))
  return { ...game, players: game.players.map((p) => (p.controlled ? { ...p, manaPool: pool } : p)) }
}

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await dismissSetupWizard(page)
  // Off the board, so no card under the pointer opens its preview over everything.
  await page.mouse.move(1, 1)
}

const CHIPS = ['.library-chip', '.graveyard-chip', '.exile-chip']

/** What is wrong with the bottom row of the board drawn whole, in words; nothing when every part is on screen, apart and in reach. */
function faults(page: Page, player: string, parts: string[]) {
  return page.evaluate(({ player, parts, chips }) => {
    const zone = [...document.querySelectorAll(`.board-zone.zone-bottom[data-player-id="${player}"]`)].find((el) => !el.closest('.spotlight-copy'))
    if (!zone) return ['the board is not drawn']
    const row = zone.querySelector('.bz-status-row')!
    const found: string[] = []
    const boxes = parts.map((s) => ({ s, el: row.querySelector(s), b: row.querySelector(s)?.getBoundingClientRect() ?? new DOMRect() }))
    const hand = Math.min(...[...document.querySelectorAll('.hand-bar .hand-card-slot')].map((c) => c.getBoundingClientRect().top))
    for (const { s, el, b } of boxes) {
      if (!b.width) found.push(`${s} is not drawn`)
      else if (b.left < -0.5 || b.right > innerWidth + 0.5) found.push(`${s} leaves the window`)
      else if (b.bottom > hand + 0.5) found.push(`${s} is under the hand`)
      const at = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
      if (b.width && el && chips.includes(s) && !el.contains(at)) found.push(`${s} is covered by ${at?.className}`)
    }
    const dock = document.querySelector('.big-action-btn')?.getBoundingClientRect()
    if (!dock) found.push('the action button is not drawn')
    else boxes.push({ s: 'the action button', el: null, b: dock })
    for (const [i, a] of boxes.entries()) {
      for (const c of boxes.slice(i + 1)) {
        if (Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left) > 0.5 && Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top) > 0.5) found.push(`${a.s} and ${c.s} overlap`)
      }
    }
    const chip = row.querySelector('.player-info-bar')!.getBoundingClientRect()
    const life = row.querySelector('.life-value')?.getBoundingClientRect()
    if (!life?.width || life.right > chip.right) found.push('the life is cut')
    return found
  }, { player, parts, chips: CHIPS })
}

async function expectOpens(page: Page, player: string) {
  const row = page.locator(`:not(.spotlight-copy-frame) > .spotlight-seat > [data-player-id="${player}"] > .bz-status-row, .arena-board > .board-zone[data-player-id="${player}"] > .bz-status-row`).first()
  for (const [chip, viewer] of [['.library-chip', '.library-overlay'], ['.graveyard-chip', '.pile-overlay'], ['.exile-chip', '.pile-overlay']]) {
    await row.locator(chip).tap()
    await expect(page.locator(viewer)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator(viewer)).toHaveCount(0)
  }
}

test.describe('touch', () => {
  test.use({ hasTouch: true })

  for (const width of [390, 360]) {
    test(`BRD-36: at ${width} px the own library, graveyard and exile are on screen and a tap opens them @board`, async ({ page }) => {
      await open(page, width, 844)
      for (const colours of [0, 2, 6]) {
        await show(page, withOwnMana(table(2, 0), colours))
        await expect.poll(() => faults(page, 'p1', ['.player-info-bar', ...CHIPS]), `${colours} colours of floating mana`).toEqual([])
      }
      await show(page, table(2, 0))
      await expectOpens(page, 'p1')
    })

    test(`BRD-36: at ${width} px with the side panel the main board, own or a rival's, keeps its row clear of the hand and the button @board`, async ({ page }) => {
      await open(page, width, 844)
      await show(page, table(3, 0), true)
      await expect(page.getByTestId('spotlight-board')).toBeVisible()
      await expect.poll(() => faults(page, 'p1', ['.player-info-bar', ...CHIPS])).toEqual([])
      await expectOpens(page, 'p1')

      await page.getByTestId('spotlight-head-p2').tap()
      await expect.poll(() => faults(page, 'p2', ['.player-info-bar', '.hand-back-stack', ...CHIPS])).toEqual([])
      await expectOpens(page, 'p2')
    })
  }
})

for (const [width, height] of [[844, 390], [740, 360]]) {
  for (const rivals of [2, 3]) {
    test(`BRD-36: at ${width}x${height} the piles of ${rivals} rivals and their captions stand apart @board`, async ({ page }) => {
      await open(page, width, height)
      await show(page, table(rivals, 0))
      await expect(page.locator('.arena-opp-cell .pile-slot')).toHaveCount(rivals * 3)
      await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('.arena-opp-cell')].flatMap((cell) => {
        const column = cell.getBoundingClientRect()
        const found: string[] = []
        const range = document.createRange()
        for (const what of ['.pile-card-caption', '.pile-card']) {
          const boxes = [...cell.querySelectorAll(what)].map((el) => {
            range.selectNodeContents(el)
            return what === '.pile-card' ? el.getBoundingClientRect() : range.getBoundingClientRect()
          })
          if (boxes.some((b) => !b.width)) found.push(`a ${what} is not drawn`)
          if (boxes.some((b) => b.left < column.left - 0.5 || b.right > column.right + 0.5)) found.push(`a ${what} leaves its column`)
          for (const [i, b] of boxes.entries()) if (i > 0 && b.left < boxes[i - 1].right + 1) found.push(`${what} ${i} runs into the one before`)
        }
        const chip = cell.querySelector('.player-info-bar')!.getBoundingClientRect()
        if (chip.right > cell.querySelector('.arena-opp-piles')!.getBoundingClientRect().left + 0.5) found.push('the chip runs into the piles')
        if (cell.querySelector('.player-name')!.getBoundingClientRect().width < 24) found.push('the name is a letter')
        return found.map((f) => `${cell.getAttribute('data-testid')}: ${f}`)
      }))).toEqual([])
    })
  }
}

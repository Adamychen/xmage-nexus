import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { openHandScene, settleHand, showHand } from './support/hand-scene'
import type { Page } from '@playwright/test'

fakeOnly()

/** How far the drawn fan stands from each edge of the main area; negative is past it. */
async function fanRoom(page: Page): Promise<{ left: number; right: number }> {
  return page.evaluate(() => {
    const main = document.querySelector('[data-testid="spotlight-main"]')!.getBoundingClientRect()
    const cards = Array.from(document.querySelectorAll('[data-testid="hand-bar"] .hand-card')).map((el) => el.getBoundingClientRect())
    return {
      left: Math.round(Math.min(...cards.map((r) => r.left)) - main.left),
      right: Math.round(main.right - Math.max(...cards.map((r) => r.right))),
    }
  })
}

const HANDS = [1, 3, 7, 10, 15]

for (const vp of [
  { width: 1920, height: 1080, panels: [35], commander: true },
  { width: 1366, height: 768, panels: [15, 35], commander: true },
  { width: 390, height: 844, panels: [15, 35], commander: false },
]) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    for (const panel of vp.panels) {
      test(`HND-2: with the side panel at ${panel}% the whole fan stays inside the main area, at rest and lifted @hand-bar @spotlight`, async ({ page }) => {
        await openHandScene(page)
        const crossed: string[] = []
        for (const hand of HANDS) {
          await showHand(page, { seats: 2, active: 'p1', main: 'p2', hand, panel, commander: vp.commander })
          const rest = await fanRoom(page)
          // The opening hand is the whole fan lifted with no card grown (PRM-2).
          await page.getByTestId('hand-bar').evaluate((el) => el.classList.add('is-raised'))
          await settleHand(page)
          const lifted = await fanRoom(page)
          await page.getByTestId('hand-bar').evaluate((el) => el.classList.remove('is-raised'))
          for (const [pose, room] of [['at rest', rest], ['lifted', lifted]] as const) {
            if (room.left < 0) crossed.push(`${hand} cards ${pose}: ${-room.left} px into the panel`)
            if (room.right < 0) crossed.push(`${hand} cards ${pose}: ${-room.right} px past the right edge`)
          }
        }
        expect(crossed).toEqual([])
      })
    }
  })
}

test.describe('1366x768', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('HND-2, BRD-74: a card of the own hand that passes over the panel is painted over the gold frame @hand-bar @spotlight', async ({ page }) => {
    await openHandScene(page)
    await showHand(page, { seats: 2, active: 'p1', main: 'p2', hand: 15, panel: 30 })
    // The frame takes no clicks, so it is out of hit testing: let it in, to ask what is on top.
    await page.addStyleTag({ content: '.turn-sweep rect { pointer-events: all !important; }' })
    const overFrame = () => page.evaluate(() => {
      const cell = document.querySelector('.spotlight-copy-item[data-seat-id="p1"]')!
      const frame = cell.querySelector(':scope > .turn-sweep')!.getBoundingClientRect()
      const seen = new Set<string>()
      for (let y = Math.ceil(frame.top) + 10; y < Math.min(frame.bottom - 10, window.innerHeight); y += 4) {
        const stack = document.elementsFromPoint(frame.right, y)
        if (!stack.some((el) => el.matches('.hand-card')) || !stack.some((el) => el.closest('.turn-sweep'))) continue
        seen.add(stack[0].closest('.hand-card') ? 'card' : stack[0].closest('.turn-sweep') ? 'frame' : stack[0].className.toString())
      }
      return [...seen]
    })

    // HND-3: the first card stands by the panel, and grown it reaches over it.
    const first = (await page.locator('[data-testid="hand-bar"] .hand-card').first().boundingBox())!
    await page.mouse.move(first.x + 30, first.y + 40)
    await settleHand(page)
    expect(await overFrame(), 'the card that grew over the panel covers the frame').toEqual(['card'])

    const copy = await page.evaluate(() => {
      const cell = document.querySelector('.spotlight-copy-item[data-seat-id="p1"]')!
      const r = cell.getBoundingClientRect()
      return document.elementsFromPoint(r.left + 1.5, r.top + r.height / 2)[0].closest('.turn-sweep') !== null
    })
    expect(copy, 'and inside its own cell the frame is still on top').toBe(true)
  })
})

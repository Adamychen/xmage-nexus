import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { openHandScene, showHand, type HandScene } from './support/hand-scene'
import type { Page } from '@playwright/test'

fakeOnly()

const SLOTS = '[data-testid="hand-bar"] .hand-card-slot'

/** The card drawn grown, by its own scale, or null. */
async function grown(page: Page): Promise<string | null> {
  return page.evaluate((slots) => new Promise<string | null>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const slot = Array.from(document.querySelectorAll<HTMLElement>(slots)).find((el) => {
        const pose = new DOMMatrix(getComputedStyle(el.querySelector('.hand-card')!).transform)
        return Math.hypot(pose.a, pose.b) > 1.1
      })
      resolve(slot ? (slot.dataset.handId ?? slot.dataset.trailingId ?? '') : null)
    }))
  }), SLOTS)
}

/** Where a player sees each card of the resting hand at one height: the middle of its strip. */
async function strips(page: Page, y: number): Promise<{ id: string; x: number }[]> {
  return page.evaluate(({ slots, y }) => {
    const seen = new Map<Element, number[]>()
    for (let x = 0; x < window.innerWidth; x++) {
      const slot = document.elementFromPoint(x, y)?.closest('.hand-card')?.closest('.hand-card-slot')
      if (slot) seen.set(slot, [...(seen.get(slot) ?? []), x])
    }
    return Array.from(document.querySelectorAll<HTMLElement>(slots)).map((el) => {
      const xs = seen.get(el) ?? [NaN]
      return { id: el.dataset.handId ?? el.dataset.trailingId ?? '', x: xs[Math.floor(xs.length / 2)] }
    })
  }, { slots: SLOTS, y })
}

const PANEL = { main: 'p2', panel: 30 }
const SCENES: { name: string; width: number; height: number; scene: Partial<HandScene> & { hand: number } }[] = [
  { name: '4 cards', width: 1366, height: 768, scene: { hand: 4 } },
  { name: '15 cards and the commander', width: 1366, height: 768, scene: { hand: 15, commander: true } },
  { name: '15 cards and the commander beside the side panel', width: 1366, height: 768, scene: { hand: 15, commander: true, ...PANEL } },
  { name: '7 cards and the commander', width: 1920, height: 1080, scene: { hand: 7, commander: true } },
]

for (const { name, width, height, scene } of SCENES) {
  test.describe(name, () => {
    test.use({ viewport: { width, height } })

    test(`HND-3: along the hand, each card is as far as it looks at rest, both ways: ${name} @hand-bar`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await openHandScene(page)
      await showHand(page, { seats: 2, active: 'p1', ...scene })
      const y = height - 40
      const cards = await strips(page, y)
      const path = [...cards, ...cards.slice(0, -1).reverse()]
      const met: (string | null)[] = []
      for (const { x } of path) {
        await page.mouse.move(x, y, { steps: 3 })
        met.push(await grown(page))
      }
      expect(met).toEqual(path.map((card) => card.id))
    })
  })
}

test.describe('the pointer over the hand', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test.beforeEach(async ({ page }) => {
    await openHandScene(page)
    await showHand(page, { seats: 2, active: 'p1', hand: 7, commander: true })
  })

  test('HND-3: a still pointer never changes the card, down to the last pixel and in the gap before the commander @hand-bar', async ({ page }) => {
    const cards = await strips(page, 728)
    const gap = await page.evaluate((slots) => {
      const all = Array.from(document.querySelectorAll<HTMLElement>(slots)).map((el) => el.getBoundingClientRect())
      return (all[6].right + all[7].left) / 2
    }, SLOTS)
    const spots = [
      { what: 'the last pixel of the window', x: cards[3].x, y: 767 },
      { what: 'the last pixel under the commander', x: cards[7].x, y: 767 },
      { what: 'the edge between two cards', x: (cards[2].x + cards[3].x) / 2, y: 728 },
      { what: 'left of the gap', x: gap - 4, y: 740 },
      { what: 'right of the gap', x: gap + 4, y: 740 },
    ]
    for (const { what, x, y } of spots) {
      await page.mouse.move(cards[5].x, 728)
      await page.mouse.move(x, y, { steps: 6 })
      const seen = await page.evaluate((slots) => new Promise<string[]>((resolve) => {
        const ids: string[] = []
        const started = performance.now()
        const frame = () => {
          const now = Array.from(document.querySelectorAll<HTMLElement>(slots)).filter((el) => getComputedStyle(el).zIndex === '50').map((el) => el.dataset.handId ?? 'commander').join()
          if (ids[ids.length - 1] !== now) ids.push(now)
          if (performance.now() - started > 500) resolve(ids)
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }), SLOTS)
      expect(seen, what).toHaveLength(1)
      expect(seen[0], `${what}: a card is grown`).not.toBe('')
    }
  })

  test('HND-3: moving up the grown card keeps it, and leaving it lets the fan down @hand-bar', async ({ page }) => {
    const cards = await strips(page, 728)
    await page.mouse.move(cards[3].x, 728)
    await expect.poll(() => grown(page)).toBe('h-3')
    const card = page.locator(SLOTS).nth(3).locator('.hand-card')
    await expect.poll(async () => (await card.boundingBox())!.width).toBeGreaterThan(200)
    const box = (await card.boundingBox())!
    const overNext = box.x + box.width - 20
    await page.mouse.move(cards[3].x, box.y + 30, { steps: 8 })
    await page.mouse.move(overNext, box.y + 30, { steps: 8 })
    await page.waitForTimeout(300)
    expect(await grown(page)).toBe('h-3')
    await page.mouse.move(overNext, box.y - 30)
    await expect.poll(() => grown(page)).toBeNull()
  })

  test('HND-3: a click lands on the card that is grown, also where its picture does not reach @hand-bar', async ({ page }) => {
    await page.evaluate(() => {
      const clicked: string[] = []
      Object.assign(window, { __clicked: clicked })
      document.addEventListener('click', (e) => {
        const slot = (e.target as Element).closest<HTMLElement>('.hand-card')?.closest<HTMLElement>('.hand-card-slot')
        clicked.push(slot?.dataset.handId ?? slot?.dataset.trailingId ?? 'none')
      })
    })
    const clicked = () => page.evaluate(() => (window as unknown as { __clicked: string[] }).__clicked.splice(0))
    const cards = await strips(page, 728)
    await page.mouse.move(cards[2].x, 728)
    for (const { x, y } of [{ x: cards[3].x, y: 728 }, { x: cards[4].x, y: 767 }, { x: cards[7].x, y: 767 }]) {
      await page.mouse.move(x, y, { steps: 4 })
      await page.mouse.down()
      await page.mouse.up()
      const on = await grown(page)
      expect(on).not.toBeNull()
      expect(await clicked()).toEqual([on])
    }
  })
})

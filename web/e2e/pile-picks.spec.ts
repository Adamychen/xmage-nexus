import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { FORESTS, pilePicksScenario, RIVAL_ZOMBIES, SOLDIERS, TREASURES, type PilePicksRun } from '../fixtures/scenarios/pilePicks'
fakeOnly()

const STILL_PX = 1

const newRun = (): PilePicksRun => ({ answers: [], chosen: [], done: false })

async function useLayout(page: Page, settings: Record<string, unknown>): Promise<void> {
  await page.evaluate((values) => {
    const store = (globalThis as any).__mageStore
    for (const [key, value] of Object.entries(values)) store.setSetting(key, value)
  }, { masterVolume: 0, ...settings })
}

/** Reads on every frame where the cards outside the picked group are, until `stop()`. */
async function watchBoard(page: Page, picked: string[]): Promise<() => Promise<{ moved: string[]; frames: number }>> {
  await page.evaluate(({ pool, tolerance }) => {
    const ignored = new Set(pool)
    const read = () => {
      const out: Record<string, number[]> = {}
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('.board-zone .bz-band [data-card-id]'))) {
        const id = el.dataset.cardId as string
        if (ignored.has(id)) continue
        const r = el.getBoundingClientRect()
        out[id] = [r.left, r.top, r.width, r.height]
      }
      return out
    }
    const start = read()
    const watch = { on: true, frames: 0, moved: new Set<string>() }
    ;(globalThis as any).__pileWatch = watch
    const tick = () => {
      if (!watch.on) return
      watch.frames++
      const now = read()
      for (const id of Object.keys(start)) {
        const box = now[id]
        if (!box || box.some((value, i) => Math.abs(value - start[id][i]) > tolerance)) watch.moved.add(id)
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, { pool: picked, tolerance: STILL_PX })
  return () => page.evaluate(() => {
    const watch = (globalThis as any).__pileWatch
    watch.on = false
    return { moved: Array.from(watch.moved as Set<string>), frames: watch.frames as number }
  })
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const read = () => Array.from(document.querySelectorAll('.bz-band [data-card-id]'), (el) => {
      const r = el.getBoundingClientRect()
      return `${r.left.toFixed(1)},${r.top.toFixed(1)},${r.width.toFixed(1)}`
    }).join('|')
    let last = read()
    let calm = performance.now()
    while (performance.now() - calm < 400) {
      await new Promise((resolve) => requestAnimationFrame(resolve))
      const now = read()
      if (now !== last) calm = performance.now()
      last = now
    }
  })
}

const LAYOUTS: { name: string; settings: Record<string, unknown> }[] = [
  { name: 'whole cards', settings: { cardStyle: 'classic' } },
  { name: 'compact tiles', settings: { cardStyle: 'compact' } },
]

test.describe('Picking copies out of a pile', () => {
  for (const layout of LAYOUTS) {
    test(`TGT-13: four of eight identical tokens are picked and one given back without another card moving (${layout.name}) @fullflow`, async ({ page }) => {
      const run = newRun()
      await withFakeServer(() => pilePicksScenario({ pool: SOLDIERS, count: 4 }, run), async () => {
        const { pageErrors } = await quickStartGame(page, { prefix: 'pp' })
        await useLayout(page, layout.settings)
        const zone = page.locator('.player-zone:not(.mirrored)')
        const source = zone.locator('.stack-group[data-stack-name="Soldier"]:not([data-pick="chosen"])')
        const chosen = zone.locator('.stack-group[data-stack-name="Soldier"][data-pick="chosen"]')
        await expect(source).toHaveAttribute('data-count', '8')
        await expect(chosen).toHaveCount(0)
        await settle(page)
        const stop = await watchBoard(page, SOLDIERS)

        await source.click()
        await expect(source).toHaveAttribute('data-count', '7')
        await expect(chosen).toHaveAttribute('data-count', '1')
        await expect(chosen.locator('.stack-group-badge')).toContainText('1')
        await expect.poll(() => run.chosen.length).toBe(1)

        await source.click()
        await expect(chosen).toHaveAttribute('data-count', '2')
        await expect.poll(() => run.chosen.length).toBe(2)

        await chosen.click()
        await expect(chosen).toHaveAttribute('data-count', '1')
        await expect(source).toHaveAttribute('data-count', '7')
        await expect.poll(() => run.chosen.length).toBe(1)

        await source.click()
        await expect.poll(() => run.chosen.length).toBe(2)
        await source.click()
        await expect(chosen).toHaveAttribute('data-count', '3')
        await expect(source).toHaveAttribute('data-count', '5')
        await expect.poll(() => run.chosen.length).toBe(3)
        await expect(page.locator('.stack-group[data-spread]')).toHaveCount(0)

        const still = await stop()
        expect(still.frames).toBeGreaterThan(0)
        expect(still.moved, 'cards that moved or changed size while picking').toEqual([])

        await source.click()
        await expect.poll(() => run.done).toBe(true)
        expect(new Set(run.chosen).size).toBe(4)
        expect(pageErrors).toEqual([])
      })
    })
  }

  test('TGT-13: clicks faster than the server count once each and never send a copy twice @fullflow', async ({ page }) => {
    const run = newRun()
    await withFakeServer(() => pilePicksScenario({ pool: SOLDIERS, count: 4, delayMs: 250 }, run), async () => {
      await quickStartGame(page, { prefix: 'ppf' })
      await useLayout(page, LAYOUTS[0].settings)
      const source = page.locator('.player-zone:not(.mirrored) .stack-group[data-stack-name="Soldier"]:not([data-pick="chosen"])')
      await expect(source).toHaveAttribute('data-count', '8')
      await settle(page)
      await source.evaluate((pile: HTMLElement) => {
        for (let i = 0; i < 6; i++) pile.click()
      })
      await expect.poll(() => run.done, { timeout: 10_000 }).toBe(true)
      expect(run.answers).toHaveLength(4)
      expect(new Set(run.answers).size).toBe(4)
    })
  })

  const WHERE = [
    { name: 'Treasures', pool: TREASURES, pile: 'Treasure', zone: '.player-zone:not(.mirrored)' },
    { name: 'lands', pool: FORESTS, pile: 'Forest', zone: '.player-zone:not(.mirrored)' },
    { name: "a rival's tokens", pool: RIVAL_ZOMBIES, pile: 'Zombie', zone: '.opponent-zone' },
  ]
  for (const { name, pool, pile, zone } of WHERE) {
    test(`TGT-13: the last copies of ${name} are still picked from a pile, by keyboard too, with the preview over it`, async ({ page }) => {
      const run = newRun()
      await withFakeServer(() => pilePicksScenario({ pool, count: pool.length }, run), async () => {
        await quickStartGame(page, { prefix: 'ppw' })
        await useLayout(page, LAYOUTS[0].settings)
        const source = page.locator(`${zone} .stack-group[data-stack-name="${pile}"][data-pick="source"]`)
        const chosen = page.locator(`${zone} .stack-group[data-stack-name="${pile}"][data-pick="chosen"]`)
        await expect(source).toHaveAttribute('data-count', String(pool.length))
        await settle(page)
        await source.hover()
        await expect(page.locator('.floating-card-preview')).toBeVisible()
        await page.waitForTimeout(1_200)
        await expect(source, 'the pile does not fan out under the pointer').not.toHaveAttribute('data-spread')
        await page.mouse.move(2, 2)
        const stop = await watchBoard(page, pool)
        for (let left = pool.length - 1; left > 0; left--) {
          await source.focus()
          await page.keyboard.press(left % 2 === 0 ? 'Enter' : 'Space')
          await expect(source).toHaveAttribute('data-count', String(left))
          await expect(chosen).toHaveAttribute('data-count', String(pool.length - left))
          await expect.poll(() => run.chosen.length).toBe(pool.length - left)
        }
        expect((await stop()).moved).toEqual([])
        expect(new Set(run.answers).size).toBe(pool.length - 1)
      })
    })
  }

  test('TGT-13: a question for one target takes one copy and leaves the pile whole', async ({ page }) => {
    const run = newRun()
    let close = () => {}
    const closeAfter = new Promise<void>((resolve) => { close = resolve })
    await withFakeServer(() => pilePicksScenario({ pool: SOLDIERS, count: 1, closeAfter, message: 'Select a token you control' }, run), async () => {
      await quickStartGame(page, { prefix: 'pps' })
      await useLayout(page, LAYOUTS[0].settings)
      const source = page.locator('.player-zone:not(.mirrored) .stack-group[data-stack-name="Soldier"]')
      await expect(source).toHaveAttribute('data-pick', 'source')
      await settle(page)
      const stop = await watchBoard(page, SOLDIERS)
      await source.dblclick()
      await expect.poll(() => run.answers.length).toBe(1)
      await expect(source).toHaveAttribute('data-count', '8')
      expect((await stop()).moved).toEqual([])
      close()
      await expect.poll(() => run.done).toBe(true)
      expect(run.answers).toHaveLength(1)
    })
  })

  test.describe('by touch', () => {
    test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })
    test('TGT-13: on a phone a tap on the pile picks one copy and a tap on the picked ones gives it back', async ({ page }) => {
      const run = newRun()
      await withFakeServer(() => pilePicksScenario({ pool: SOLDIERS, count: 4 }, run), async () => {
        await quickStartGame(page, { prefix: 'ppt' })
        const source = page.locator('.player-zone:not(.mirrored) .stack-group[data-stack-name="Soldier"][data-pick="source"]')
        const chosen = page.locator('.player-zone:not(.mirrored) .stack-group[data-stack-name="Soldier"][data-pick="chosen"]')
        await expect(source).toHaveAttribute('data-count', '8')
        await settle(page)
        const stop = await watchBoard(page, SOLDIERS)
        await source.tap()
        await source.tap()
        await expect(chosen).toHaveAttribute('data-count', '2')
        await expect.poll(() => run.chosen.length).toBe(2)
        await chosen.tap()
        await expect(chosen).toHaveAttribute('data-count', '1')
        await expect.poll(() => run.chosen.length).toBe(1)
        await expect(page.locator('.stack-group[data-spread]')).toHaveCount(0)
        expect((await stop()).moved).toEqual([])
      })
    })
  })

  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
  for (const table of [{ name: 'four seats', boardSpotlight: false }, { name: 'the main board with its panel', boardSpotlight: true }]) {
    test(`TGT-13: the board of ${table.name} holds still from the first pick to the last in every card style @board`, async ({ page }) => {
      await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) =>
        route.request().resourceType() === 'image' ? route.fulfill({ contentType: 'image/png', body: PNG }) : route.abort())
      await page.goto('/#/gallery')
      await page.locator('[data-gallery-entry="board:pile-picks"]').click()
      await page.locator('[data-gallery-collapse]').click()
      const zone = page.locator('.player-zone:not(.mirrored)').first()
      const pile = (pick: string) => zone.locator(`.stack-group[data-stack-name="Rabbit"][data-pick="${pick}"]`)
      await expect(pile('chosen')).toHaveAttribute('data-count', '2')
      const places = () => zone.evaluate((el) => Object.fromEntries(
        Array.from(el.querySelectorAll<HTMLElement>('.bz-band [data-card-id]'))
          .filter((card) => !card.dataset.cardId!.includes('-rabbit-'))
          .map((card) => {
            const r = card.getBoundingClientRect()
            return [card.dataset.cardId!, [r.left, r.top, r.width, r.height].map(Math.round)]
          }),
      ))
      for (const look of [{ cardStyle: 'classic', tapStyle: 'sideways' }, { cardStyle: 'compact', tapStyle: 'tilted' }]) {
        await useLayout(page, { ...look, boardSpotlight: table.boardSpotlight })
        for (const size of [{ width: 1600, height: 900 }, { width: 1000, height: 620 }]) {
          await page.setViewportSize(size)
          await settle(page)
          const seen: string[] = []
          const before = await places()
          expect(Object.keys(before).length).toBeGreaterThan(5)
          for (let i = 0; i < 4; i++) {
            await page.locator('[data-gallery-mini] [data-gallery-action]').click()
            await settle(page)
            seen.push(await pile('source').getAttribute('data-count') ?? '')
            expect(await places(), `${look.cardStyle} at ${size.width}`).toEqual(before)
            const gap = await zone.evaluate((el) => {
              const [source, chosen] = ['source', 'chosen'].map((pick) => el.querySelector(`[data-stack-name="Rabbit"][data-pick="${pick}"]`)?.getBoundingClientRect())
              return source && chosen ? { beside: chosen.left - source.right, sameLine: Math.abs(chosen.top - source.top) } : null
            })
            if (gap) {
              expect(gap.beside).toBeGreaterThan(0)
              expect(gap.sameLine).toBeLessThanOrEqual(STILL_PX)
            }
          }
          expect(seen).toEqual(['5', '8', '7', '6'])
        }
      }
    })
  }
})

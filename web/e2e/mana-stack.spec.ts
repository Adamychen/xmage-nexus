import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { retryTimingSpecInCi } from './support/timing'
import { manaStackScenario } from '../fixtures/scenarios/manaStack'
fakeOnly()
retryTimingSpecInCi()

test.describe('Mana permanents next to a land pile', () => {
  test('the mana rocks beside a fanned land pile are pushed aside and every land stays clickable @stack-groups', async ({ page }) => {
    await withFakeServer(manaStackScenario, async () => {
      const { pageErrors } = await quickStartGame(page, { prefix: 'ms' })
      const myZone = page.locator('.player-zone:not(.mirrored)')
      const pile = myZone.locator('.stack-group[data-stack-name="Plains"][data-count="3"]')
      await expect(pile).toHaveCount(1, { timeout: 30_000 })
      await page.mouse.move(2, 2)
      await pile.locator('button.stack-group-badge').click()
      await expect(pile).toHaveAttribute('data-spread', '')
      await pile.evaluate((el) =>
        Promise.all(el.parentElement!.getAnimations({ subtree: true }).filter((a) => a instanceof CSSTransition).map((a) => a.finished.catch(() => undefined))),
      )

      await expect(pile.locator('.card-slot')).toHaveCount(3)
      for (const name of ['Sol Ring', 'Arcane Signet']) {
        const rock = myZone.locator('.bz-band > .card-slot', { hasText: name })
        const box = (await rock.boundingBox())!
        const x = box.x + box.width / 2
        const y = box.y + box.height / 2
        const topId = await page.evaluate(([px, py]) => {
          const el = document.elementFromPoint(px, py)
          return el?.closest('.card-slot')?.getAttribute('data-card-id') ?? null
        }, [x, y])
        expect(topId, `${name} is the topmost card under its own centre`).toBe(await rock.getAttribute('data-card-id'))
      }

      const lands = pile.locator('.card-slot')
      const landIds = await lands.evaluateAll((els) => els.map((e) => e.getAttribute('data-card-id')))
      for (const [i, id] of landIds.entries()) {
        const box = (await lands.nth(i).boundingBox())!
        const hit = await page.evaluate(
          ([px, py]) => document.elementFromPoint(px, py)?.closest('.card-slot')?.getAttribute('data-card-id') ?? null,
          [box.x + box.width / 2, box.y + box.height / 2],
        )
        expect(hit, `${id} is topmost under its own centre while the pile is fanned`).toBe(id)
      }
      await myZone.locator('.bz-band > .card-slot', { hasText: 'Sol Ring' }).hover()
      await expect(pile).not.toHaveAttribute('data-spread')
      expect(pageErrors).toEqual([])
    })
  })
})

test.describe('Tapping a land moves it between piles', () => {
  test('FX-16: the card slides from its old place instead of jumping @stack-groups', { tag: '@timing' }, async ({ page }) => {
    await withFakeServer(manaStackScenario, async () => {
      const { pageErrors } = await quickStartGame(page, { prefix: 'mf' })
      const myZone = page.locator('.player-zone:not(.mirrored)')
      const land = myZone.locator('[data-card-id="plains-5"]')
      await expect(land).toBeVisible({ timeout: 30_000 })
      // The slide is read frame by frame, so the browser has to draw it. At the default speed it
      // lasts 240 ms, and a runner that stalls for a fifth of a second goes from the first frame
      // straight to the settled one: the guard then reads a jump where the board slid (master went
      // red this way on 14, 16 and 23-dec-2026). The player's own slowest setting doubles the
      // window without touching the geometry: the same tween, taking twice as long.
      await page.evaluate(() => {
        const store = (globalThis as unknown as { __mageStore?: { setSetting?: (k: string, v: unknown) => void } }).__mageStore
        store?.setSetting?.('animationSpeed', 0.5)
      })

      const centre = async () => {
        const box = await land.boundingBox()
        expect(box, 'the tapped land has a box').not.toBeNull()
        return { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 }
      }
      const away = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)

      const before = await centre()
      // Sampled in the page: reading the box from the test after the click costs a round trip, and
      // the slide (240 ms) is over by then. Only the frames where the card is already tapped count.
      await page.evaluate(() => {
        const w = window as unknown as { __slide: { cx: number; cy: number; tapped: string }[] }
        w.__slide = []
        const started = performance.now()
        const tick = () => {
          const node = document.querySelector('[data-card-id="plains-5"]') as HTMLElement | null
          if (node) {
            const r = node.getBoundingClientRect()
            w.__slide.push({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, tapped: node.dataset.tapped ?? '' })
          }
          if (performance.now() - started < 2_000) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await land.click()
      await expect(land).toHaveClass(/tapped/)
      await page.waitForTimeout(800)
      const samples = (await page.evaluate(() => (window as unknown as { __slide: { cx: number; cy: number; tapped: string }[] }).__slide))
        .filter((s) => s.tapped === '1')
        .map((s) => ({ x: s.cx, y: s.cy }))
      // Said in the failure, because a jump and a runner too busy to draw the slide read the same
      // from the samples alone, and the two are fixed in different places. A healthy run draws
      // around 35 of these; a handful means the frames never came.
      const drawn = `${samples.length} frames drawn with the card tapped`
      const start = samples[0]
      const settled = samples[samples.length - 1]
      const travelled = away(settled, before)
      expect(travelled, 'the tap moves the card to another pile').toBeGreaterThan(4)
      expect(away(start, before), 'the slide starts where the board had the card').toBeLessThan(travelled * 0.4)
      expect(
        samples.some((s) => away(s, before) > travelled * 0.2 && away(s, settled) > travelled * 0.2),
        `it slides through the space between the two piles, it does not jump (${drawn})`,
      ).toBe(true)
      expect(pageErrors).toEqual([])
    })
  })
})

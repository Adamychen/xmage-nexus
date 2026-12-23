import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { LAYOUT_SETTINGS, drawBoard, loadApp, resizeBoard, settleAndCount, settleProblem } from './support/board-geometry'
import { commanderShowcaseGameView } from '../src/__fixtures__/commanderShowcase'

fakeOnly()

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
]

async function drawShowcase(page: Page, viewport: { width: number; height: number }): Promise<string[]> {
  await resizeBoard(page, viewport)
  await drawBoard(page, commanderShowcaseGameView() as unknown as Record<string, unknown>, LAYOUT_SETTINGS.arena)
  const unsettled = settleProblem(await settleAndCount(page))
  return unsettled ? [unsettled] : []
}

/** Every card of a band that no scroll brings whole into view: cut above, below or at the sides. */
async function cutCards(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = []
    for (const band of Array.from(document.querySelectorAll<HTMLElement>('.arena-board .bz-band'))) {
      const seat = band.closest<HTMLElement>('.board-zone')?.dataset.playerName
      const items = Array.from(band.children) as HTMLElement[]
      let cut = 0
      for (const item of items) {
        const box = band.getBoundingClientRect()
        band.scrollLeft += item.getBoundingClientRect().left - box.left - (box.width - item.offsetWidth) / 2
        const r = item.getBoundingClientRect()
        if (r.left < box.left - 1 || r.right > box.right + 1 || r.top < box.top - 1 || r.bottom > box.bottom + 1) cut++
      }
      band.scrollLeft = 0
      if (cut > 0) out.push(`${seat} ${band.dataset.testid ?? 'creatures'}: ${cut} of ${items.length} cut`)
    }
    return out
  })
}

/** Bands that fit and still cut their cards' shadows, themselves or through their row. */
async function cutShadows(page: Page): Promise<{ fitting: number; problems: string[] }> {
  return page.evaluate(() => {
    const clips = (el: Element) => {
      const cs = getComputedStyle(el)
      return cs.overflowX !== 'visible' || cs.overflowY !== 'visible'
    }
    const bands = Array.from(document.querySelectorAll<HTMLElement>('.arena-board .bz-band'))
      .filter((band) => band.childElementCount > 0 && !band.hasAttribute('data-band-overflow'))
    const problems = bands.flatMap((band) => {
      const seat = band.closest<HTMLElement>('.board-zone')?.dataset.playerName
      const id = `${seat} ${band.dataset.testid ?? 'creatures'}`
      return [...(clips(band) ? [`${id}: the band clips`] : []), ...(clips(band.parentElement!) ? [`${id}: its row clips`] : [])]
    })
    return { fitting: bands.length, problems }
  })
}

test('BRD-27: no card of any seat is cut by a band that overflows, whatever its lines @board', async ({ page }) => {
  const found: Record<string, string[]> = {}
  await loadApp(page)
  for (const viewport of VIEWPORTS) {
    const problems = [...(await drawShowcase(page, viewport)), ...(await cutCards(page))]
    if (problems.length > 0) found[`${viewport.width}x${viewport.height}`] = problems
  }
  expect(found).toEqual({})
})

test('BRD-27: a band fades a side only while cards are left there @board', async ({ page }) => {
  await loadApp(page)
  expect(await drawShowcase(page, { width: 1280, height: 800 })).toEqual([])
  const bands = page.locator('.arena-board .bz-band[data-band-overflow]')
  const count = await bands.count()
  expect(count, 'bands that overflow').toBeGreaterThan(1)
  const fadesAt = (left: number) =>
    bands.evaluateAll(async (els, to) => {
      for (const el of els) el.scrollLeft = to
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      return els.map((el) => {
        const mask = getComputedStyle(el).maskImage
        return [...(mask.includes(') 28px') ? ['left'] : []), ...(mask.includes('100% - 28px') ? ['right'] : [])].join('+')
      })
    }, left)
  expect(await fadesAt(0)).toEqual(Array(count).fill('right'))
  expect(await fadesAt(99_999)).toEqual(Array(count).fill('left'))
})

test('BRD-76: a band whose cards fit cuts none of their shadows @board', async ({ page }) => {
  const found: Record<string, string[]> = {}
  await loadApp(page)
  for (const viewport of VIEWPORTS) {
    const unsettled = await drawShowcase(page, viewport)
    const { fitting, problems } = await cutShadows(page)
    expect(fitting, 'bands that fit').toBeGreaterThan(8)
    if (unsettled.length + problems.length > 0) found[`${viewport.width}x${viewport.height}`] = [...unsettled, ...problems]
  }
  expect(found).toEqual({})
})

test('BRD-76: in a window too short for its cards a band keeps them off the row beside it @board', async ({ page }) => {
  await loadApp(page)
  expect(await drawShowcase(page, { width: 1366, height: 600 })).toEqual([])
  const spilling = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('.arena-board .bz-band')).map((band) => {
      const box = band.getBoundingClientRect()
      const tall = Array.from(band.children).some((el) => el.getBoundingClientRect().bottom > box.bottom + 1)
      return { tall, clips: getComputedStyle(band).overflowY !== 'visible' }
    }).filter((band) => band.tall),
  )
  expect(spilling.length, 'the window is meant to be too short').toBeGreaterThan(0)
  expect(spilling.every((band) => band.clips)).toBe(true)
})

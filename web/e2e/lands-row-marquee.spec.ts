import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { LAYOUT_SETTINGS, drawBoard, loadApp, resizeBoard, settleAndCount, settleProblem, type Layout } from './support/board-geometry'
import { commanderShowcaseGameView } from '../src/__fixtures__/commanderShowcase'
import type { GameView, PermanentView } from '../src/net/types'

fakeOnly()

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 1366, height: 768 },
  { width: 1536, height: 864 },
  { width: 1920, height: 1080 },
]

/** The showcase with `extra` more lands and as many artifacts on the own board, none of them alike. */
function crowdedShowcase(extra: number): GameView {
  const game = commanderShowcaseGameView()
  const mine = game.players!.find((p) => p.controlled)!
  const battlefield = mine.battlefield as Record<string, PermanentView>
  const all = Object.values(battlefield)
  const samples = [all.find((p) => p.name === 'Plains')!, all.find((p) => p.name === 'Fellwar Stone')!]
  for (const sample of samples) {
    for (let i = 0; i < extra; i++) {
      const id = `${sample.name}-extra-${i}`
      battlefield[id] = { ...sample, id, name: `${sample.name} ${i}`, displayName: `${sample.name} ${i}` }
    }
  }
  return game
}

interface RowReport {
  cards: number
  scrolling: number
  problems: string[]
}

async function inspectLandsRow(page: Page): Promise<RowReport> {
  return page.evaluate(() => {
    const name = (el: Element) => el.getAttribute('data-stack-name') ?? el.querySelector('[data-card-name]')?.getAttribute('data-card-name') ?? el.textContent?.trim().slice(0, 30) ?? ''
    const zones = Array.from(document.querySelectorAll<HTMLElement>('.board-zone.arena-own'))
    const own = zones.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0]
    const marquee = own.querySelector('.bz-marquee-band')!.getBoundingClientRect()
    const problems: string[] = []
    const bands = Array.from(own.querySelectorAll<HTMLElement>('.bz-permanents-row > .bz-band'))
    for (const band of bands) {
      const id = band.dataset.testid
      const box = band.getBoundingClientRect()
      if (box.right > marquee.left + 1) problems.push(`${id} ends at ${Math.round(box.right)}, past the marquee zone at ${Math.round(marquee.left)}`)
      for (const item of Array.from(band.children) as HTMLElement[]) {
        band.scrollLeft += item.getBoundingClientRect().left - box.left - (box.width - item.offsetWidth) / 2
        const r = item.getBoundingClientRect()
        const inside = r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
        if (!inside) problems.push(`${id}: ${name(item)} cannot be scrolled into view`)
      }
      band.scrollLeft = 0
    }
    return {
      cards: bands.reduce((sum, band) => sum + band.children.length, 0),
      scrolling: bands.filter((band) => band.scrollWidth > band.clientWidth + 1).length,
      problems,
    }
  })
}

for (const layout of ['arena', 'panel'] as Layout[]) {
  for (const [label, extra] of [['the showcase board', 0], ['a board with forty more lands and artifacts', 40]] as const) {
    test(`BRD-33: ${layout === 'panel' ? 'with' : 'without'} the side panel, no card of the lands row of ${label} lies under the marquee zone and every one can be reached @board`, async ({ page }) => {
      const found: Record<string, string[]> = {}
      let scrolling = 0
      await resizeBoard(page, VIEWPORTS[0])
      await loadApp(page)
      for (const viewport of VIEWPORTS) {
        await resizeBoard(page, viewport)
        await drawBoard(page, crowdedShowcase(extra) as unknown as Record<string, unknown>, LAYOUT_SETTINGS[layout])
        const unsettled = settleProblem(await settleAndCount(page))
        const row = await inspectLandsRow(page)
        expect(row.cards).toBeGreaterThan(extra)
        scrolling += row.scrolling
        const problems = [...(unsettled ? [unsettled] : []), ...row.problems]
        if (problems.length > 0) found[`${viewport.width}x${viewport.height}`] = problems.slice(0, 5)
      }
      expect(found).toEqual({})
      if (extra > 0) expect(scrolling, 'the crowded board is meant to overflow').toBeGreaterThan(0)
    })
  }
}

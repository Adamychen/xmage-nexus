import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'

fakeOnly()

type Perm = { name: string; summoningSickness?: boolean; counters?: { name: string; count: number }[] }
type Store = { getState: () => { game: { players: { battlefield: Record<string, Perm> }[] } }; setState: (s: unknown) => void; setSetting: (k: string, v: unknown) => void }

const LOOKS = [
  { name: 'printed', cardRender: 'image', showManaSource: false },
  { name: 'printed with its mana', cardRender: 'image', showManaSource: true },
  { name: 'drawn', cardRender: 'rendered', showManaSource: false },
]

async function openShapes(page: Page) {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/gallery')
  await page.locator('[data-gallery-entry="board:card-shapes"]').click()
  await page.locator('[data-gallery-collapse]').click()
}

test('BRD-87: the clock of a creature that just arrived covers neither its name nor another mark @board', async ({ page }) => {
  await openShapes(page)
  await page.evaluate(() => {
    document.documentElement.classList.add('fx-off')
    const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
    const game = structuredClone(store.getState().game)
    for (const p of game.players) for (const c of Object.values(p.battlefield)) {
      c.summoningSickness = true
      if (c.name === 'Insectile Aberration') c.counters = [{ name: 'P1P1', count: 2 }]
    }
    store.setState({ game })
  })
  for (const look of LOOKS) {
    await page.evaluate((l) => {
      const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
      store.setSetting('cardRender', l.cardRender)
      store.setSetting('showManaSource', l.showManaSource)
    }, look)
    await expect(page.locator('.rc').first()).toBeVisible({ visible: look.cardRender === 'rendered' })
    await expect(async () => {
      const faults = await page.evaluate(() => {
        const out: string[] = []
        const clocks = [...document.querySelectorAll<HTMLElement>('.player-zone .sickness-badge')]
        if (clocks.length < 3) out.push(`only ${clocks.length} clocks`)
        for (const clock of clocks) {
          const slot = clock.closest<HTMLElement>('.card-slot')!
          const name = slot.dataset.cardName
          const [c, s] = [clock.getBoundingClientRect(), slot.getBoundingClientRect()]
          const printed = slot.querySelector('.rc-head')?.getBoundingClientRect().bottom ?? s.top + s.height * 0.11
          if (c.top < printed && c.bottom > s.top) out.push(`${name}: over the name`)
          const text = [...slot.querySelectorAll('.rc-rule')].map((el) => { const r = document.createRange(); r.selectNodeContents(el); return r })
          if (text.some((r) => [...r.getClientRects()].some((b) => b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom))) out.push(`${name}: over the rules`)
          for (const zone of slot.querySelectorAll<HTMLElement>('[data-badge-zone]:not(.sickness-badge):not([data-badge-hidden])')) {
            const z = zone.getBoundingClientRect()
            if (z.left < c.right - 1 && c.left < z.right - 1 && z.top < c.bottom - 1 && c.top < z.bottom - 1) out.push(`${name}: over ${zone.className}`)
          }
        }
        return out
      })
      expect(faults, look.name).toEqual([])
    }).toPass({ timeout: 5_000 })
  }
})

test('BRD-89: the label of a face-down card covers neither the printed name nor the clock @board', async ({ page }) => {
  await openShapes(page)
  for (const size of [{ width: 1600, height: 900 }, { width: 390, height: 844 }]) for (const sick of [false, true]) {
    await page.setViewportSize(size)
    await page.evaluate((sickness) => {
      document.documentElement.classList.add('fx-off')
      const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
      const game = structuredClone(store.getState().game)
      for (const p of game.players) for (const c of Object.values(p.battlefield)) c.summoningSickness = sickness
      store.setState({ game })
    }, sick)
    await expect(async () => {
      const faults = await page.evaluate((sickness) => {
        const out: string[] = []
        const labels = [...document.querySelectorAll<HTMLElement>('.board-zone .facedown-badges')]
        if (labels.length !== 2) out.push(`${labels.length} labels`)
        for (const label of labels) {
          const slot = label.closest<HTMLElement>('.card-slot')!
          const name = slot.dataset.cardName
          const [l, s] = [label.getBoundingClientRect(), slot.getBoundingClientRect()]
          const clock = slot.querySelector('.sickness-badge')?.getBoundingClientRect()
          if (label.dataset.badgeHidden) out.push(`${name}: hidden`)
          if (l.top < s.top + s.height * 0.11) out.push(`${name}: over the name`)
          if (!clock === sickness) out.push(`${name}: ${sickness ? 'no clock' : 'a clock'}`)
          if (clock && l.left < clock.right - 1 && clock.left < l.right - 1 && l.top < clock.bottom - 1 && clock.top < l.bottom - 1) out.push(`${name}: over the clock`)
        }
        return out
      }, sick)
      expect(faults, `${size.width}px, ${sick ? 'with' : 'without'} the clock`).toEqual([])
    }).toPass({ timeout: 5_000 })
  }
})

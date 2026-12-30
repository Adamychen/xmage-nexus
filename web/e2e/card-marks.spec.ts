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

test('BRD-87: the clock of a creature that just arrived covers neither its name nor another mark @board', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/gallery')
  await page.locator('[data-gallery-entry="board:card-shapes"]').click()
  await page.locator('[data-gallery-collapse]').click()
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

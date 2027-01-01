import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'

fakeOnly()

const TOKENS = ['hare-copy', 'hare-copy-tapped', 'hare-copy-counters', 'hare-pile-3', 'rabbit', 'saheeli-copy', 'plains-copy-3', 'rival-hare-copy', 'rival-hare-copy-tapped']
const CARDS = ['hare-real', 'hare-real-tapped', 'hare-clone', 'curio', 'plains-real-3', 'rival-hare-real', 'rival-clone-of-token']

test('BRD-64: every token shows its tag whole, a copy of a card included, on a desktop and on a phone; no real card has one @board', async ({ page }) => {
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/#/gallery')
  await page.locator('[data-gallery-entry="board:token-copies"]').click()
  await page.locator('[data-gallery-collapse]').click()
  await expect(page.locator('.board-zone .token-tag').first()).toBeVisible({ timeout: 30_000 })

  const tags = (ids: string[]) =>
    page.evaluate((wanted) => wanted.map((id) => {
      const tag = document.querySelector<HTMLElement>(`.board-zone .card-slot[data-card-id="${id}"] .token-tag`)
      if (!tag) return `${id}: none`
      if (getComputedStyle(tag).visibility === 'hidden') return `${id}: hidden`
      return `${id}: ${tag.scrollWidth > tag.clientWidth ? 'cut' : 'whole'}`
    }), ids)

  for (const size of [{ width: 1600, height: 900 }, { width: 1100, height: 620 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size)
    await expect.poll(() => tags(TOKENS), { message: `${size.width}x${size.height}` }).toEqual(TOKENS.map((id) => `${id}: whole`))
    expect(await tags(CARDS)).toEqual(CARDS.map((id) => `${id}: none`))
  }
})

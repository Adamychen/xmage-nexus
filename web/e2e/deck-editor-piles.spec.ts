import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { withFakeServer } from './support/fake-backend'
import { proxyPort } from './dual'
import { dismissSetupWizard } from './support/start-game'
import { createDeck, openCatalogue, openDeckBox, waitForStacksSettled } from './support/deck-editor'
import { decksGalleryScenario } from '../fixtures/scenarios/decksGallery'

const PILES = '[data-testid="deck-editor-piles"]'
const BAND = '[data-testid="deck-editor-side-band"]'
const BOLT = '[data-card-key$=":Lightning Bolt"]'

const BOLT_PRINTING = {
  object: 'card',
  name: 'Lightning Bolt',
  lang: 'en',
  set: 'm10',
  collector_number: '146',
  mana_cost: '{R}',
  cmc: 1,
  type_line: 'Instant',
  colors: ['R'],
  color_identity: ['R'],
  oracle_text: 'Lightning Bolt deals 3 damage to any target.',
}

const MOUNTAIN_PRINTING = {
  object: 'card',
  name: 'Mountain',
  lang: 'en',
  set: 'lea',
  collector_number: '292',
  mana_cost: '',
  cmc: 0,
  type_line: 'Basic Land — Mountain',
  colors: [],
  color_identity: ['R'],
  oracle_text: '({T}: Add {R}.)',
}

function user(tag: string) {
  return `${tag}_${String(Date.now()).slice(-6)}`
}

async function stubScryfallPrecon(page: Page) {
  await page.route('**/api.scryfall.com/**', (route) => route.fulfill({ status: 404, body: 'not part of the precon' }))
  await page.route('**/api.scryfall.com/cards/search**', (route) => route.fulfill({ json: { object: 'list', total_cards: 0, data: [] } }))
  await page.route('**/api.scryfall.com/cards/m10/146**', (route) => route.fulfill({ json: BOLT_PRINTING }))
  await page.route('**/api.scryfall.com/cards/lea/292**', (route) => route.fulfill({ json: MOUNTAIN_PRINTING }))
}

async function openPreconInEditor(page: Page, name: string) {
  await stubScryfallPrecon(page)
  await page.goto(`/?proxyPort=${proxyPort()}`)
  await dismissSetupWizard(page)
  await page.getByPlaceholder(/Usuario|Username/i).fill(name)
  await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
  await page.getByRole('button', { name: /Conectar/i }).click()
  await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
  await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
  await openDeckBox(page.locator('.deck-box', { hasText: /Precon/ }).first())
  await expect(page.locator(PILES)).toBeVisible({ timeout: 8000 })
  await waitForStacksSettled(page)
}

const LONG_DECK_CARDS = 35
const OTHER_PRINTING = 100

function longDeckCard(n: number) {
  return {
    object: 'card',
    id: `tst-${n}`,
    name: `Test Bear ${n % OTHER_PRINTING}`,
    lang: 'en',
    set: 'tst',
    collector_number: String(n),
    mana_cost: '{1}{G}',
    cmc: 2,
    type_line: 'Creature — Bear',
    colors: ['G'],
    color_identity: ['G'],
    oracle_text: '',
  }
}

/** 140 creatures, so the editor is several screens tall in every view. */
async function openLongDeckInEditor(page: Page, name: string) {
  await page.route('**/api.scryfall.com/**', (route) => {
    const url = new URL(route.request().url())
    const one = /^\/cards\/tst\/(\d+)/.exec(url.pathname)
    if (one) return route.fulfill({ json: longDeckCard(Number(one[1])) })
    if (url.pathname === '/cards/collection') {
      const { identifiers } = route.request().postDataJSON() as { identifiers: { collector_number?: string; name?: string }[] }
      const data = identifiers.map((id) => longDeckCard(Number(id.collector_number ?? id.name?.split(' ').pop())))
      return route.fulfill({ json: { object: 'list', data, not_found: [] } })
    }
    const printsOf = /^!"Test Bear (\d+)"/.exec(url.searchParams.get('q') ?? '')
    const data = printsOf ? [longDeckCard(Number(printsOf[1]) + OTHER_PRINTING)] : []
    return route.fulfill({ json: { object: 'list', total_cards: data.length, data } })
  })
  await page.goto(`/?proxyPort=${proxyPort()}`)
  await dismissSetupWizard(page)
  await page.getByPlaceholder(/Usuario|Username/i).fill(name)
  await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
  await page.getByRole('button', { name: /Conectar/i }).click()
  await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
  await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
  await createDeck(page)
  await page.getByRole('button', { name: /Importar Mazo/i }).click()
  await page.locator('.deck-import-textarea').fill(
    Array.from({ length: LONG_DECK_CARDS }, (_, i) => `4 [TST:${i + 1}] Test Bear ${i + 1}`).join('\n'),
  )
  await page.locator('[data-testid="import-submit-btn"]').click()
  await expect(page.locator(`${PILES} [data-card-key$=":Test Bear ${LONG_DECK_CARDS}"]`).first()).toBeAttached({ timeout: 8000 })
  await waitForStacksSettled(page)
}

const LONG_DECK_VIEWS = [
  { view: 'piles', card: `${PILES} .arena-stack-card[data-front="true"]` },
  { view: 'text', card: `${PILES} .deck-line` },
] as const

const editorScroll = (page: Page) => page.locator('.deck-builder').evaluate((el) => Math.round(el.scrollTop))

/** The cards whose visible strip is inside the window, by their place in the deck. */
async function cardsInWindow(page: Page, card: string): Promise<number[]> {
  return page.locator(card).evaluateAll((els) => els.flatMap((el, i) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + 20, r.top + 8)
    return hit && el.contains(hit) ? [i] : []
  }))
}

function frontBolt(page: Page): Locator {
  return page.locator(`${PILES} .arena-stack-card[data-front="true"]${BOLT}`)
}

function slider(page: Page) {
  return page.locator('.deck-display-panel .arena-grid-size-slider')
}

async function pickGroup(page: Page, name: RegExp) {
  await page.getByTestId('deck-group').click()
  await page.getByRole('option', { name }).click()
}

test.describe('Deck editor piles', () => {
  test('DCK-1: the card size slider doubles the cards of the main deck and of the sideboard @decks', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 720 })
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck1'))
      await frontBolt(page).click({ position: { x: 20, y: 8 }, modifiers: ['Shift'] })
      await page.getByTestId('deck-display').click()
      await expect(slider(page)).toHaveValue('100')

      const main = frontBolt(page).locator('.arena-stack-face')
      const side = page.locator(`${BAND} .arena-stack-card${BOLT} .arena-stack-face`).first()
      const width = async (loc: Locator) => (await loc.boundingBox())?.width ?? 0
      await expect.poll(() => width(main)).toBeGreaterThan(0)
      await expect.poll(() => width(side)).toBeGreaterThan(0)
      const main100 = await width(main)
      const side100 = await width(side)

      await slider(page).fill('200')
      await expect(page.locator('.deck-display-panel .arena-grid-size-value')).toHaveText('200%')
      await expect.poll(async () => (await width(main)) / main100).toBeGreaterThan(1.8)
      expect((await width(main)) / main100).toBeLessThan(2.3)
      await expect.poll(async () => (await width(side)) / side100).toBeGreaterThan(1.8)
      expect(await page.evaluate(() => localStorage.getItem('mage-web-deck-stacks-scale'))).toBe('200')
    })
  })

  test('DCK-1: at 200% the columns wrap and the page never scrolls sideways @decks', async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 720 })
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck1s'))
      const panel = await page.locator('.deck-editor-panel').boundingBox()
      await page.getByTestId('deck-display').click()
      await slider(page).fill('200')
      await expect(page.locator('.deck-display-panel .arena-grid-size-value')).toHaveText('200%')
      await waitForStacksSettled(page)

      expect(await page.locator(PILES).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
      expect((await page.locator('.deck-editor-panel').boundingBox())?.width).toBe(panel?.width)
    })
  })

  test('DCK-5: Open shows the deck in Piles and each view draws the same deck its own way @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck5'))
      await expect(page.getByTestId('deck-view-piles')).toHaveAttribute('aria-selected', 'true')

      for (const view of ['text', 'table'] as const) {
        await page.getByTestId(`deck-view-${view}`).click()
        await expect(page.locator(`${PILES} .arena-stack-card`)).toHaveCount(0)
        await expect(page.locator(`${PILES} [data-view="${view}"] .deck-line${BOLT}`)).toHaveCount(1)
      }
      for (const view of ['grid', 'images'] as const) {
        await page.getByTestId(`deck-view-${view}`).click()
        await expect(page.locator(`${PILES} [data-view="${view}"] .deck-tile${BOLT}`)).toHaveCount(4)
      }
    })
  })

  test('DCK-5: the chosen view is still Text after a reload @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      const name = user('dck5r')
      await openPreconInEditor(page, name)
      await page.getByTestId('deck-view-text').click()
      await expect(page.locator('.deck-cards--text').first()).toBeVisible()
      expect(await page.evaluate(() => localStorage.getItem('mage-web-deck-editor-view'))).toBe('"text"')

      await page.reload()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await openDeckBox(page.locator('.deck-box:not(:has(.deck-box-precon))').first())
      await expect(page.locator('.deck-builder-body')).toBeVisible({ timeout: 8000 })
      await expect(page.getByTestId('deck-view-text')).toHaveAttribute('aria-selected', 'true')
      await expect(page.locator(`${PILES} .arena-stack-card`)).toHaveCount(0)
    })
  })

  test('DCK-6: Group switches the pile columns to mana value, colour and rarity @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck6'))

      await pickGroup(page, /^(Valor de maná|Coste|CMC|Mana value)/i)
      await expect(page.locator(`${PILES} [data-column="cmc-1"]`)).toBeVisible({ timeout: 8000 })
      await expect(page.locator(`${PILES} [data-column="lands"]`)).toBeVisible()

      await pickGroup(page, /^Color$/i)
      await expect(page.locator(`${PILES} [data-column="R"]`)).toBeVisible({ timeout: 8000 })
      await expect(page.locator(`${PILES} [data-column="cmc-1"]`)).toHaveCount(0)

      await pickGroup(page, /^(Rareza|Rarity)$/i)
      await expect(page.locator(`${PILES} [data-column="other"]`)).toBeVisible({ timeout: 8000 })
      await expect(page.locator(`${PILES} [data-column="R"]`)).toHaveCount(0)
    })
  })

  test('DCK-7: in Free, one copy dropped on "+ New pile" makes a pile of its own that survives Done and reopening @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      const name = user('dck7')
      await openPreconInEditor(page, name)
      await pickGroup(page, /^(Libre|Free)$/i)
      await expect(page.locator(`${PILES} .arena-stack-col[data-kind="pile"]`, { has: page.locator(BOLT) })).toHaveCount(1, { timeout: 8000 })

      const newPile = page.locator(`${PILES} [data-column="__new__"]`)
      await expect(newPile).toBeVisible({ timeout: 8000 })
      await frontBolt(page).dragTo(newPile)

      const boltPiles = page.locator(`${PILES} .arena-stack-col[data-kind="pile"]`, { has: page.locator(BOLT) })
      await expect(boltPiles).toHaveCount(2)
      await expect(boltPiles.last().locator(BOLT)).toHaveCount(1)
      await expect(boltPiles.last().locator('.arena-stack-col-name')).toHaveText(/\d$/)
      await expect(boltPiles.first().locator(`${BOLT}[data-front="true"] .arena-stack-qty`)).toHaveText('×3')

      await page.locator('[data-testid="builder-done"]').click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await openDeckBox(page.locator('.deck-box:not(:has(.deck-box-precon))').first())
      await expect(page.locator(PILES)).toBeVisible({ timeout: 8000 })
      await waitForStacksSettled(page)
      await expect(page.locator(`${PILES} .arena-stack-col[data-kind="pile"]`, { has: page.locator(BOLT) })).toHaveCount(2)
      await expect(page.locator(`${PILES} .arena-stack-col[data-kind="pile"]`, { has: page.locator(BOLT) }).last().locator(BOLT)).toHaveCount(1)
    })
  })

  test('DCK-8: Together draws one card per distinct card and Separate draws every copy @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck8'))
      const copies = page.locator(`${PILES} .arena-stack-card${BOLT}`)
      await expect(copies).toHaveCount(4, { timeout: 8000 })

      await page.getByTestId('deck-display').click()
      const copiesTab = (name: RegExp) => page.locator('.deck-display-panel [data-control="copies"]').getByRole('tab', { name })
      await copiesTab(/^(Juntas|Together)$/i).click()
      await expect(copies).toHaveCount(1)
      await expect(frontBolt(page).locator('.arena-stack-qty')).toHaveText('×4')

      await copiesTab(/^(Separadas|Separate|Sueltas)$/i).click()
      await expect(copies).toHaveCount(4)
    })
  })

  test('DCK-9: a click selects a card and the panel minus button removes one copy @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck9'))
      const bolt = frontBolt(page)
      await expect(bolt.locator('.arena-stack-qty')).toHaveText('×4', { timeout: 8000 })

      await bolt.click({ position: { x: 20, y: 8 } })
      await expect(bolt).toHaveClass(/is-selected/)
      await expect(page.locator('.card-focus-panel .card-focus-name')).toHaveText(/Lightning Bolt|Relámpago/)

      await page.locator('.card-focus-dec').click()
      await expect(bolt.locator('.arena-stack-qty')).toHaveText('×3')
    })
  })

  test('DCK-9: Shift+click moves one copy from the piles to the sideboard band @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck9s'))
      const bolt = frontBolt(page)
      await expect(bolt.locator('.arena-stack-qty')).toHaveText('×4', { timeout: 8000 })

      await bolt.click({ position: { x: 20, y: 8 }, modifiers: ['Shift'] })
      await expect(bolt.locator('.arena-stack-qty')).toHaveText('×3')
      await expect(page.locator(`${BAND} ${BOLT}`).first()).toBeVisible()
      await expect(page.locator('.deck-editor-side-count')).toHaveText(/^1(\/\d+)?$/)
    })
  })

  test('DCK-12: Card search opens the catalogue above the deck and shuts it again @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck12'))
      const toggle = page.locator('.deck-editor-drawer-toggle')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator('.builder-left')).toHaveCount(0)
      const closed = await page.locator(PILES).boundingBox()

      await openCatalogue(page)
      const catalogue = await page.locator('.builder-left').boundingBox()
      const piles = await page.locator(PILES).boundingBox()
      expect(piles?.width).toBe(closed?.width)
      expect(catalogue!.y + catalogue!.height).toBeLessThanOrEqual(piles!.y + 1)

      await toggle.click()
      await expect(page.locator('.builder-left')).toHaveCount(0)
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    })
  })

  test('DCK-13: the sideboard band shows its count and folds to its header @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await openPreconInEditor(page, user('dck13'))
      const bolt = frontBolt(page)
      await expect(bolt.locator('.arena-stack-qty')).toHaveText('×4', { timeout: 8000 })
      await bolt.click({ position: { x: 20, y: 8 }, modifiers: ['Shift'] })
      await expect(page.locator('.deck-editor-side-count')).toHaveText(/^1(\/\d+)?$/)

      const fold = page.locator('.deck-editor-side-head button')
      await expect(fold).toHaveAttribute('aria-expanded', 'true')
      await fold.click()
      await expect(page.locator(`${BAND} .arena-stack-card`)).toHaveCount(0)
      await expect(fold).toHaveAttribute('aria-expanded', 'false')

      await fold.click()
      await expect(page.locator(`${BAND} .arena-stack-card`).first()).toBeVisible()
    })
  })

  for (const { view, card } of LONG_DECK_VIEWS) {
    test(`DLG-18: changing a printing with P leaves the editor where it was: ${view} @decks`, async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 })
      await withFakeServer(decksGalleryScenario, async () => {
        await openLongDeckInEditor(page, user('dlg18'))
        await page.getByTestId(`deck-view-${view}`).click()
        await page.locator(card).first().click({ position: { x: 20, y: 8 } })
        const clicked = await page.evaluateHandle(() => document.activeElement)
        await page.locator('.deck-builder').evaluate((el) => { el.scrollTop = el.scrollHeight })
        const inWindow = await cardsInWindow(page, card)
        expect(inWindow.length, 'there are cards to point at').toBeGreaterThan(0)
        expect(inWindow, 'the clicked card is out of view').not.toContain(0)
        await page.locator(card).nth(inWindow[Math.floor(inWindow.length / 2)]).hover({ position: { x: 20, y: 8 } })
        const before = await editorScroll(page)
        expect(before).toBeGreaterThan(300)

        await page.keyboard.press('p')
        await expect(page.locator('.printings-modal')).toBeVisible()
        const open = await editorScroll(page)
        await page.keyboard.press('Escape')
        await expect(page.locator('.printings-modal')).toBeHidden()
        expect({ open, closed: await editorScroll(page) }).toEqual({ open: before, closed: before })
        expect(await clicked.evaluate((el) => el === document.activeElement), 'the focus goes back to the clicked card').toBe(true)

        await page.keyboard.press('p')
        await page.locator('.printing-card-item').click()
        await expect(page.locator('.printings-modal')).toBeHidden()
        expect(await editorScroll(page), 'after choosing a printing').toBe(before)
      })
    })

    test(`DLG-18: changing a printing from the menu of a half-hidden card leaves the editor where it was: ${view} @decks`, async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 })
      await withFakeServer(decksGalleryScenario, async () => {
        await openLongDeckInEditor(page, user('dlg18m'))
        await page.getByTestId(`deck-view-${view}`).click()
        const target = page.locator(card).nth(20)
        await target.evaluate((el) => {
          const editor = el.closest('.deck-builder')!
          editor.scrollTop += el.getBoundingClientRect().top - editor.getBoundingClientRect().bottom + 14
        })
        const box = (await target.boundingBox())!
        const before = await editorScroll(page)
        expect(before).toBeGreaterThan(300)

        await page.mouse.click(box.x + 20, box.y + 8, { button: 'right' })
        await page.getByRole('menuitem', { name: /impresión|printing/i }).click()
        await expect(page.locator('.printings-modal')).toBeVisible()
        const open = await editorScroll(page)
        await page.keyboard.press('Escape')
        await expect(page.locator('.printings-modal')).toBeHidden()
        expect({ open, closed: await editorScroll(page) }).toEqual({ open: before, closed: before })
      })
    })
  }
})

import { test, expect } from './fixtures'
import { blockCardData, fakeOnly } from './support/fake-mode'
import { dismissSetupWizard, login } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { makeDraftScenario } from '../fixtures/scenarios/draft'
import { clickDraftCard, hoverDraftCard } from './support/draft'

const DECK_PICKS = '[data-testid="draft-picks"] .arena-fan-lane > [data-arena-card]'
const SIDE_PICKS = '[data-testid="draft-sideboard"] .arena-fan-lane > [data-arena-card]'

fakeOnly()

test.beforeEach(({ page }) => blockCardData(page))

test.describe('Draft', { tag: '@draft' }, () => {
  test('booster se renderiza, timeout y pick', async ({ page }) => {
    await page.goto('/')
    await dismissSetupWizard(page)
    await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      store?.setState({
        draft: {
          draftId: 'draft-test-1',
          message: {
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21'], boosterNum: 1, cardNum: 2, players: ['a','b','c','d','e','f','g','h'] },
            draftPickView: {
              booster: {
                'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' },
                'c-2': { id: 'c-2', expansionSetCode: 'M21', cardNumber: '2', name: 'Grizzly Bears' },
                'c-3': { id: 'c-3', expansionSetCode: 'M21', cardNumber: '3', name: 'Island' },
              },
              picks: {},
              picking: true,
              timeout: 60,
            },
          },
        },
        phase: 'game',
      })
    })
    const draft = page.locator('.draft-screen').first()
    await expect(draft).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('draft-booster').first()).toBeVisible()
    await expect(page.getByTestId('draft-timeout').first()).toHaveText(/\d+:\d+/)
    const card = page.getByTestId('draft-card').first()
    await expect(card).toBeVisible()
  })

  test('después del draft aparece CONSTRUCT', async ({ page }) => {
    await page.goto('/')
    await dismissSetupWizard(page)
    await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      store?.setState({
        draft: null,
        construct: {
          deckName: 'Draft Pool',
          pool: {
            'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' },
            'c-2': { id: 'c-2', expansionSetCode: 'M21', cardNumber: '2', name: 'Grizzly Bears' },
            'c-3': { id: 'c-3', expansionSetCode: 'M21', cardNumber: '3', name: 'Forest' },
            'c-4': { id: 'c-4', expansionSetCode: 'M21', cardNumber: '4', name: 'Mountain' },
            'c-5': { id: 'c-5', expansionSetCode: 'M21', cardNumber: '5', name: 'Island' },
          },
          tableId: 'table-draft-1',
          parentTableId: null,
          timeLeft: 600,
        },
        phase: 'game',
      })
    })
    const construct = page.locator('.construct-screen').first()
    await expect(construct).toBeVisible({ timeout: 10_000 })
    await expect(page.getByTestId('construct-submit').first()).toBeVisible()
    await expect(page.locator('.construct-screen').first()).toContainText(/Pool/)
  })

  test('el pick acusa al instante y espera a los demás (sin contador fantasma)', { tag: '@draft' }, async ({ page }) => {
    await withFakeServer(() => makeDraftScenario({ nextPickDelayMs: 2500 }), async () => {
      await login(page, `draft-${String(Date.now()).slice(-6)}`, { landsOn: '.draft-screen' })
      await expect(page.locator('.draft-screen').first()).toBeVisible({ timeout: 10_000 })
      await expect(page.getByTestId('draft-timeout').first()).toHaveText(/\d+:\d+/)
      const firstId = await page.getByTestId('draft-card').first().getAttribute('data-card-id')
      expect(firstId).toBeTruthy()
      // click the card whose id was read: `.first()` re-resolves on click and a
      // re-rendered booster (DRAFT_INIT + DRAFT_PICK) may put another card first
      await clickDraftCard(page.locator(`[data-testid="draft-card"][data-card-id="${firstId}"]`))
      // Acuse inmediato: banner con la carta elegida + espera (sin contador).
      const banner = page.getByTestId('draft-picked-banner')
      await expect(banner).toBeVisible({ timeout: 5_000 })
      await expect(banner).toContainText('Has elegido')
      await expect(banner).toContainText('Esperando a los demás jugadores')
      await expect(page.getByTestId('draft-waiting')).toContainText('Esperando')
      await expect(page.getByTestId('draft-timeout')).toHaveCount(0)
      await expect(page.locator(DECK_PICKS).first()).toHaveAttribute('data-arena-card', firstId!)
      await expect(page.locator(`[data-testid="draft-picks"] [data-arena-card="${firstId}"] [data-testid="draft-pick-new"]`)).toHaveCount(1)
      for (const card of await page.getByTestId('draft-card').all()) {
        await expect(card).toBeDisabled()
      }
      await page.screenshot({ path: 'e2e/shots/draft-waiting.png' })
      // El resto de la mesa termina: llega el siguiente DRAFT_PICK y vuelve a tocarte.
      await expect(page.getByTestId('draft-timeout').first()).toBeVisible({ timeout: 8_000 })
      await expect(page.getByTestId('draft-picked-banner')).toHaveCount(0)
      await expect(page.getByTestId('draft-card').first()).toBeEnabled()
    })
  })

  test('recargar a mitad de draft re-sincroniza solo (instantánea + joinDraft)', { tag: '@draft' }, async ({ page }) => {
    // joinDraftSilent: el server real no reenvía DRAFT_INIT al re-unirse a un
    // draft ya empezado; la pantalla solo puede volver con la instantánea local.
    await withFakeServer(() => makeDraftScenario({ nextPickDelayMs: 60_000, joinDraftSilent: true }), async () => {
      await login(page, `draftrl-${String(Date.now()).slice(-6)}`, { landsOn: '.draft-screen' })
      await expect(page.locator('.draft-screen').first()).toBeVisible({ timeout: 10_000 })
      await expect(page.getByTestId('draft-timeout').first()).toHaveText(/\d+:\d+/)
      const firstId = await page.getByTestId('draft-card').first().getAttribute('data-card-id')
      expect(firstId).toBeTruthy()
      await page.reload()
      await expect(page.locator('.draft-screen').first()).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('draft-timeout').first()).toHaveText(/\d+:\d+/)
      const card = page.locator(`[data-testid="draft-card"][data-card-id="${firstId}"]`)
      await expect(card).toBeEnabled()
      await clickDraftCard(card)
      await expect(page.getByTestId('draft-picked-banner')).toContainText('Has elegido', { timeout: 5_000 })
      await expect(page.locator(DECK_PICKS).first()).toHaveAttribute('data-arena-card', firstId ?? '')
      await page.screenshot({ path: 'e2e/shots/draft-reload-resync.png' })
    })
  })

  test('U9 · TRN-21: table, a pick moves to the sideboard, F9 brings it back, log button', async ({ page }) => {
    await page.goto('/')
    await dismissSetupWizard(page)
    await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
    await page.waitForTimeout(500)
    await page.evaluate(() => {
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      store?.setState({
        draft: {
          draftId: 'draft-test-u9',
          message: {
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21'], boosterNum: 1, cardNum: 2, players: ['a','b','c','d','e','f','g','h'] },
            draftPickView: {
              booster: {
                'c-1': { id: 'c-1', expansionSetCode: 'M21', cardNumber: '1', name: 'Lightning Bolt' },
              },
              picks: {
                'p-1': { id: 'p-1', expansionSetCode: 'M21', cardNumber: '99', name: 'Grizzly Bears' },
              },
              picking: true,
              timeout: 60,
            },
          },
        },
        phase: 'game',
      })
    })
    const draft = page.locator('.draft-screen').first()
    await expect(draft).toBeVisible({ timeout: 10_000 })
    const table = page.getByTestId('draft-table').first()
    await expect(table).toBeVisible()
    await expect(table).toContainText('←')
    await expect(table.locator('.draft-seat')).toHaveCount(8)
    await expect(page.locator('[data-testid="draft-log-btn"]').first()).toBeVisible()

    const deckPicks = page.locator(DECK_PICKS)
    const sidePicks = page.locator(SIDE_PICKS)
    await expect(deckPicks).toHaveCount(1)
    await deckPicks.first().locator('.arena-fan-card').click()
    await expect(deckPicks).toHaveCount(0)
    await expect(sidePicks).toHaveCount(1)
    await page.keyboard.press('F9')
    await expect(deckPicks).toHaveCount(1)
    await expect(sidePicks).toHaveCount(0)
  })

  test('TRN-21: 45 picks fan out with a scrollbar and the band stays inside the dialog', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.goto('/')
    await dismissSetupWizard(page)
    await page.evaluate(() => {
      const picks = Object.fromEntries(Array.from({ length: 45 }, (_, i) => [`p-${i}`, { id: `p-${i}`, expansionSetCode: 'M21', cardNumber: String(1 + i * 6), name: '' }]))
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      store?.setState({
        draft: {
          draftId: 'draft-test-45',
          message: {
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21', 'M21', 'M21'], boosterNum: 3, cardNum: 1, players: ['a', 'b'] },
            draftPickView: { booster: {}, picks, picking: false, timeout: 60 },
          },
        },
        phase: 'game',
      })
    })
    const area = page.getByTestId('draft-picks')
    await expect(area).toBeVisible({ timeout: 10_000 })
    await expect(page.locator(DECK_PICKS)).toHaveCount(45)
    await expect(page.locator('[data-testid="draft-picks"] [data-testid="arena-fan-scrollbar"]')).toBeVisible()
    const areaBox = await area.boundingBox()
    const dialogBox = await page.locator('.draft-screen').boundingBox()
    expect(areaBox && dialogBox).toBeTruthy()
    expect(areaBox!.y + areaBox!.height).toBeLessThanOrEqual(dialogBox!.y + dialogBox!.height + 1)
    await page.screenshot({ path: 'e2e/shots/draft-45-picks.png' })
  })

  test('TRN-21: in the dev gallery the booster can be picked and dragged, and the next pack follows', async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 })
    await page.goto('/#/gallery')
    await expect(page.locator('[data-gallery]')).toBeVisible({ timeout: 30_000 })
    await page.locator('[data-gallery-entry="screen:draft"]').click()
    await expect(page.getByTestId('draft-card')).toHaveCount(14, { timeout: 10_000 })
    await expect(page.locator(DECK_PICKS)).toHaveCount(2)
    const first = page.getByTestId('draft-card').first()
    await expect(first).toBeEnabled()
    await hoverDraftCard(first)
    await page.mouse.down()
    const box = await first.boundingBox()
    await page.mouse.move(box!.x + box!.width / 2 + 20, box!.y + box!.height / 2 + 20, { steps: 4 })
    const side = await page.locator('[data-testid="draft-sideboard"] .arena-fan').boundingBox()
    await page.mouse.move(side!.x + side!.width / 2, side!.y + side!.height / 2, { steps: 12 })
    await page.mouse.up()
    await expect(page.locator(SIDE_PICKS)).toHaveCount(1)
    await expect(page.getByTestId('draft-card')).toHaveCount(13, { timeout: 5_000 })
    await expect(page.getByTestId('draft-card').first()).toBeEnabled({ timeout: 5_000 })
    await page.waitForTimeout(1600)
    await clickDraftCard(page.getByTestId('draft-card').first())
    await expect(page.locator(DECK_PICKS)).toHaveCount(3)
    await expect(page.getByTestId('draft-card')).toHaveCount(12, { timeout: 5_000 })
    await page.screenshot({ path: 'e2e/shots/draft-gallery-play.png' })
  })

  test('TRN-21: a long Sideboard scrolls inside the same width as the Deck instead of growing', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/')
    await dismissSetupWizard(page)
    await page.evaluate(() => {
      const picks = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p-${i}`, { id: `p-${i}`, expansionSetCode: 'M21', cardNumber: String(3 + i * 7), name: `Pick ${i}` }]))
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      store?.setState({
        draft: {
          draftId: 'draft-test-side',
          message: {
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21'], boosterNum: 1, cardNum: 4, players: ['a', 'b'] },
            draftPickView: { booster: {}, picks, picking: false, timeout: 60 },
          },
        },
        phase: 'game',
      })
    })
    await expect(page.locator(DECK_PICKS)).toHaveCount(30, { timeout: 10_000 })
    for (let i = 0; i < 14; i++) {
      await clickDraftCard(page.locator(`${DECK_PICKS}:not(.is-piled):not(.is-off-fan) .arena-fan-card`).last())
      await expect(page.locator(SIDE_PICKS)).toHaveCount(i + 1)
    }
    await expect(page.locator('[data-testid="draft-sideboard"] [data-testid="arena-fan-scrollbar"]')).toBeVisible()
    const deckFan = await page.locator('[data-testid="draft-picks"] .arena-fan').boundingBox()
    const sideFan = await page.locator('[data-testid="draft-sideboard"] .arena-fan').boundingBox()
    expect(Math.abs(sideFan!.width - deckFan!.width)).toBeLessThanOrEqual(2)
    for (const card of await page.locator(`${SIDE_PICKS}:not(.is-off-fan) .arena-fan-card`).all()) {
      const box = await card.boundingBox()
      expect(box!.y + box!.height).toBeLessThanOrEqual(768)
    }
    await page.screenshot({ path: 'e2e/shots/draft-long-sideboard.png' })
  })

  test('TRN-21: a booster card dragged onto the Sideboard is picked into it', { tag: '@draft' }, async ({ page }) => {
    await withFakeServer(() => makeDraftScenario({ nextPickDelayMs: 60_000 }), async () => {
      await login(page, `draftdr-${String(Date.now()).slice(-6)}`, { landsOn: '.draft-screen' })
      await expect(page.getByTestId('draft-timeout').first()).toHaveText(/\d+:\d+/)
      const firstId = await page.getByTestId('draft-card').first().getAttribute('data-card-id')
      expect(firstId).toBeTruthy()
      const cardLoc = page.locator(`[data-testid="draft-card"][data-card-id="${firstId}"]`)
      await expect(cardLoc).toBeEnabled()
      await hoverDraftCard(cardLoc)
      await page.mouse.down()
      const card = await cardLoc.boundingBox()
      await page.mouse.move(card!.x + card!.width / 2 + 20, card!.y + card!.height / 2 + 20, { steps: 4 })
      await expect(page.locator(`[data-testid="draft-booster"] [data-arena-card="${firstId}"]`)).toHaveCount(0)
      const side = await page.locator('[data-testid="draft-sideboard"] .arena-fan').boundingBox()
      await page.mouse.move(side!.x + side!.width / 2, side!.y + side!.height / 2, { steps: 12 })
      await expect(page.locator('[data-testid="draft-sideboard"] .arena-fan.is-hot')).toHaveCount(1)
      await page.mouse.up()
      await expect(page.getByTestId('draft-picked-banner')).toBeVisible({ timeout: 5_000 })
      await expect(page.locator(SIDE_PICKS)).toHaveCount(1)
      await expect(page.locator(SIDE_PICKS).first()).toHaveAttribute('data-arena-card', firstId!)
      await expect(page.locator(DECK_PICKS)).toHaveCount(0)
      await page.waitForTimeout(600)
      await page.screenshot({ path: 'e2e/shots/draft-drag-sideboard.png' })
    })
  })

  test('TRN-21: full screen, booster left, deck right, sideboard below, all three with the same card size', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await page.goto('/')
    await dismissSetupWizard(page)
    await page.evaluate(() => {
      const booster = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`b-${i}`, { id: `b-${i}`, expansionSetCode: 'M21', cardNumber: String(10 + i * 13), name: `Card ${i}` }]))
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      store?.setState({
        draft: {
          draftId: 'draft-test-p1',
          message: {
            draftView: { setNames: ['Core Set 2021'], setCodes: ['M21', 'M21', 'M21'], boosterNum: 1, cardNum: 1, players: ['a', 'b'] },
            draftPickView: { booster, picks: {}, picking: true, timeout: 60 },
          },
        },
        phase: 'game',
      })
    })
    await expect(page.getByTestId('draft-booster')).toBeVisible({ timeout: 10_000 })
    const booster = await page.locator('.draft-booster-area').boundingBox()
    const deck = await page.getByTestId('draft-picks').boundingBox()
    const side = await page.getByTestId('draft-sideboard').boundingBox()
    const screen = await page.locator('.draft-screen').boundingBox()
    expect(booster && deck && side && screen).toBeTruthy()
    expect(screen!.width).toBeGreaterThanOrEqual(1365)
    expect(screen!.height).toBeGreaterThanOrEqual(767)
    expect(booster!.x + booster!.width).toBeLessThanOrEqual(deck!.x + 1)
    expect(Math.abs(booster!.width - deck!.width)).toBeLessThanOrEqual(2)
    expect(side!.y).toBeGreaterThanOrEqual(Math.max(booster!.y + booster!.height, deck!.y + deck!.height) - 1)
    expect(side!.y + side!.height).toBeLessThanOrEqual(screen!.y + screen!.height + 1)
    const boosterCard = await page.locator('[data-testid="draft-booster"] .arena-fan-probe').boundingBox()
    const deckCard = await page.locator('[data-testid="draft-picks"] .arena-fan-probe').boundingBox()
    const sideCard = await page.locator('[data-testid="draft-sideboard"] .arena-fan-probe').boundingBox()
    expect(boosterCard!.width).toBe(deckCard!.width)
    expect(sideCard!.width).toBe(deckCard!.width)
    await page.waitForTimeout(800)
    await page.screenshot({ path: 'e2e/shots/draft-laptop-pick1.png' })
  })
})

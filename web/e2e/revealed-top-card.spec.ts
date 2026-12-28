import type { Locator, Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'

fakeOnly()

type Top = { id: string; name: string } | null

const TITAN: Top = { id: 'top-1', name: 'Primeval Titan' }
const BOLT: Top = { id: 'top-2', name: 'Lightning Bolt' }

const card = (id: string, name: string, type: string) => ({ id, name, displayName: name, parentId: id, cardTypes: [type], manaValue: 1, expansionSetCode: '', cardNumber: '0' })

/** Bob, the first rival, is the only one with a revealed top card. */
function table(seats: number, top: Top, spectator = false) {
  const players = ['Alice', 'Bob', 'Carol', 'Dave'].slice(0, seats).map((name, i) => {
    const id = `p${i + 1}`
    return {
      playerId: id, name, life: 40, controlled: i === 0 && !spectator, isActive: i === 0, hasPriority: i === 0, isHuman: true, hasLeft: false,
      battlefield: { [`${id}-l`]: card(`${id}-l`, 'Forest', 'LAND'), [`${id}-c`]: { ...card(`${id}-c`, 'Grizzly Bears', 'CREATURE'), power: '2', toughness: '2' } },
      graveyard: { [`${id}-g`]: card(`${id}-g`, 'Opt', 'INSTANT') }, exile: {}, handCount: 4, libraryCount: 58, counters: [], commandList: [], designationNames: [],
      topCard: i === 1 && top ? card(top.id, top.name, 'CREATURE') : null,
      manaPool: { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 }, timers: {},
    }
  })
  return {
    players, myPlayerId: spectator ? null : 'p1', myHand: spectator ? {} : { h1: card('h1', 'Island', 'LAND') }, opponentHands: {}, watchedHands: {},
    turn: 4, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1', activePlayerName: 'Alice', priorityPlayerName: 'Alice',
    stack: {}, combat: [], canPlayObjects: {}, revealed: [], exiles: {},
  }
}

async function show(page: Page, game: object, panel = false) {
  await page.evaluate(({ game, panel }) => {
    const store = (globalThis as unknown as { __mageStore: { getState: () => { settings: object }; setState: (s: unknown) => void } }).__mageStore
    store.setState({ phase: 'game', gameId: 'g1', settings: { ...store.getState().settings, boardSpotlight: panel }, game })
  }, { game, panel })
}

async function open(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  await dismissSetupWizard(page)
  await page.mouse.move(1, 1)
}

/** What a player sees of a library: the face's name, whether it is upright, and whether its middle is on screen with nothing over it. */
async function seen(library: Locator) {
  return library.evaluate((el) => {
    const slot = el.querySelector<HTMLElement>('.card-slot')
    if (!slot) return null
    const pile = el.getBoundingClientRect()
    const face = slot.getBoundingClientRect()
    const x = face.left + face.width / 2
    const y = (Math.max(face.top, pile.top) + Math.min(face.bottom, pile.bottom)) / 2
    const transform = getComputedStyle(slot).transform
    return { name: slot.dataset.cardName, upright: transform === 'none', onTop: el.contains(document.elementFromPoint(x, y)) }
  })
}

const LIBRARY = ':is([data-testid="pile-card-library"], .library-chip, .library-stack)'
const libraryOf = (page: Page, id: string) => page.locator(`[data-player-id="${id}"] ${LIBRARY}`).first()

const LAYOUTS = [
  { name: 'one rival', width: 1600, height: 900, seats: 2 },
  { name: 'three rivals', width: 1366, height: 768, seats: 4 },
  { name: 'three rivals on a tablet', width: 820, height: 1180, seats: 4 },
  { name: 'the side panel', width: 1600, height: 900, seats: 4, panel: true },
  { name: 'a watched table', width: 1600, height: 900, seats: 4, spectator: true },
  { name: 'one rival on a phone', width: 390, height: 844, seats: 2 },
  { name: 'three rivals on a phone', width: 390, height: 844, seats: 4 },
]

for (const layout of LAYOUTS) {
  test(`BRD-77: a rival's revealed top card is seen, changes and goes away with ${layout.name} @board`, async ({ page }) => {
    await open(page, layout.width, layout.height)
    const library = libraryOf(page, 'p2')
    const face = (top: Top) => show(page, table(layout.seats, top, layout.spectator), layout.panel)
    await face(TITAN)
    await expect.poll(() => seen(library)).toEqual({ name: 'Primeval Titan', upright: true, onTop: true })
    await face(BOLT)
    await expect.poll(() => seen(library)).toEqual({ name: 'Lightning Bolt', upright: true, onTop: true })
    await face(null)
    await expect(page.locator('.has-top-revealed')).toHaveCount(0)
    await expect(page.locator(`[data-player-id="p2"] ${LIBRARY} .card-slot`)).toHaveCount(0)
  })
}

test("BRD-77: a shrunk rival keeps its revealed top card, and pointing at it previews the card @board", async ({ page }) => {
  await open(page, 1366, 768)
  await show(page, table(4, TITAN))
  await page.getByTestId('tor-seat-p3').click()
  const library = libraryOf(page, 'p2')
  await expect(library).toHaveClass(/library-chip/)
  await expect.poll(() => seen(library)).toEqual({ name: 'Primeval Titan', upright: true, onTop: true })
  await expect(library.locator('.chip-count'), 'the strip keeps its count beside the card').toBeVisible()
  await library.hover()
  await expect(page.locator('.floating-card-preview')).toBeVisible()
})

test.describe('touch', () => {
  test.use({ hasTouch: true })

  test("BRD-77: on a phone nothing in a rival's row covers another, and a tap opens the library on the card @board", async ({ page }) => {
    await open(page, 390, 844)
    await show(page, table(4, TITAN))
    const library = libraryOf(page, 'p2')
    await expect.poll(() => seen(library)).not.toBeNull()
    const overlaps = await library.evaluate((el) => {
      const row = el.closest('.bz-status-row')!
      const column = row.closest('.arena-opp-cell')!.getBoundingClientRect()
      const boxes = ['.player-avatar', '.hand-back-stack', '.library-chip'].map((s) => row.querySelector(s)!.getBoundingClientRect())
      const over = (a: DOMRect, b: DOMRect) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5
      const crossed = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => over(a, b))).length
      return { crossed, outside: boxes.some((b) => b.right > column.right + 0.5 || b.left < column.left - 0.5) }
    })
    expect(overlaps).toEqual({ crossed: 0, outside: false })

    await library.tap()
    const viewer = page.locator('.library-overlay')
    await expect(viewer).toBeVisible()
    await expect(viewer.locator('.is-revealed .card-slot')).toHaveAttribute('data-card-name', 'Primeval Titan')
  })
})

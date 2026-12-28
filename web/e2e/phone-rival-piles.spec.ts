import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'

fakeOnly()

const card = (id: string, name: string, type: string) => ({ id, name, displayName: name, parentId: id, cardTypes: [type], manaValue: 1, expansionSetCode: '', cardNumber: '0' })

/** Every rival with what competes for the width of its row: a long name, a life of three digits, a counter, a clock and a Commander library. */
function table(rivals: number, colours: number, revealed = false) {
  const players = ['Alice', 'Bartolomeo', 'Jemoer', 'Luxor'].slice(0, rivals + 1).map((name, i) => {
    const id = `p${i + 1}`
    const pool = Object.fromEntries(['white', 'blue', 'black', 'red', 'green', 'colorless'].map((c, k) => [c, i > 0 && k < colours ? 2 : 0]))
    return {
      playerId: id, name, life: 100, controlled: i === 0, isActive: i === 0, hasPriority: i === 0, isHuman: true, hasLeft: false,
      battlefield: { [`${id}-l`]: card(`${id}-l`, 'Forest', 'LAND'), [`${id}-c`]: { ...card(`${id}-c`, 'Grizzly Bears', 'CREATURE'), power: '2', toughness: '2' } },
      graveyard: Object.fromEntries(Array.from({ length: 12 }, (_, k) => [`${id}-g${k}`, card(`${id}-g${k}`, 'Opt', 'INSTANT')])),
      exile: { [`${id}-x`]: card(`${id}-x`, 'Shock', 'INSTANT') }, handCount: 7, libraryCount: 100, counters: [{ name: 'poison', count: 5 }],
      priorityTimeLeftSecs: 1800, bufferTimeLeft: 15, commandList: [], designationNames: [], topCard: i === 1 && revealed ? card('top', 'Primeval Titan', 'CREATURE') : null, manaPool: pool, timers: {},
    }
  })
  return {
    players, myPlayerId: 'p1', myHand: { h1: card('h1', 'Island', 'LAND') }, opponentHands: {}, watchedHands: {},
    turn: 4, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1', activePlayerName: 'Alice', priorityPlayerName: 'Alice',
    stack: {}, combat: [], canPlayObjects: {}, revealed: [], exiles: {},
  }
}

async function show(page: Page, game: object) {
  await page.evaluate((game) => {
    const store = (globalThis as unknown as { __mageStore: { getState: () => { settings: object }; setState: (s: unknown) => void } }).__mageStore
    store.setState({ phase: 'game', gameId: 'g1', settings: { ...store.getState().settings, boardSpotlight: false }, game })
  }, game)
}

/** What is wrong with each rival's status row, in words; nothing when every part is drawn whole, apart and in reach. */
function faults(page: Page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('.arena-opp-cell')).flatMap((cell) => {
    const row = cell.querySelector('.bz-status-row')!
    const column = cell.getBoundingClientRect()
    const field = Math.min(...Array.from(cell.querySelectorAll('.bz-band')).map((b) => b.getBoundingClientRect().top))
    const chip = row.querySelector('.player-info-bar')!.getBoundingClientRect()
    const box = (s: string) => row.querySelector(s)?.getBoundingClientRect() ?? new DOMRect()
    const found: string[] = []
    const parts = ['.player-info-bar', '.player-avatar', '.hand-back-stack', '.library-chip', '.graveyard-chip', '.exile-chip'].map((s) => ({ s, b: box(s) }))
    for (const { s, b } of parts) {
      if (!b.width) found.push(`${s} is not drawn`)
      else if (b.left < column.left - 0.5 || b.right > column.right + 0.5) found.push(`${s} leaves its column`)
      else if (b.bottom > field + 0.5 && s !== '.hand-back-stack') found.push(`${s} is over the battlefield`)
    }
    for (const [i, a] of parts.entries()) {
      for (const c of parts.slice(i + 1).filter((p) => p.s !== '.player-avatar')) {
        if (Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left) > 0.5 && Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top) > 0.5) found.push(`${a.s} and ${c.s} overlap`)
      }
    }
    if (Array.from(row.querySelectorAll('.mana-inline-count')).some((c) => c.getBoundingClientRect().right > column.right + 0.5)) found.push('the mana leaves its column')
    // The chip clips what does not fit, so its parts are read against its edge.
    if (box('.player-name').width < 24) found.push('the name is a letter')
    if (!box('.life-value').width || box('.life-value').right > chip.right) found.push('the life is cut')
    for (const s of ['.library-chip', '.graveyard-chip', '.exile-chip']) {
      const b = box(s)
      const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
      if (b.width && !row.querySelector(s)!.contains(top)) found.push(`${s} is covered by ${top?.className}`)
      if (box(`${s} .chip-count`).right > b.right + 0.5) found.push(`${s} cuts its count`)
    }
    return found.map((f) => `${cell.getAttribute('data-testid')}: ${f}`)
  }))
}

test.describe('touch', () => {
  test.use({ hasTouch: true })

  for (const width of [390, 360]) {
    for (const rivals of [1, 2, 3]) {
      test(`BRD-36: at ${width} px each of ${rivals} rival(s) shows its library, graveyard and exile, and a tap opens them @board`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 })
        await page.goto('/')
        await dismissSetupWizard(page)
        for (const colours of [0, 2, 6]) {
          await show(page, table(rivals, colours))
          await expect(page.locator('.arena-opp-cell')).toHaveCount(rivals)
          await expect(page.locator('.arena-opp-cell .mana-inline-pip')).toHaveCount(rivals * colours)
          await expect.poll(() => faults(page), `${colours} colours of floating mana`).toEqual([])
        }
        await show(page, table(rivals, 0, true))
        await expect(page.locator('.arena-opp-cell .library-chip.has-top-revealed')).toHaveCount(1)
        await expect.poll(() => faults(page), 'a revealed top card (BRD-77)').toEqual([])

        await show(page, table(rivals, 0))
        const last = page.locator('.arena-opp-cell').last()
        for (const [chip, viewer] of [['.library-chip', '.library-overlay'], ['.graveyard-chip', '.pile-overlay'], ['.exile-chip', '.pile-overlay']]) {
          await last.locator(chip).tap()
          await expect(page.locator(viewer)).toBeVisible()
          await page.keyboard.press('Escape')
          await expect(page.locator(viewer)).toHaveCount(0)
        }
      })
    }
  }
})

import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { richCommanderGame, showGame } from './support/rich-game'
import type { Page } from '@playwright/test'

fakeOnly()

type Rec = Record<string, any>

/** Every arrow of this combat: an attack, a tie of a blocker and what a spell points at. */
const ARROWS = [
  ['mira-ninja', 'p-tobias'],
  ['tobias-cathar', 'mira-yuriko'],
  ['st-1', 'tobias-edgar'],
] as const

/** A line stops a dart (13 px) short of its card, and a card still turning or growing adds a little. */
const REACH_PX = 20

/** Mira attacks Tobias with two creatures and he blocks one. The boards are full, so the cards of a
 *  board just drawn change size when it is laid out. */
function combatGame(): Rec {
  const game = richCommanderGame({
    step: 'DECLARE_BLOCKERS',
    stack: [{ id: 'st-1', name: 'Lightning Bolt', controllerId: 'p-ilse', targets: ['tobias-edgar'] }],
  }) as Rec
  for (const player of game.players) {
    for (let i = 0; i < 9; i++) {
      const id = `${player.playerId}-extra-${i}`
      player.battlefield[id] = { id, parentId: id, name: `Extra ${i}`, displayName: `Extra ${i}`, cardTypes: ['CREATURE'], power: '1', toughness: '1', manaValue: 2, expansionSetCode: '', cardNumber: '0' }
    }
  }
  const mira = game.players[1].battlefield
  const tobias = game.players[2].battlefield
  mira['mira-ninja'].tapped = true
  mira['mira-yuriko'].tapped = true
  game.activePlayerId = 'p-mira'
  game.activePlayerName = 'Mira'
  game.combat = [
    { attackers: { 'mira-ninja': mira['mira-ninja'] }, blockers: {}, defenderId: 'p-tobias' },
    { attackers: { 'mira-yuriko': mira['mira-yuriko'] }, blockers: { 'tobias-cathar': tobias['tobias-cathar'] }, defenderId: 'p-tobias', isBlocked: true },
  ]
  return game
}

/**
 * Reads the arrows against their cards in every frame, once the page has been laid out and right
 * before it is painted: an observer of a box that changes size in each frame runs exactly there.
 */
async function watchArrows(page: Page): Promise<void> {
  await page.evaluate(({ arrows, reach }) => {
    const state = { problems: [] as string[], now: [] as string[] }
    ;(window as unknown as { __arrows: typeof state }).__arrows = state
    const boxOf = (id: string): DOMRect | null => {
      const card = document.querySelector(`[data-card-id="${id}"]`)
      const el = card?.querySelector('.stack-thumb') ?? card ?? document.querySelector(`[data-player-id="${id}"] [data-player-anchor]`)
      const box = el?.getBoundingClientRect()
      return el && box && box.width > 0 && getComputedStyle(el).visibility !== 'hidden' ? box : null
    }
    const read = () => {
      state.now = []
      for (const [from, to] of arrows) {
        const ends = [boxOf(from), boxOf(to)]
        if (!ends[0] || !ends[1]) {
          state.now.push(`${from} -> ${to}: an end is not on screen`)
          continue
        }
        const path = document.querySelector<SVGPathElement>(`[data-arrow-from="${from}"][data-arrow-to="${to}"] .arrow-path`)
        if (!path) {
          state.now.push(`${from} -> ${to}: both ends drawn and no arrow`)
          continue
        }
        const matrix = path.getScreenCTM()!
        ;[0, path.getTotalLength()].forEach((at, i) => {
          const point = path.getPointAtLength(at).matrixTransform(matrix)
          const box = ends[i]!
          const off = Math.round(Math.hypot(
            Math.max(box.left - point.x, 0, point.x - box.right),
            Math.max(box.top - point.y, 0, point.y - box.bottom),
          ))
          if (off > reach) state.now.push(`${from} -> ${to}: ${i === 0 ? 'starts' : 'ends'} ${off} px away from its card`)
        })
      }
      // A copy is hidden in the frame it is mounted in, and so are its arrows.
      state.problems.push(...state.now.filter((line) => !line.endsWith('not on screen')))
    }
    const probe = document.createElement('div')
    probe.style.cssText = 'position:fixed;left:-9px;top:0;width:1px;height:1px'
    document.body.appendChild(probe)
    new ResizeObserver(read).observe(probe)
    const tick = () => {
      probe.style.width = probe.style.width === '1px' ? '2px' : '1px'
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, { arrows: ARROWS, reach: REACH_PX })
}

const arrowsNow = (page: Page) => page.evaluate(() => (window as unknown as { __arrows: { now: string[] } }).__arrows.now)
const framesSeen = (page: Page) => page.evaluate(() => (window as unknown as { __arrows: { problems: string[] } }).__arrows.problems.splice(0))

async function setSettings(page: Page, patch: Rec): Promise<void> {
  await page.evaluate((change) => {
    const store = (globalThis as unknown as { __mageStore: { getState: () => Rec; setState: (s: unknown) => void } }).__mageStore
    store.setState({ settings: { ...store.getState().settings, ...change } })
  }, patch)
}

async function setStore(page: Page, patch: Rec): Promise<void> {
  await page.evaluate((change) => {
    (globalThis as unknown as { __mageStore: { setState: (s: unknown) => void } }).__mageStore.setState(change)
  }, patch)
}

/** The arrows are in place, and stay there once the cards have stopped moving. */
async function expectArrows(page: Page, when: string): Promise<void> {
  await expect.poll(() => arrowsNow(page), { message: when, timeout: 5_000 }).toEqual([])
  await page.waitForTimeout(500)
  expect(await arrowsNow(page), `${when}, at rest`).toEqual([])
  for (const [from, to] of ARROWS) {
    await expect(page.locator(`[data-arrow-from="${from}"][data-arrow-to="${to}"]`), when).toHaveCount(1)
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?mute=1')
  await dismissSetupWizard(page)
  await showGame(page, combatGame(), { boardSpotlight: true, boardFill: true })
  await expect(page.getByTestId('spotlight-board')).toBeVisible({ timeout: 10_000 })
  await page.mouse.move(900, 20)
  await watchArrows(page)
  await expectArrows(page, 'the board just drawn')
  await framesSeen(page)
})

test('BRD-10: swapping boards in a combat keeps every arrow on its card, in every frame and with no new view @spotlight', async ({ page }) => {
  for (const seat of ['p-mira', 'p-tobias', 'p-adam', 'p-tobias', 'p-mira', 'p-adam']) {
    await page.getByTestId(`spotlight-head-${seat}`).click()
    await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', seat)
    await page.mouse.move(900, 20)
    await expectArrows(page, `${seat} in the main area`)
    expect(await framesSeen(page), `frames painted while ${seat} came to the main area`).toEqual([])
  }
})

test('BRD-10: a board brought to the main area by a declaration or a new turn brings its arrows @spotlight', async ({ page }) => {
  await page.getByTestId('spotlight-head-p-tobias').click()
  await expectArrows(page, 'the defender in the main area')
  await framesSeen(page)
  await setStore(page, { combat: { mode: 'block', selectable: ['adam-fanatic'], chosen: [], pending: null } })
  await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p-adam')
  await expectArrows(page, 'the own board back for a declaration (BRD-9)')
  await setStore(page, { combat: null })
  await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p-tobias')
  await expectArrows(page, 'the declaration over')
  await setSettings(page, { spotlightFollowTurn: true })
  await setStore(page, { game: { ...combatGame(), turn: 8 } })
  await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p-mira')
  await expectArrows(page, 'the board following the turn (BRD-71)')
  expect(await framesSeen(page), 'frames painted meanwhile').toEqual([])
})

test('BRD-10: the arrows follow the copies when the panel is resized, scrolled, hidden and shown, or a seat leaves @spotlight', async ({ page }) => {
  for (const width of [35, 15, 22]) {
    await setSettings(page, { boardSpotlightPanel: width })
    await expectArrows(page, `the panel at ${width}% (BRD-13)`)
  }
  await setSettings(page, { boardSpotlightPanel: 35 })
  await expectArrows(page, 'the panel wide enough to scroll')
  await framesSeen(page)
  const scrolled = await page.getByTestId('spotlight-panel-list').evaluate((el) => {
    el.scrollTop = 120
    return el.scrollTop
  })
  expect(scrolled, 'the panel scrolls').toBeGreaterThan(0)
  await expectArrows(page, 'the panel scrolled')
  expect(await framesSeen(page), 'frames painted while it scrolled').toEqual([])
  await setSettings(page, { boardSpotlight: false })
  await expect(page.getByTestId('arena-board')).toBeVisible()
  await expectArrows(page, 'the panel hidden')
  await setSettings(page, { boardSpotlight: true })
  await expect(page.getByTestId('spotlight-board')).toBeVisible()
  await expectArrows(page, 'the panel shown again')
  const game = combatGame()
  game.players[3] = { ...game.players[3], hasLeft: true, battlefield: {} }
  await setStore(page, { game })
  await expect(page.getByTestId('spotlight-head-p-ilse')).toHaveClass(/is-out/)
  await expectArrows(page, 'the first seat of the panel out of the game')
})

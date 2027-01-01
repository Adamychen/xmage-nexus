import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import type { Page } from '@playwright/test'

fakeOnly()

interface Scene {
  seats: number
  active: string
  main: string
  hand: number
  panel: number
  commander?: boolean
}

function gameOf({ seats, active, hand, commander }: Scene) {
  const land = (id: string) => ({ id, name: 'Forest', parentId: id, cardTypes: ['Land'], tapped: false, manaValue: 0, expansionSetCode: '', cardNumber: '0' })
  const players = Array.from({ length: seats }, (_, i) => {
    const id = `p${i + 1}`
    return {
      playerId: id,
      name: ['Alice', 'Bob', 'Carol', 'Dave'][i],
      life: 40,
      controlled: i === 0,
      isActive: id === active,
      hasPriority: i === 0,
      isHuman: i === 0,
      defeated: false,
      left: false,
      battlefield: { [`${id}-land`]: land(`${id}-land`) },
      handCount: i === 0 ? hand : 4,
      libraryCount: 40,
      counters: [],
      commandList: commander ? [{ id: `cmd-${id}`, name: `Commander ${id}`, mageObjectType: 'COMMANDER' }] : [],
      designationNames: [],
      manaPool: { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 },
      timers: {},
    }
  })
  return {
    players,
    myPlayerId: 'p1',
    myHand: Object.fromEntries(Array.from({ length: hand }, (_, i) => [`h-${i}`, land(`h-${i}`)])),
    opponentHands: {},
    watchedHands: {},
    turn: 4,
    phase: 'PRECOMBAT_MAIN',
    step: 'PRECOMBAT_MAIN',
    activePlayerId: active,
    activePlayerName: active,
    priorityPlayerName: 'Alice',
    stack: {},
    combat: [],
    canPlayObjects: {},
    revealed: [],
    exiles: {},
  }
}

async function open(page: Page) {
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(400)
}

async function show(page: Page, scene: Scene) {
  await page.evaluate(({ game, panel }: { game: object; panel: number }) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    store?.setState({
      phase: 'game',
      gameId: 'g1',
      settings: { ...store.getState().settings, boardFill: true, boardSpotlight: true, boardSpotlightPanel: panel },
      game,
    })
  }, { game: gameOf(scene), panel: scene.panel })
  const main = page.getByTestId('spotlight-main')
  await expect(main).toBeVisible({ timeout: 10_000 })
  if ((await main.getAttribute('data-main-seat')) !== scene.main) await page.getByTestId(`spotlight-head-${scene.main}`).click()
  await expect(main).toHaveAttribute('data-main-seat', scene.main)
  await expect(page.locator('[data-testid="hand-bar"] .hand-card-slot[data-hand-id]')).toHaveCount(scene.hand)
  await page.mouse.move(1, 1)
  await settleHand(page)
}

/** Quiet for longer than the bar takes to look at its drawn fan again (320 ms) and resize it. */
async function settleHand(page: Page) {
  await page.evaluate(() => new Promise<void>((resolve) => {
    const started = performance.now()
    let last = ''
    let since = started
    const frame = () => {
      const bar = document.querySelector('[data-testid="hand-bar"]')
      const now = Array.from(bar?.querySelectorAll('.hand-card') ?? []).map((el) => Math.round(el.getBoundingClientRect().left)).join() + bar?.getAttribute('style')
      if (now !== last) {
        last = now
        since = performance.now()
      }
      if (performance.now() - since > 600 || performance.now() - started > 5000) resolve()
      else requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  }))
}

/** How far the drawn fan stands from each edge of the main area; negative is past it. */
async function fanRoom(page: Page): Promise<{ left: number; right: number }> {
  return page.evaluate(() => {
    const main = document.querySelector('[data-testid="spotlight-main"]')!.getBoundingClientRect()
    const cards = Array.from(document.querySelectorAll('[data-testid="hand-bar"] .hand-card')).map((el) => el.getBoundingClientRect())
    return {
      left: Math.round(Math.min(...cards.map((r) => r.left)) - main.left),
      right: Math.round(main.right - Math.max(...cards.map((r) => r.right))),
    }
  })
}

const HANDS = [1, 3, 7, 10, 15]

for (const vp of [
  { width: 1920, height: 1080, panels: [35], commander: true },
  { width: 1366, height: 768, panels: [15, 35], commander: true },
  { width: 390, height: 844, panels: [15, 35], commander: false },
]) {
  test.describe(`${vp.width}x${vp.height}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    for (const panel of vp.panels) {
      test(`HND-2: with the side panel at ${panel}% the whole fan stays inside the main area, at rest and lifted @hand-bar @spotlight`, async ({ page }) => {
        await open(page)
        const crossed: string[] = []
        for (const hand of HANDS) {
          await show(page, { seats: 2, active: 'p1', main: 'p2', hand, panel, commander: vp.commander })
          const rest = await fanRoom(page)
          // The opening hand is the whole fan lifted with no card grown (PRM-2).
          await page.getByTestId('hand-bar').evaluate((el) => el.classList.add('is-raised'))
          await settleHand(page)
          const lifted = await fanRoom(page)
          await page.getByTestId('hand-bar').evaluate((el) => el.classList.remove('is-raised'))
          for (const [pose, room] of [['at rest', rest], ['lifted', lifted]] as const) {
            if (room.left < 0) crossed.push(`${hand} cards ${pose}: ${-room.left} px into the panel`)
            if (room.right < 0) crossed.push(`${hand} cards ${pose}: ${-room.right} px past the right edge`)
          }
        }
        expect(crossed).toEqual([])
      })
    }
  })
}

test.describe('1366x768', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('HND-2, BRD-74: a card of the own hand that passes over the panel is painted over the gold frame @hand-bar @spotlight', async ({ page }) => {
    await open(page)
    await show(page, { seats: 2, active: 'p1', main: 'p2', hand: 10, panel: 30 })
    // The frame takes no clicks, so it is out of hit testing: let it in, to ask what is on top.
    await page.addStyleTag({ content: '.turn-sweep rect { pointer-events: all !important; }' })
    const overFrame = () => page.evaluate(() => {
      const cell = document.querySelector('.spotlight-copy-item[data-seat-id="p1"]')!
      const frame = cell.querySelector(':scope > .turn-sweep')!.getBoundingClientRect()
      const seen = new Set<string>()
      for (let y = Math.ceil(frame.top) + 10; y < Math.min(frame.bottom - 10, window.innerHeight); y += 4) {
        const stack = document.elementsFromPoint(frame.right, y)
        if (!stack.some((el) => el.matches('.hand-card')) || !stack.some((el) => el.closest('.turn-sweep'))) continue
        seen.add(stack[0].closest('.hand-card') ? 'card' : stack[0].closest('.turn-sweep') ? 'frame' : stack[0].className.toString())
      }
      return [...seen]
    })

    // HND-3: the neighbours of the grown card slide aside, the first one over the panel.
    const fourth = (await page.locator('[data-testid="hand-bar"] .hand-card').nth(3).boundingBox())!
    await page.mouse.move(fourth.x + 30, fourth.y + 40)
    await settleHand(page)
    expect(await overFrame(), 'the card that slid over the panel covers the frame').toEqual(['card'])

    const copy = await page.evaluate(() => {
      const cell = document.querySelector('.spotlight-copy-item[data-seat-id="p1"]')!
      const r = cell.getBoundingClientRect()
      return document.elementsFromPoint(r.left + 1.5, r.top + r.height / 2)[0].closest('.turn-sweep') !== null
    })
    expect(copy, 'and inside its own cell the frame is still on top').toBe(true)
  })
})

import { expect, type Page } from '@playwright/test'
import { dismissSetupWizard } from './start-game'

/** A game put straight into the store: the hand on its own, with no server behind it. */
export interface HandScene {
  seats: number
  active: string
  hand: number
  commander?: boolean
  /** The seat in the main area and the width of the side panel, in percent; without them there is no panel. */
  main?: string
  panel?: number
}

function gameOf({ seats, active, hand, commander }: HandScene) {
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

export async function openHandScene(page: Page) {
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(400)
}

export async function showHand(page: Page, scene: HandScene) {
  await page.evaluate(({ game, panel }: { game: object; panel?: number }) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    store?.setState({
      phase: 'game',
      gameId: 'g1',
      settings: { ...store.getState().settings, boardFill: true, boardSpotlight: panel !== undefined, ...(panel !== undefined && { boardSpotlightPanel: panel }) },
      game,
    })
  }, { game: gameOf(scene), panel: scene.panel })
  if (scene.main !== undefined) {
    const main = page.getByTestId('spotlight-main')
    await expect(main).toBeVisible({ timeout: 10_000 })
    if ((await main.getAttribute('data-main-seat')) !== scene.main) await page.getByTestId(`spotlight-head-${scene.main}`).click()
    await expect(main).toHaveAttribute('data-main-seat', scene.main)
  }
  await expect(page.locator('[data-testid="hand-bar"] .hand-card-slot[data-hand-id]')).toHaveCount(scene.hand)
  await page.mouse.move(1, 1)
  await settleHand(page)
}

/** Quiet for longer than the bar takes to look at its drawn fan again (320 ms) and resize it. */
export async function settleHand(page: Page) {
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

import { test, expect } from './fixtures'
import type { Page } from '@playwright/test'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard, quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { manaPools } from './support/mana-overlap'
import { manaUndoScenario } from '../fixtures/scenarios/manaUndo'
import { GAME_ID } from '../fixtures/humanGameConstants'
import { commanderShowcaseGameView } from '../src/__fixtures__/commanderShowcase'
fakeOnly()

const tappedLands = (page: Page) => page.evaluate(() => {
  const store = (globalThis as unknown as { __mageStore: { getState: () => { game: { players: Array<{ controlled: boolean; battlefield: Record<string, { tapped: boolean }> }> } } } }).__mageStore
  return Object.values(store.getState().game.players.find((p) => p.controlled)!.battlefield).filter((land) => land.tapped).length
})

/** What the page itself answered the game with. The suite's helper passes on its own over another connection. */
const answers = (sent: Array<Record<string, unknown> | null>) => sent.flatMap((frame) => {
  const action = String(frame?.action ?? '')
  const args = (frame?.args ?? {}) as Record<string, unknown>
  if (action === 'sendPlayerAction') return args.action === 'UNDO' ? ['UNDO'] : []
  return /^sendPlayer(UUID|Boolean|ManaType)$/.test(action) ? [`${action} ${String(args.value)}`] : []
})

/** The furthest any edge has moved between two looks at the table. */
function shift(a: unknown, b: unknown): number {
  const from = [a].flat(4) as number[]
  const to = [b].flat(4) as number[]
  return from.length === to.length ? Math.max(0, ...from.map((v, i) => Math.abs(v - to[i]))) : Infinity
}

/** Where things are, and what takes a click at the corners and the middle of the undo. */
const layout = (page: Page) => page.evaluate(() => {
  const box = (el: Element | null) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return [r.left, r.top, r.right, r.bottom].map(Math.round)
  }
  const undo = document.querySelector('[data-testid="mana-undo"]')
  const own = Array.from(document.querySelectorAll('.mana-inline')).filter((el) => el.getBoundingClientRect().width > 0 && !el.closest('.opponent-zone'))
  const r = undo?.getBoundingClientRect()
  const clickable = !!undo && !!r && [[0.5, 0.5], [0.06, 0.5], [0.94, 0.5], [0.5, 0.1], [0.5, 0.9]].every(([fx, fy]) => {
    const top = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy)
    return !!top && undo.contains(top)
  })
  return {
    clickable,
    onScreen: !!r && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    undo: box(undo),
    pool: box(own[0] ?? null),
    action: box(document.querySelector('.game-dock-row')),
    cards: Array.from(document.querySelectorAll('.zone-bottom .bz-band .card-slot, .hand-bar .hand-card')).map(box),
  }
})

/** The layout once the table has stopped moving: cards are still being dealt when a game opens. */
async function settled(page: Page) {
  let last = await layout(page)
  await expect.poll(async () => {
    await page.waitForTimeout(300)
    const now = await layout(page)
    const moved = shift([last.pool, last.action, last.cards], [now.pool, now.action, now.cards])
    last = now
    return moved
  }, { timeout: 15_000 }).toBe(0)
  return last
}

const setSaved = (page: Page, statesSavedSize: number) => page.evaluate((statesSavedSize) => {
  type Player = { controlled: boolean }
  const store = (globalThis as unknown as { __mageStore: { getState: () => { game: { players: Player[] } }; setState: (s: unknown) => void } }).__mageStore
  const { game } = store.getState()
  store.setState({ game: { ...game, players: game.players.map((p) => (p.controlled ? { ...p, statesSavedSize } : p)) } })
}, statesSavedSize)

test.describe('Undo of the floating mana', { tag: '@manaundo' }, () => {
  for (const [width, height] of [[1280, 800], [1920, 1080], [390, 844], [360, 740]] as const) {
    test(`MNA-19: one press untaps the lands and empties the pool at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await withFakeServer(() => manaUndoScenario(), async () => {
        const { pageErrors, sent } = await quickStartGame(page, { prefix: 'mu', skipAsks: true })
        const undo = page.getByTestId('mana-undo')
        await expect(undo).toHaveCount(1)
        expect(await tappedLands(page)).toBe(3)
        await page.mouse.move(1, 1)
        await expect.poll(async () => { const { clickable, onScreen } = await layout(page); return { clickable, onScreen } }).toEqual({ clickable: true, onScreen: true })
        await expect.poll(async () => (await manaPools(page)).filter((p) => p.shared.length > 0)).toEqual([])

        // The button takes no room from anything: without it the pool, the action and the cards are where they were.
        const shown = await settled(page)
        await setSaved(page, -1)
        await expect(undo).toHaveCount(0)
        const gone = await settled(page)
        expect(shift([shown.pool, shown.action, shown.cards], [gone.pool, gone.action, gone.cards])).toBeLessThanOrEqual(1)
        await setSaved(page, 2)

        await undo.click()
        await expect(undo).toHaveCount(0)
        await expect.poll(() => tappedLands(page)).toBe(0)
        await expect.poll(async () => (await manaPools(page)).filter((p) => p.symbols > 0)).toEqual([])
        await page.waitForTimeout(500)
        expect(answers(sent), 'the undo, the real state, and no pass').toEqual(['UNDO', `sendPlayerUUID ${GAME_ID}`])
        expect(pageErrors).toEqual([])
      })
    })
  }

  for (const panel of [false, true]) {
    test(`MNA-19: six colours at a four-player table leave it clear ${panel ? 'with' : 'without'} the side panel`, async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 })
      await page.goto('/')
      await dismissSetupWizard(page)
      await page.mouse.move(1, 1)
      const game = commanderShowcaseGameView('You')
      const manaPool = { white: 1, blue: 2, black: 1, red: 3, green: 1, colorless: 12 }
      const players = (game.players ?? []).map((p) => (p.controlled ? { ...p, manaPool, hasPriority: true, statesSavedSize: 1 } : p))
      await page.evaluate(({ game, panel }) => {
        const store = (globalThis as unknown as { __mageStore: { getState: () => { settings: object }; setState: (s: unknown) => void } }).__mageStore
        store.setState({
          phase: 'game', gameId: 'game-commander-showcase', game,
          settings: { ...store.getState().settings, boardSpotlight: panel },
        })
      }, { game: { ...game, players, stack: {} }, panel })
      await expect(page.locator('.spotlight-copy-slot[data-scale]')).toHaveCount(panel ? 3 : 0, { timeout: 30_000 })
      await expect(page.getByTestId('mana-undo')).toHaveCount(1)
      await expect.poll(async () => { const { clickable, onScreen } = await layout(page); return { clickable, onScreen } }).toEqual({ clickable: true, onScreen: true })
      await expect.poll(async () => (await manaPools(page)).filter((p) => p.shared.length > 0)).toEqual([])
      const at = await page.evaluate(() => {
        const undo = document.querySelector('[data-testid="mana-undo"]')!.getBoundingClientRect()
        return Array.from(document.querySelectorAll('.board-wrap .card-slot, .hand-bar .hand-card')).filter((card) => {
          const r = card.getBoundingClientRect()
          return r.width > 0 && r.left < undo.right && r.right > undo.left && r.top < undo.bottom && r.bottom > undo.top
        }).map((card) => card.className)
      })
      expect(at, 'no card under the button').toEqual([])
    })
  }

  test('MNA-19: a server that changes nothing leaves the lands tapped and the button usable', async ({ page }) => {
    await withFakeServer(() => manaUndoScenario({ ignores: true }), async () => {
      const { sent } = await quickStartGame(page, { prefix: 'mu', skipAsks: true })
      const undo = page.getByTestId('mana-undo')
      await undo.click()
      await expect(undo).toBeDisabled()
      await expect(undo).toBeEnabled({ timeout: 8_000 })
      expect(await tappedLands(page)).toBe(3)
      expect(answers(sent)).toEqual(['UNDO', `sendPlayerUUID ${GAME_ID}`])
    })
  })
})

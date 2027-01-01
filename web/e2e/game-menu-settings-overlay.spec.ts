import { fakeOnly } from './support/fake-mode'
import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { humanLeftScenario } from '../fixtures/scenarios/humanLeft'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame, dismissSetupWizard } from './support/start-game'

fakeOnly()

test('DLG-11: Settings opened from the game menu paints over the overlay of a left seat', { tag: '@board' }, async ({ page }) => {
  await withFakeServer(() => humanLeftScenario(), async () => {
    await quickStartGame(page, { prefix: 'slo' })

    await expect(page.locator('.player-zone .zone-defeated-overlay')).toBeVisible({ timeout: 15_000 })
    await page.getByTestId('eliminated-watch').click()

    await page.getByTestId('game-menu-btn').click()
    await page.getByTestId('game-menu-settings').click()
    await expect(page.getByTestId('settings-modal')).toBeVisible()

    // The overlay is pointer-events: none, so hit testing would skip it: make it hit-testable
    // to ask which element actually paints on top where the two overlap.
    await page.addStyleTag({ content: '.zone-defeated-overlay { pointer-events: auto !important; }' })

    const point = await page.evaluate(() => {
      const modal = document.querySelector('[data-testid="settings-modal"]')?.getBoundingClientRect()
      const overlay = document.querySelector('.player-zone .zone-defeated-overlay')?.getBoundingClientRect()
      if (!modal || !overlay) return null
      const left = Math.max(modal.left, overlay.left)
      const right = Math.min(modal.right, overlay.right)
      const top = Math.max(modal.top, overlay.top)
      const bottom = Math.min(modal.bottom, overlay.bottom)
      if (left >= right || top >= bottom) return null
      return { x: (left + right) / 2, y: (top + bottom) / 2 }
    })
    expect(point, 'the settings dialog must overlap the seat overlay in this viewport').not.toBeNull()

    const hitInsideSettings = await page.evaluate(({ x, y }) => {
      const hit = document.elementFromPoint(x, y)
      return !!hit?.closest('[data-testid="settings-modal"]')
    }, point!)
    expect(hitInsideSettings, 'the settings dialog must paint over the seat overlay').toBe(true)
  })
})

const seat = (id: string, name: string, controlled: boolean) => ({
  playerId: id, name, life: 40, controlled, isActive: controlled, hasPriority: controlled,
  isHuman: true, defeated: false, hasLeft: false, battlefield: {}, handCount: 0, libraryCount: 40,
  counters: [], commandList: [], designationNames: [],
  manaPool: { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 }, timers: {},
})

const onStack = (id: string, name: string) => ({
  id, name, parentId: id, cardTypes: ['Instant'], manaValue: 2, expansionSetCode: '', cardNumber: '0',
  rules: ['Counter target spell.'],
})

/**
 * DLG-15: the menu of the top strip is read over the stack, and the sheet that catches the click
 * outside covers the window. Both failed for the same reason: the strip's pill blurs its backdrop,
 * which traps everything inside it.
 */
test('DLG-15: the game menu opens over the stack and a click on the board closes it', { tag: '@board' }, async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.evaluate((game) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    const st = store?.getState() as { settings: Record<string, unknown> }
    store?.setState({ phase: 'game', gameId: 'g1', settings: { ...st.settings, boardFill: true }, game })
  }, {
    players: [seat('p1', 'Alice', true), seat('p2', 'Bob', false)],
    myPlayerId: 'p1', myHand: {}, opponentHands: {}, watchedHands: {},
    turn: 5, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1',
    activePlayerName: 'Alice', priorityPlayerName: 'Alice',
    stack: { s1: onStack('s1', 'Counterspell'), s2: onStack('s2', 'Lightning Bolt'), s3: onStack('s3', 'Shock') },
    combat: [], canPlayObjects: {}, revealed: [], exiles: {},
  })
  await expect(page.getByTestId('stack-zone')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('game-menu-btn').click()
  await expect(page.getByTestId('game-menu')).toBeVisible()

  const hit = await page.evaluate(() => {
    const menu = document.querySelector('[data-testid="game-menu"]')!.getBoundingClientRect()
    const stack = document.querySelector('[data-testid="stack-zone"]')!.getBoundingClientRect()
    const left = Math.max(menu.left, stack.left)
    const right = Math.min(menu.right, stack.right)
    const top = Math.max(menu.top, stack.top)
    const bottom = Math.min(menu.bottom, stack.bottom)
    if (left >= right || top >= bottom) return null
    const el = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
    return { inMenu: !!el?.closest('[data-testid="game-menu"]'), tag: el ? `${el.tagName}.${el.className}`.slice(0, 80) : 'none' }
  })
  expect(hit, 'the menu must overlap the stack in this viewport').not.toBeNull()
  expect(hit!.inMenu, `the stack paints over the menu: ${hit!.tag}`).toBe(true)

  // The sheet that closes the menu belongs to the window, not to the pill it hangs from.
  const sheet = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="game-menu-overlay"]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { w: Math.round(r.width), h: Math.round(r.height), win: { w: window.innerWidth, h: window.innerHeight } }
  })
  expect(sheet, 'the menu draws a sheet to catch the click outside').not.toBeNull()
  expect(sheet!.w, 'the sheet is as wide as the window').toBeGreaterThanOrEqual(sheet!.win.w - 1)
  expect(sheet!.h, 'the sheet is as tall as the window').toBeGreaterThanOrEqual(sheet!.win.h - 1)

  await page.mouse.click(300, 700)
  await expect(page.getByTestId('game-menu')).toHaveCount(0)
})

/**
 * DLG-15: the dock's own dropdown has the same shape of bug as the strip's: it lives inside a
 * layer ranked under the stack, so its `z-index` never reaches the cards.
 */
test('DLG-15: the priority menu opens over the stack', { tag: '@board' }, async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.evaluate((game) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    const st = store?.getState() as { settings: Record<string, unknown> }
    store?.setState({ phase: 'game', gameId: 'g1', settings: { ...st.settings, boardFill: true }, game })
  }, {
    players: [seat('p1', 'Alice', true), seat('p2', 'Bob', false)],
    myPlayerId: 'p1', myHand: {}, opponentHands: {}, watchedHands: {},
    turn: 5, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1',
    activePlayerName: 'Alice', priorityPlayerName: 'Alice',
    stack: { s1: onStack('s1', 'Counterspell'), s2: onStack('s2', 'Lightning Bolt'), s3: onStack('s3', 'Shock') },
    combat: [], canPlayObjects: {}, revealed: [], exiles: {},
  })
  await expect(page.getByTestId('stack-zone')).toBeVisible({ timeout: 10_000 })
  await page.getByTestId('pass-split-toggle').click()
  await expect(page.getByTestId('pass-menu')).toBeVisible()

  const hit = await page.evaluate(() => {
    const menu = document.querySelector('[data-testid="pass-menu"]')!.getBoundingClientRect()
    const stack = document.querySelector('[data-testid="stack-zone"]')!.getBoundingClientRect()
    const left = Math.max(menu.left, stack.left)
    const right = Math.min(menu.right, stack.right)
    const top = Math.max(menu.top, stack.top)
    const bottom = Math.min(menu.bottom, stack.bottom)
    if (left >= right || top >= bottom) return null
    const el = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
    return { inMenu: !!el?.closest('[data-testid="pass-menu"]'), tag: el ? `${el.tagName}.${el.className}`.slice(0, 80) : 'none' }
  })
  expect(hit, 'the menu must overlap the stack in this viewport').not.toBeNull()
  expect(hit!.inMenu, `the stack paints over the menu: ${hit!.tag}`).toBe(true)
})

const LANGUAGES = ['es', 'en', 'de', 'fr', 'it', 'pt', 'ja', 'ru', 'zhs']

/** A wide screen, two phones standing up and the same two lying down. */
const WINDOWS = [[1366, 768], [390, 844], [320, 568], [844, 390], [568, 320]] as const

for (const [width, height] of WINDOWS) {
  test(`DLG-16: the whole game menu fits at ${width}x${height}, in every language`, { tag: '@board' }, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await dismissSetupWizard(page)
    const game = {
      players: [seat('p1', 'Alice', true), seat('p2', 'Bob', false)], rollbackTurnsAllowed: true,
      myPlayerId: 'p1', myHand: {}, opponentHands: {}, watchedHands: {},
      turn: 5, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1',
      activePlayerName: 'Alice', priorityPlayerName: 'Alice',
      stack: {}, combat: [], canPlayObjects: {}, revealed: [], exiles: {},
    }
    await page.evaluate((view) => {
      (globalThis as unknown as { __mageStore: Store }).__mageStore.setState({ phase: 'game', gameId: 'g1', game: view })
    }, game)
    await page.getByTestId('game-menu-btn').click()
    const menu = page.getByTestId('game-menu')
    await expect(menu.getByRole('button')).toHaveCount(8)

    for (const lang of LANGUAGES) {
      await page.evaluate(async (code) => {
        const path = '/src/i18n/index.ts'
        const i18n = await import(/* @vite-ignore */ path) as { setLanguage: (l: string) => void; ensureLocaleLoaded: (l: string) => Promise<void> }
        await i18n.ensureLocaleLoaded(code)
        i18n.setLanguage(code)
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      }, lang)
      const box = await menu.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return { hidden: el.scrollHeight - el.clientHeight, aside: el.scrollWidth - el.clientWidth, left: r.left, right: r.right, bottom: r.bottom }
      })
      expect(box.hidden, `${lang}: nothing is left under a scroll`).toBeLessThanOrEqual(0)
      expect(box.aside, `${lang}: nor to the side`).toBeLessThanOrEqual(0)
      expect(box.left, lang).toBeGreaterThanOrEqual(0)
      expect(box.right, lang).toBeLessThanOrEqual(width)
      expect(box.bottom, lang).toBeLessThanOrEqual(height)
      expect(await deadItems(page), lang).toEqual([])
    }
  })
}

type Store = { getState: () => { phase: string; settings: Record<string, unknown> }; setState: (s: unknown) => void; handleMessage: (m: unknown) => void }

async function watchPod(page: Page, settings: Record<string, unknown> = {}) {
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.evaluate((extra) => {
    const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
    store.setState({ phase: 'game', gameId: 'g1', settings: { ...store.getState().settings, ...extra } })
  }, settings)
  for (const turn of [1, 2, 3]) {
    await page.evaluate((gameView) => {
      const store = (globalThis as unknown as { __mageStore: Store }).__mageStore
      store.handleMessage({ type: 'event', method: 'GAME_UPDATE', messageId: gameView.turn, objectId: 'g1', data: { gameView } })
    }, {
      players: ['Alice', 'Bob', 'Carol', 'Dave'].map((name, i) => seat(`p${i + 1}`, name, false)),
      myPlayerId: '', myHand: {}, opponentHands: {}, watchedHands: {},
      turn, phase: 'PRECOMBAT_MAIN', step: 'PRECOMBAT_MAIN', activePlayerId: 'p1',
      activePlayerName: 'Alice', priorityPlayerName: 'Alice',
      stack: {}, combat: [], canPlayObjects: {}, revealed: [], exiles: {},
    })
  }
  await expect(page.getByTestId('game-menu-btn')).toBeVisible({ timeout: 10_000 })
}

/** Every item of the open menu whose centre is not its own, with what takes the click instead. */
async function deadItems(page: Page): Promise<string[]> {
  await expect(page.getByTestId('game-menu')).toBeVisible()
  return page.evaluate(() => Array.from(document.querySelectorAll('[data-testid="game-menu"] button')).flatMap((item) => {
    const r = item.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return hit && item.contains(hit) ? [] : [`${item.textContent?.trim()} -> ${hit ? `${hit.tagName}.${hit.className}` : 'off the screen'}`]
  }))
}

/**
 * DLG-15: watching a game the menu opens in the same places as playing it, plus two of its own.
 * Each of these left it drawn and useless: over the top edge of the window, or under its own sheet.
 */
test('DLG-15: in the compact spectator view the menu opens inside the window and leaves the game', { tag: '@board' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await watchPod(page)
  await expect(page.getByTestId('mobile-spectator')).toBeVisible()
  await page.getByTestId('game-menu-btn').click()
  expect(await deadItems(page)).toEqual([])

  await page.locator('.leave-match-btn').click()
  await page.getByTestId('confirm-modal-ok').click()
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __mageStore: Store }).__mageStore.getState().phase)).toBe('lobby')
})

test('DLG-15: the menu takes its clicks while an earlier board is being looked at', { tag: '@board' }, async ({ page }) => {
  await watchPod(page, { boardRewind: true })
  await page.getByTestId('rewind-open').click()
  await page.getByTestId('rewind-prev').click()
  await expect(page.locator('.game--rewind')).toBeVisible()
  await page.getByTestId('game-menu-btn').click()
  expect(await deadItems(page)).toEqual([])

  await page.getByTestId('game-menu-settings').click()
  await expect(page.getByTestId('settings-modal')).toBeVisible()
})

test('DLG-15: the menu takes its clicks while a heavy spell shakes the board', { tag: '@board' }, async ({ page }) => {
  await watchPod(page)
  await page.getByTestId('game-menu-btn').click()
  // The shake lasts about half a second: held on its first frame, it is the same layer all along.
  await page.addStyleTag({ content: '.board-shell { animation-play-state: paused !important; }' })
  await page.evaluate(() => document.querySelector('.board-shell')!.classList.add('fx-quake-2'))
  expect(await deadItems(page)).toEqual([])
})

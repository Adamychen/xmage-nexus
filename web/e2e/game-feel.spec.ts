import { fakeOnly } from './support/fake-mode'
import { test, expect } from './fixtures'
import { quickStartGame } from './support/start-game'
import { withFakeServer } from './support/fake-backend'
import { parseSent, sentOf } from './support/frames'
import { makeBaseScenario } from '../fixtures/fake'
import { makeCard, makeGameView, makePlayer, makePermanent } from '../src/__fixtures__/gameViews'
import {
  GAME_ID, HUMAN_NAME, HUMAN_PLAYER_ID, SIM_NAME, SIM_PLAYER_ID, TABLE_ID,
} from '../fixtures/humanGameConstants'
import type { GameView } from '../src/net/types'
import type { Page } from '@playwright/test'

fakeOnly()

const FEEL_TABLE = 'game-feel-test'

function feelView(): GameView {
  return makeGameView({
    players: [
      makePlayer({
        playerId: HUMAN_PLAYER_ID,
        name: HUMAN_NAME,
        controlled: true,
        isHuman: true,
        isActive: true,
        hasPriority: true,
        life: 20,
        battlefield: {
          'feel-land': makePermanent({ name: 'Mountain', parentId: 'feel-land', controlled: true, cardTypes: ['Land'] }),
        },
      }),
      makePlayer({ playerId: SIM_PLAYER_ID, name: SIM_NAME, isActive: false, hasPriority: false }),
    ],
    myPlayerId: HUMAN_PLAYER_ID,
    myHand: {
      'feel-mountain': makeCard({ name: 'Mountain', parentId: 'feel-mountain', cardTypes: ['Land'] }),
      'feel-bolt': makeCard({ name: 'Lightning Bolt', parentId: 'feel-bolt', cardTypes: ['Instant'], manaValue: 1 }),
    },
    activePlayerId: HUMAN_PLAYER_ID,
    activePlayerName: HUMAN_NAME,
    priorityPlayerName: HUMAN_NAME,
    phase: 'PRECOMBAT_MAIN',
    step: 'PRECOMBAT_MAIN',
    turn: 1,
  })
}

/** Partida humana vs Sim estática (la prioridad siempre es del humano) con
 *  reanudación: `joinGame` reemite el GAME_INIT, como hace el proxy al re-attach. */
function gameFeelScenario() {
  const view = feelView()
  return makeBaseScenario({
    tableId: TABLE_ID,
    tableName: FEEL_TABLE,
    gameId: GAME_ID,
    gameView: view,
    onJoinGame: (conn, gameId) => {
      conn.broadcast('GAME_INIT', { gameView: view }, gameId)
    },
  })
}

async function startFeelGame(page: Page) {
  const session = await quickStartGame(page, {
    prefix: 'feel',
    skipAsks: true,
  })
  await expect(page.locator('.arena-board').first()).toBeVisible({ timeout: 20_000 })
  return session
}

/** Añade una carta a la mano por el store (mismo truco que flights.spec.ts):
 *  dispara un vuelo biblioteca→mano del game transition engine. */
async function launchDrawFlight(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as {
      __mageStore?: { getState: () => { game: { myHand: Record<string, unknown> } | null; gameId: string | null }; handleMessage: (m: unknown) => void }
    }
    const st = w.__mageStore
    if (!st) throw new Error('sin __mageStore')
    const state = st.getState()
    if (!state.game) throw new Error('sin partida')
    const next = structuredClone(state.game)
    const src = Object.values(next.myHand)[0] ?? {}
    next.myHand['feel-draw'] = { ...(src as Record<string, unknown>), id: 'feel-draw', name: 'Probe Draw' }
    st.handleMessage({
      type: 'event',
      method: 'GAME_UPDATE',
      messageId: Date.now(),
      objectId: state.gameId,
      data: { gameView: next },
    })
  })
  // Polled from Node: page.waitForFunction polls with the page's own requestAnimationFrame, which
  // installFlightHold stops as soon as the flight starts.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const w = window as unknown as { __mageFlights?: { log: () => Array<{ kind: string; cardId: string }> } }
          return (w.__mageFlights?.log() ?? []).some((e) => e.kind === 'start' && e.cardId === 'feel-draw')
        }),
      { intervals: [50], timeout: 5_000 },
    )
    .toBe(true)
}

/** While held, no timer or animation frame of the page runs with a card in the air, so the flight
 *  cannot land before the click, however slow the machine is. Call it before the page loads: GSAP
 *  keeps the requestAnimationFrame it finds. */
async function installFlightHold(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as {
      __holdFlights?: boolean
      __releaseFlights?: () => void
      __mageFlights?: { active: () => unknown[] }
    }
    const waiting: Array<() => void> = []
    const held = () => w.__holdFlights === true && (w.__mageFlights?.active() ?? []).length > 0
    const frame = window.requestAnimationFrame.bind(window)
    const timeout = window.setTimeout.bind(window)
    window.requestAnimationFrame = (cb) =>
      frame((now) => (held() ? waiting.push(() => cb(now)) : cb(now)))
    window.setTimeout = ((cb: TimerHandler, ms?: number, ...args: unknown[]) =>
      timeout(
        typeof cb === 'function' ? () => (held() ? waiting.push(() => cb(...args)) : cb(...args)) : cb,
        ms,
      )) as typeof window.setTimeout
    w.__releaseFlights = () => {
      w.__holdFlights = false
      waiting.splice(0).forEach((run) => run())
    }
  })
}

async function passButton(page: Page) {
  const btn = page.locator('.big-action-btn')
  await expect(btn).toBeEnabled({ timeout: 20_000 })
  return btn
}

test('FX-2: game-feel: reduced motion turns movement off and input stays live @gamefeel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await withFakeServer(gameFeelScenario, async () => {
    const { pageErrors } = await startFeelGame(page)

    await expect
      .poll(
        () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length),
        { timeout: 10_000 },
      )
      .toBe(0)

    await (await passButton(page)).click()
    await expect
      .poll(() => parseSent(sentOf(page)).some((f) => f.action === 'sendPlayerBoolean' && f.args?.value === false))
      .toBe(true)

    expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
  })
})

test('FX-4: game-feel: a running flight does not block passing priority @gamefeel', async ({ page }) => {
  await installFlightHold(page)
  await withFakeServer(gameFeelScenario, async () => {
    const { pageErrors } = await startFeelGame(page)

    await page.evaluate(() => {
      const w = window as unknown as { __flightAtPassClick?: boolean | null; __holdFlights?: boolean }
      w.__flightAtPassClick = null
      w.__holdFlights = true
      window.addEventListener(
        'pointerdown',
        (e) => {
          if ((e.target as Element | null)?.closest?.('.big-action-btn')) {
            w.__flightAtPassClick = document.querySelectorAll('.flying-card-item').length > 0
          }
        },
        true,
      )
    })

    await launchDrawFlight(page)
    await (await passButton(page)).click()

    await expect
      .poll(() => parseSent(sentOf(page)).some((f) => f.action === 'sendPlayerBoolean' && f.args?.value === false))
      .toBe(true)
    expect(
      await page.evaluate(() => (window as unknown as { __flightAtPassClick?: boolean | null }).__flightAtPassClick),
      'el clic debe haber caído con el vuelo en pantalla',
    ).toBe(true)

    await page.evaluate(() => (window as unknown as { __releaseFlights: () => void }).__releaseFlights())
    await expect(page.locator('.flying-card-item')).toHaveCount(0)
    expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
  })
})

test('FX-4: game-feel: after a reload no animation is left hanging and the board paints @gamefeel', async ({ page }) => {
  await withFakeServer(gameFeelScenario, async () => {
    const { pageErrors } = await startFeelGame(page)

    await launchDrawFlight(page)
    await page.reload()

    await expect(page.locator('.arena-board').first()).toBeVisible({ timeout: 30_000 })
    await expect
      .poll(() => page.locator('.flight-hidden, .entering, .flying-card-item').count(), { timeout: 10_000 })
      .toBe(0)
    await expect(page.locator('[data-testid="hand-bar"] .hand-card').first()).toBeVisible()

    expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
  })
})

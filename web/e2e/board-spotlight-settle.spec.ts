import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { CALM_MS, DENSE, LAYOUT_SETTINGS, SETTLE_CAP_MS, boardGame, diffRecords, drawBoard, flattenBoard, inspectBoard, type BoardSpec, type CardStyle } from './support/board-geometry'
import { keepCardsAnimating, recordRow, rowFrames, seatsGame, showSeats, switchSeat, type RowFrame } from './support/seat-switch'

fakeOnly()

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

const WINDOW_MS = 1000
const RESIZE_PATH = [1600, 1000, 1600]

async function installCounter(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(() => {
    const SIZING = ['--card-w', '--zone-card-w', 'flex', '--pile-corner-w'] as const
    const parse = (style: string) => {
      const probe = document.createElement('div')
      probe.setAttribute('style', style)
      return SIZING.map((prop) => probe.style.getPropertyValue(prop)).join('|')
    }
    const state = { writes: 0, total: 0 }
    ;(window as unknown as { __sizing: typeof state }).__sizing = state
    const board = document.querySelector<HTMLElement>('[data-testid$="-board"]')!
    const mo = new MutationObserver((records) => {
      for (const rec of records) {
        const el = rec.target as HTMLElement
        if (el.closest('.flying-cards-overlay')) continue
        if (rec.type !== 'attributes') continue
        if (rec.attributeName === 'style') {
          if (parse(rec.oldValue ?? '') !== parse(el.getAttribute('style') ?? '')) state.writes++
        } else if (rec.attributeName?.startsWith('data-band-') && (rec.oldValue ?? null) !== el.getAttribute(rec.attributeName)) {
          state.writes++
        }
      }
    })
    mo.observe(board, { attributes: true, subtree: true, attributeOldValue: true, attributeFilter: ['style', 'data-band-lines', 'data-band-overflow'] })
    const last = new Map<HTMLElement, string>()
    const poll = () => {
      document.querySelectorAll<HTMLElement>('.board-zone.has-pile-corner').forEach((zone) => {
        const value = getComputedStyle(zone).getPropertyValue('--pile-corner-w')
        if (last.has(zone) && last.get(zone) !== value) state.writes++
        last.set(zone, value)
      })
      requestAnimationFrame(poll)
    }
    requestAnimationFrame(poll)
  })
}

async function waitSettled(page: import('@playwright/test').Page): Promise<number> {
  return page.evaluate(
    ({ calm, cap }: { calm: number; cap: number }) =>
      new Promise<number>((resolve) => {
        const state = (window as unknown as { __sizing: { writes: number } }).__sizing
        const started = performance.now()
        let lastChange = started
        let last = state.writes
        const frame = () => {
          const now = performance.now()
          if (state.writes !== last) {
            last = state.writes
            lastChange = now
          }
          const quiet = now - lastChange >= calm
          if (quiet || now - started > cap) resolve(quiet ? 0 : 1)
          else requestAnimationFrame(frame)
        }
        requestAnimationFrame(frame)
      }),
    { calm: CALM_MS, cap: SETTLE_CAP_MS },
  )
}

async function writesInWindow(page: import('@playwright/test').Page): Promise<number> {
  await page.evaluate(() => {
    ;(window as unknown as { __sizing: { writes: number } }).__sizing.writes = 0
  })
  await page.waitForTimeout(WINDOW_MS)
  return page.evaluate(() => (window as unknown as { __sizing: { writes: number } }).__sizing.writes)
}

for (const style of ['classic', 'compact'] as CardStyle[]) {
  test(`BRD-21: the spotlight board with pile cards and ${style} cards keeps every size once drawn and after resizing 1600 -> 1000 -> 1600 px`, async ({ page }) => {
    test.setTimeout(180_000)
    const settings = { ...LAYOUT_SETTINGS.panel, boardFill: true, boardSpotlight: true, cardStyle: style }
    await page.setViewportSize({ width: RESIZE_PATH[0], height: 900 })
    await page.goto('/')
    await dismissSetupWizard(page)
    await drawBoard(page, boardGame(4, DENSE), settings)
    await expect(page.getByTestId('arena-own-piles').first()).toBeVisible({ timeout: 10_000 })
    await page.mouse.move(1, 1)
    await installCounter(page)
    const notes: string[] = []
    const drawnCalm = await waitSettled(page)
    if (drawnCalm) notes.push('drawn board never calmed')
    const drawn = await writesInWindow(page)
    if (drawn) notes.push(`drawn board: ${drawn} sizing writes after settle`)
    const fresh = flattenBoard(await inspectBoard(page))
    for (const width of RESIZE_PATH.slice(1)) {
      await page.setViewportSize({ width, height: 900 })
      if (await waitSettled(page)) notes.push(`resized to ${width}: never calmed`)
      const after = await writesInWindow(page)
      if (after) notes.push(`resized to ${width}: ${after} sizing writes after settle`)
    }
    const back = flattenBoard(await inspectBoard(page))
    expect({ notes, 'fresh 1600 px vs resized back to 1600 px': diffRecords(fresh, back) }).toEqual({ notes: [], 'fresh 1600 px vs resized back to 1600 px': [] })
  })
}

const creaturesOnly = (creatures: number): BoardSpec => ({ walkers: 0, creatures, lands: 5, landNames: ['Forest', 'Plains'], treasures: 0, saga: false, rock: false, aura: false })
/**
 * Boards whose cards reach far into the chip when no room is made: 41 px with eight creatures and 28
 * with nine when watching, against the 8 that make the room. A fuller row draws smaller cards that reach less (9 px
 * with eleven, 2 with twelve), so there the fonts of the machine would decide.
 */
const HELD = 8
const FEWER = HELD - 1
const ONE_MORE = HELD + 1
/** Longer than each look at a seat, so nothing in this test ever sees the cards at rest. */
const BUSY_MS = 2500
const LOOK_MS = 900

function rowProblems(label: string, frames: RowFrame[], cards: number): string[] {
  const drawn = frames.filter((frame) => frame.cards === cards)
  const told = drawn.map((frame) => `${frame.t} ms: left ${frame.left}, card ${frame.width}, chip covered ${frame.covered}`).join('; ')
  if (drawn.length === 0) return [`${label}: never drawn`]
  const out: string[] = []
  if (drawn.length > 1) out.push(`${label}: the row moved after its first frame (${told})`)
  if (drawn.some((frame) => frame.covered > 8)) out.push(`${label}: the cards cover the player's chip (${told})`)
  if (!drawn.every((frame) => frame.reserve)) out.push(`${label}: drawn without the room these boards need (${told})`)
  return out
}

for (const watched of [true, false]) {
  test(`BRD-21: ${watched ? 'watching' : 'playing'}, a seat picked for the main area is drawn once and clear of its chip while its cards are animating`, async ({ page }) => {
    const seats = (mira: number) => seatsGame({ 0: creaturesOnly(3), 1: creaturesOnly(mira), 2: creaturesOnly(FEWER), 3: creaturesOnly(HELD) }, watched)
    await page.setViewportSize({ width: 1917, height: 910 })
    await page.goto('/')
    await dismissSetupWizard(page)
    await showSeats(page, seats(HELD), LAYOUT_SETTINGS.panel)
    await expect(page.getByTestId('spotlight-main')).toBeVisible({ timeout: 10_000 })
    await keepCardsAnimating(page, BUSY_MS)
    await recordRow(page)
    const problems: string[] = []
    // Mira and Ilse hold the same number of cards, in a zone that is reused from one to the other.
    for (const [seat, cards] of [['p-mira', HELD], ['p-tobias', FEWER], ['p-ilse', HELD], ['p-mira', HELD]] as const) {
      await switchSeat(page, seat)
      await page.waitForTimeout(LOOK_MS)
      problems.push(...rowProblems(seat, await rowFrames(page, seat), cards))
    }
    // The same board with one card more: the room is decided again and never let go in between.
    await showSeats(page, seats(ONE_MORE), LAYOUT_SETTINGS.panel)
    await page.waitForTimeout(LOOK_MS)
    problems.push(...rowProblems('p-mira with one creature more', await rowFrames(page, 'p-mira'), ONE_MORE))
    expect(problems).toEqual([])
  })
}

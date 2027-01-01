import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { manaPools } from './support/mana-overlap'
import { commanderShowcaseGameView } from '../src/__fixtures__/commanderShowcase'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

fakeOnly()

const SHOTS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots')

type Rect = { x: number; y: number; width: number; height: number }

const RECT_OF =
  'const rectOf = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } };'

function commanderGame() {
  const mkPlayer = (id: string, name: string, controlled: boolean) => ({
    playerId: id,
    name,
    life: 40,
    controlled,
    isActive: controlled,
    hasPriority: controlled,
    isHuman: controlled,
    defeated: false,
    left: false,
    battlefield: {},
    handCount: controlled ? 3 : 0,
    libraryCount: 40,
    counters: [],
    commandList: [
      { id: `cmd-${id}`, name: controlled ? 'Atraxa, Praetors Voice' : `Commander ${name}`, mageObjectType: 'COMMANDER' },
    ],
    designationNames: [],
    manaPool: { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 },
    timers: {},
  })
  return {
    players: [mkPlayer('p1', 'Alice', true), mkPlayer('p2', 'Bob', false), mkPlayer('p3', 'Carol', false)],
    myPlayerId: 'p1',
    myHand: {
      'h-1': { id: 'h-1', name: 'Island', parentId: 'h-1', manaValue: 0, expansionSetCode: '', cardNumber: '0' },
      'h-2': { id: 'h-2', name: 'Island', parentId: 'h-2', manaValue: 0, expansionSetCode: '', cardNumber: '0' },
      'h-3': { id: 'h-3', name: 'Counterspell', parentId: 'h-3', manaValue: 2, expansionSetCode: '', cardNumber: '0' },
    },
    turn: 2,
    phase: 'PRECOMBAT_MAIN',
    step: 'PRECOMBAT_MAIN',
    activePlayerId: 'p1',
    activePlayerName: 'Alice',
    priorityPlayerName: 'Alice',
    stack: {},
    combat: [],
    canPlayObjects: {},
    opponentHands: {},
    watchedHands: {},
    revealed: [],
    exiles: {},
  }
}

/** Four seats with a commander each, a poison counter and a running clock: everything that competes
 *  for the width of a rival's status row at once. */
function podGame() {
  const base = commanderGame()
  const mkRival = (id: string, name: string) => ({
    ...base.players[1],
    playerId: id,
    name,
    counters: [{ name: 'poison', count: 5 }],
    priorityTimeLeftSecs: 1800,
    bufferTimeLeft: 15,
    commandList: [{ id: `cmd-${id}`, name: `Commander ${name}`, mageObjectType: 'COMMANDER' }],
  })
  return {
    ...base,
    players: [
      base.players[0],
      mkRival('p2', 'Bartolomeo'),
      mkRival('p3', 'Jemoer'),
      mkRival('p4', 'Luxor'),
    ],
  }
}

test('arena layout: mi campo a ancho completo, rivales en columnas, mano overlay @arena', async ({ page }) => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true })
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(400)
  // Inyectar GameView de 3 jugadores + modo arena
  await page.evaluate((gameView) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    const st = store?.getState() as { settings: Record<string, unknown> }
    store?.setState({ phase: 'game', settings: { ...st.settings, boardLayout: 'arena' }, game: gameView })
  }, commanderGame())

  const board = page.locator('[data-testid="arena-board"]')
  await expect(board).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.arena-opp-cell')).toHaveCount(2)
  await expect(page.locator('.arena-board > .player-zone')).toBeVisible()
  await expect(page.locator('.arena-board > .player-zone.compact-pod')).toHaveCount(0)

  // mano overlay presente y anclada al fondo del tablero
  const bar = page.locator('[data-testid="hand-bar"]')
  await expect(bar).toBeVisible()
  const boxes = await page.evaluate<{ bar: Rect; board: Rect; zone: Rect }>(`${RECT_OF}
    (() => {
      const bar = document.querySelector('[data-testid="hand-bar"]')
      const board = document.querySelector('[data-testid="arena-board"]')
      const zone = document.querySelector('.arena-board > .player-zone')
      if (!bar || !board || !zone) throw new Error('arena-board, hand-bar o player-zone no encontrado')
      return { bar: rectOf(bar), board: rectOf(board), zone: rectOf(zone) }
    })()`)
  expect(
    boxes.zone.y + boxes.zone.height,
    'player-zone llega al fondo del arena-board (la mano no consume layout)',
  ).toBeGreaterThanOrEqual(boxes.board.y + boxes.board.height - 2)
  expect(boxes.bar.y + boxes.bar.height, 'mano anclada al fondo').toBeGreaterThanOrEqual(
    boxes.board.y + boxes.board.height - 2,
  )

  await page.waitForTimeout(400)
  fs.writeFileSync(path.join(SHOTS_DIR, 'arena-layout-commander.png'), await page.screenshot({ fullPage: true }))
})

for (const [width, height] of [[1280, 800], [1366, 768], [1920, 1080]] as const) {
  test(`MNA-12: an opponent's floating mana takes no room from its piles at ${width}x${height} @arena`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await dismissSetupWizard(page)
    await page.waitForTimeout(400)
    const show = (mana: number) => page.evaluate(({ gameView, mana }) => {
      const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
      const manaPool = { white: mana, blue: mana, black: mana, red: mana, green: mana, colorless: mana }
      store?.setState({ phase: 'game', game: { ...gameView, players: gameView.players.map((p) => (p.controlled ? p : { ...p, manaPool })) } })
    }, { gameView: podGame(), mana })
    const read = () => page.evaluate(() => Array.from(document.querySelectorAll('.arena-opp-cell')).map((cell) => {
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round) }
      const [, , right] = box(cell)
      const piles = Array.from(cell.querySelectorAll('.arena-opp-piles .pile-slot')).map(box)
      const symbols = Array.from(cell.querySelectorAll('.mana-inline-pip')).map(box)
      return {
        piles,
        symbols: symbols.length,
        clear: symbols.every((s) => s[2] <= right && piles.every((p) => s[1] >= p[3] || s[2] <= p[0] || s[0] >= p[2])),
      }
    }))

    await show(0)
    await expect(page.locator('.arena-opp-piles .pile-slot')).toHaveCount(9)
    await page.waitForTimeout(400)
    const empty = await read()
    await show(2)
    await expect(page.locator('.arena-opp-cell .mana-inline-pip')).toHaveCount(18)
    await page.waitForTimeout(400)
    expect(await read()).toEqual(empty.map(({ piles }) => ({ piles, symbols: 6, clear: true })))
  })
}

for (const [width, height] of [[1280, 800], [1366, 768], [1024, 768], [390, 844]] as const) {
  test(`MNA-12: floating mana covers nothing and nothing covers it at ${width}x${height} @arena`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await dismissSetupWizard(page)
    await page.waitForTimeout(400)
    // Off the board, so no card under the pointer opens its preview over everything.
    await page.mouse.move(1, 1)
    const game = commanderShowcaseGameView('You')
    const manaPool = { white: 1, blue: 2, black: 1, red: 3, green: 1, colorless: 12 }
    const show = (scene: { panel?: boolean; watched?: boolean; emptyHand?: boolean }) => page.evaluate(({ game, manaPool, scene }) => {
      const store = (globalThis as unknown as { __mageStore?: { getState: () => { settings: object }; setState: (s: unknown) => void } }).__mageStore
      const players = (game.players ?? []).map((p) => ({ ...p, manaPool, controlled: !!p.controlled && !scene.watched }))
      store?.setState({
        phase: 'game',
        // A seat is only brought to the main area of a game with an id.
        gameId: 'game-commander-showcase',
        settings: { ...store.getState().settings, boardSpotlight: !!scene.panel },
        game: { ...game, players, ...(scene.watched || scene.emptyHand ? { myHand: {} } : null), ...(scene.watched ? { myPlayerId: undefined } : null) },
      })
    }, { game, manaPool, scene })
    const expectClear = async (scene: string, atLeast: number) => {
      // Drawing the table is not part of the contract: the first paint and the side panel can outlast
      // the default 5 s on a busy runner.
      await expect.poll(async () => (await manaPools(page)).length, { message: scene, timeout: 30_000 }).toBeGreaterThanOrEqual(atLeast)
      await expect.poll(async () => (await manaPools(page)).filter((p) => p.symbols !== 6 || p.shared.length > 0), { message: scene }).toEqual([])
    }

    await show({})
    await expectClear('the own board and three opponents', 4)
    await show({ emptyHand: true })
    await expectClear('an empty hand, which leaves the cards lower', 4)
    if (width > 600) {
      await show({ watched: true })
      await expectClear('a watched table', 4)
      await show({ panel: true })
      await expectClear('the side panel', 3)
      await page.locator('.spotlight-copy-head').first().click()
      await expect(page.locator('.spotlight-main [data-testid="arena-own-chip"] [data-testid="arena-own-pool"]')).toBeVisible()
      await page.mouse.move(1, 1)
      await expectClear('an opponent in the main area', 3)
    }
  })
}

for (const [width, height, panel] of [[1920, 1080, 22], [1366, 768, 22], [1366, 768, 15], [390, 844, 22]] as const) {
  test(`MNA-12: floating mana leaves a copy its width and its scale at ${width}x${height} with the panel at ${panel}% @arena`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await dismissSetupWizard(page)
    await page.waitForTimeout(400)
    await page.mouse.move(1, 1)
    const game = commanderShowcaseGameView('You')
    const seat = (game.players ?? []).find((p) => !p.controlled)!.playerId
    const show = (colours: number) => page.evaluate(({ game, seat, colours, panel }) => {
      const store = (globalThis as unknown as { __mageStore?: { getState: () => { settings: object }; setState: (s: unknown) => void } }).__mageStore
      const names = ['white', 'blue', 'black', 'red', 'green', 'colorless']
      const pool = (n: number) => Object.fromEntries(names.map((name, i) => [name, i < n ? 2 : 0]))
      store?.setState({
        phase: 'game',
        gameId: 'game-commander-showcase',
        settings: { ...store.getState().settings, boardSpotlight: true, boardSpotlightPanel: panel },
        game: { ...game, players: (game.players ?? []).map((p) => ({ ...p, manaPool: pool(p.playerId === seat ? colours : 0) })) },
      })
    }, { game, seat, colours, panel })
    const read = () => page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.spotlight-copy-slot[data-copy-player]')).map((slot) => {
      const cell = slot.getBoundingClientRect()
      const board = slot.querySelector('.board-zone')!.getBoundingClientRect()
      const strip = slot.querySelector('.spotlight-copy-pool')?.getBoundingClientRect()
      return {
        id: slot.dataset.copyPlayer,
        scale: slot.dataset.scale,
        cell: [cell.left, cell.top, cell.right, cell.bottom].map(Math.round),
        // The border of the cell and nothing else at either side of the board.
        spans: board.left - cell.left <= 2 && cell.right - board.right <= 2,
        clear: !strip || board.bottom <= strip.top + 1,
        cards: Array.from(slot.querySelectorAll('.bz-band .card-slot')).map((card) => {
          const r = card.getBoundingClientRect()
          return { left: r.left, top: r.top, width: r.width }
        }),
      }
    }))
    type Copies = Awaited<ReturnType<typeof read>>
    const boxes = (copies: Copies) => copies.map(({ id, scale, cell, spans, clear }) => ({ id, scale, cell, spans, clear }))
    const others = (copies: Copies) => copies.filter((copy) => copy.id !== seat)
    const cardsOf = (copies: Copies) => copies.find((copy) => copy.id === seat)!.cards
    const symbols = page.locator('.spotlight-copy-pool .mana-inline-pip')

    await show(0)
    await expect(page.locator('.spotlight-copy-slot[data-scale]')).toHaveCount(3, { timeout: 30_000 })
    await expect(symbols).toHaveCount(0)
    await page.waitForTimeout(800)
    const empty = await read()
    expect(empty.every((copy) => copy.spans)).toBe(true)

    await show(1)
    await expect(symbols).toHaveCount(1)
    await page.waitForTimeout(800)
    const one = await read()
    expect(boxes(one)).toEqual(boxes(empty))
    expect(others(one)).toEqual(others(empty))
    // One line of mana fits in the air of the board: no card changes size or line, and none moves
    // more than the few pixels a narrow panel is short of.
    const moved = cardsOf(one).map((card, i) => {
      const was = cardsOf(empty)[i]
      return Math.max(Math.abs(card.width - was.width) * 8, Math.abs(card.left - was.left) * 8, Math.abs(card.top - was.top))
    })
    expect(Math.max(...moved)).toBeLessThanOrEqual(4)

    await show(6)
    await expect(symbols).toHaveCount(6)
    await page.waitForTimeout(800)
    const six = await read()
    expect(boxes(six)).toEqual(boxes(empty))
    expect(others(six)).toEqual(others(empty))
  })
}

/**
 * BRD-32: the piles are part of the floor of the board, not a box floating above it. Their row and
 * the hand bar share one bottom inset, so an empty graveyard and an empty exile leave no band of
 * nothing between them and the edge of the window. Measured against the hand's own padding, never
 * against a number: a different safe-area inset moves both together.
 */
test('BRD-32: the empty piles stand on the same floor as the hand @arena', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.evaluate((gameView) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    const st = store?.getState() as { settings: Record<string, unknown> }
    store?.setState({ phase: 'game', settings: { ...st.settings, boardLayout: 'arena' }, game: gameView })
  }, commanderGame())
  await expect(page.locator('[data-testid="arena-board"]')).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('arena-own-piles')).toBeVisible()

  const floors = await page.evaluate(() => {
    const piles = document.querySelector('[data-testid="arena-own-piles"]') as HTMLElement | null
    const hand = document.querySelector('[data-testid="hand-bar"]') as HTMLElement | null
    if (!piles || !hand) throw new Error('arena-own-piles or hand-bar not found')
    const handFloor = window.innerHeight - hand.getBoundingClientRect().bottom + (parseFloat(getComputedStyle(hand).paddingBottom) || 0)
    return { piles: Math.round(window.innerHeight - piles.getBoundingClientRect().bottom), hand: Math.round(handFloor) }
  })
  expect(
    Math.abs(floors.piles - floors.hand),
    `piles sit ${floors.piles}px above the edge, the hand's floor is ${floors.hand}px`,
  ).toBeLessThanOrEqual(2)
})

/**
 * BRD-36 + BRD-54: a rival's status row holds the chip, the hand, the commander and the piles, and
 * it may not break. What gives way inside it is the chip, which hangs its clock and its counters
 * under the photo; what may never happen is the piles dropping onto the battlefield or the name
 * being trimmed to a letter. Measured, not budgeted: the assertions are "inside the row" and "not
 * clipped", so a different font or a wider column cannot make this test lie.
 */
test('BRD-36: la fila de estado de un rival no se parte ni recorta su nombre @arena', async ({ page }) => {
  await page.setViewportSize({ width: 1180, height: 820 })
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(400)
  await page.evaluate((gameView) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    const st = store?.getState() as { settings: Record<string, unknown> }
    store?.setState({ phase: 'game', settings: { ...st.settings, boardLayout: 'arena', boardLayoutManual: true, boardSpotlight: false }, game: gameView })
  }, podGame())

  await expect(page.locator('[data-testid="arena-board"]')).toBeVisible({ timeout: 10_000 })
  await expect(page.locator('.arena-opp-cell')).toHaveCount(3)
  await expect(page.locator('[data-testid="arena-opp-piles"]')).toHaveCount(3)
  await page.waitForTimeout(400)

  const cells = await page.evaluate<Array<{ name: string; clipped: boolean; pilesOutsideRow: number; countersUnderName: boolean }>>(`${RECT_OF}
    (() => Array.from(document.querySelectorAll('.arena-opp-cell')).map((cell) => {
      const row = cell.querySelector('.bz-status-row')
      const piles = cell.querySelector('[data-testid="arena-opp-piles"]')
      const name = cell.querySelector('.player-name')
      const counters = cell.querySelector('.bare-counters')
      if (!row || !piles || !name || !counters) throw new Error('fila, pilas, nombre o contadores no encontrados')
      const r = rectOf(row), p = rectOf(piles), n = rectOf(name), c = rectOf(counters)
      return {
        name: name.textContent ?? '',
        clipped: name.scrollWidth > name.clientWidth + 1,
        pilesOutsideRow: Math.round(p.y + p.height - (r.y + r.height)),
        countersUnderName: c.y >= n.y + n.height,
      }
    }))()`)

  for (const cell of cells) {
    expect(cell.pilesOutsideRow, `las pilas de ${cell.name} se quedan dentro de su fila de estado`).toBeLessThanOrEqual(0)
    expect(cell.clipped, `el nombre de ${cell.name} no se recorta`).toBe(false)
    expect(cell.countersUnderName, `los contadores de ${cell.name} cuelgan bajo el nombre`).toBe(true)
  }
})

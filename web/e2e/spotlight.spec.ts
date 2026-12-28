import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { dismissInfoWindows } from './support/info-windows'
import type { Page } from '@playwright/test'

fakeOnly()

const HIDDEN_NAME = 'Hidden Gem'
const VIEWPORTS = [
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
] as const

function land(id: string, name: string) {
  return { id, name, parentId: id, cardTypes: ['Land'], tapped: false, manaValue: 0, expansionSetCode: '', cardNumber: '0' }
}

function creature(id: string, name: string) {
  return { id, name, parentId: id, cardTypes: ['Creature'], power: '2', toughness: '2', tapped: false, manaValue: 2, expansionSetCode: '', cardNumber: '0' }
}

function faceDownPermanent(id: string) {
  return { id, name: HIDDEN_NAME, parentId: id, cardTypes: ['Creature'], power: '2', toughness: '2', tapped: false, faceDown: true, manaValue: 0, expansionSetCode: '', cardNumber: '0' }
}

function fourPlayerGame() {
  const mkPlayer = (id: string, name: string, controlled: boolean, battlefield: Record<string, unknown>, handCount = 0) => ({
    playerId: id,
    name,
    life: 40,
    controlled,
    isActive: controlled,
    hasPriority: controlled,
    isHuman: controlled,
    defeated: false,
    left: false,
    battlefield,
    handCount,
    libraryCount: 40,
    counters: [],
    commandList: [{ id: `cmd-${id}`, name: `Commander ${name}`, mageObjectType: 'COMMANDER' }],
    designationNames: [],
    manaPool: { white: 0, blue: 0, black: 0, red: 0, green: 0, colorless: 0 },
    timers: {},
  })
  return {
    players: [
      mkPlayer('p1', 'Alice', true, {
        'me-land-1': land('me-land-1', 'Forest'),
        'me-land-2': land('me-land-2', 'Island'),
        'me-c-1': creature('me-c-1', 'Grizzly Bears'),
      }, 2),
      mkPlayer('p2', 'Bob', false, {
        'bob-land-1': land('bob-land-1', 'Swamp'),
        'bob-c-1': creature('bob-c-1', 'Llanowar Elves'),
      }, 3),
      mkPlayer('p3', 'Carol', false, {
        'carol-land-1': land('carol-land-1', 'Plains'),
        'carol-c-1': creature('carol-c-1', 'Serra Angel'),
        'carol-hidden-1': faceDownPermanent('carol-hidden-1'),
      }, 3),
      mkPlayer('p4', 'Dave', false, { 'dave-land-1': land('dave-land-1', 'Mountain') }, 0),
    ],
    myPlayerId: 'p1',
    myHand: {
      'h-1': { id: 'h-1', name: 'Island', parentId: 'h-1', manaValue: 0, expansionSetCode: '', cardNumber: '0' },
      'h-2': { id: 'h-2', name: 'Counterspell', parentId: 'h-2', manaValue: 2, expansionSetCode: '', cardNumber: '0' },
    },
    opponentHands: {
      Carol: { 'oh-1': { id: 'oh-1', name: 'Island', parentId: 'oh-1', manaValue: 0, expansionSetCode: '', cardNumber: '0' } },
    },
    watchedHands: {},
    turn: 4,
    phase: 'PRECOMBAT_MAIN',
    step: 'PRECOMBAT_MAIN',
    activePlayerId: 'p1',
    activePlayerName: 'Alice',
    priorityPlayerName: 'Alice',
    stack: {},
    combat: [],
    canPlayObjects: {},
    revealed: [],
    exiles: {},
  }
}

function asSpectator(game: ReturnType<typeof fourPlayerGame>) {
  return {
    ...game,
    myPlayerId: null,
    myHand: {},
    players: game.players.map((p) => ({ ...p, controlled: false, isActive: false, hasPriority: false, isHuman: false })),
  }
}

async function loadSpotlight(page: Page, options: { spotlight?: boolean; spectator?: boolean } = {}) {
  const { spotlight = true, spectator = false } = options
  await page.goto('/')
  await dismissSetupWizard(page)
  await expect(page.locator('body')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(400)
  await page.evaluate(({ gameView, spotlight }: { gameView: object; spotlight: boolean }) => {
    const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
    const st = store?.getState() as { settings: Record<string, unknown> }
    store?.setState({
      phase: 'game',
      gameId: 'g1',
      settings: { ...st.settings, boardFill: true, boardSpotlight: spotlight },
      game: gameView,
    })
  }, { gameView: spectator ? asSpectator(fourPlayerGame()) : fourPlayerGame(), spotlight })
  if (spotlight) {
    await expect(page.getByTestId('spotlight-board')).toBeVisible({ timeout: 10_000 })
  } else {
    await expect(page.getByTestId('arena-board')).toBeVisible({ timeout: 10_000 })
  }
}

async function mainSeat(page: Page): Promise<string | null> {
  return page.getByTestId('spotlight-main').getAttribute('data-main-seat')
}

async function ringOrder(page: Page): Promise<string[]> {
  return page.locator('[data-testid^="tor-seat-"]').evaluateAll((els: Element[]) =>
    els.map((el: Element) => (el.getAttribute('data-testid') ?? '').replace('tor-seat-', '')),
  )
}

async function rect(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el: Element) => {
    const r = el.getBoundingClientRect()
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
  })
}

async function panelWidth(page: Page): Promise<number> {
  return (await rect(page, '[data-testid="spotlight-panel"]')).width
}

async function copyScale(page: Page, id: string): Promise<number> {
  return Number(await page.getByTestId(`spotlight-copy-${id}`).getAttribute('data-scale'))
}

async function clickCopy(page: Page, id: string) {
  const box = await page.getByTestId(`spotlight-copy-${id}`).boundingBox()
  if (!box) throw new Error(`copy ${id} not visible`)
  await page.getByTestId(`spotlight-copy-${id}`).click({ position: { x: box.width / 2, y: 8 } })
}

function intersects(a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }): boolean {
  return a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5
}




for (const vp of VIEWPORTS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    test('BRD-6: the main board fills the board area and every other seat is a copy in the panel @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      expect(await mainSeat(page)).toBe('p1')
      const ring = await ringOrder(page)
      const me = ring.indexOf('p1')
      const expected = [...ring.slice(me + 1), ...ring.slice(0, me)]
      // BRD-6: every seat has a cell, the player's own last, and the one drawn large holds the eye
      // instead of a second copy of the board already on screen.
      const seats = await page.locator('.spotlight-copy-item').evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-seat-id')),
      )
      expect(seats).toEqual([...expected, 'p1'])
      const copies = await page.locator('[data-testid^="spotlight-copy-p"]').evaluateAll((els) =>
        els.map((el) => el.getAttribute('data-copy-player')),
      )
      expect(copies).toEqual(expected)
      await expect(page.getByTestId('spotlight-main-seat-p1').locator('.is-main-slot')).toBeVisible()
      for (const id of copies) expect(await copyScale(page, id!)).toBeLessThan(1)
      const body = await rect(page, '.spotlight-body')
      const main = await rect(page, '[data-testid="spotlight-main"]')
      expect(Math.abs(main.bottom - body.bottom)).toBeLessThanOrEqual(2)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    })

    test('BRD-6: a copy keeps the main area proportions @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const main = await rect(page, '[data-testid="spotlight-main"]')
      const frame = await rect(page, '[data-testid="spotlight-copy-p2"] .spotlight-copy-frame')
      const mainRatio = main.width / main.height
      const copyRatio = frame.width / frame.height
      expect(Math.abs(copyRatio - mainRatio) / mainRatio).toBeLessThanOrEqual(0.01)
    })

    test('BRD-6: every copy spans the panel width and the panel scrolls, never sideways, when the copies do not fit @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await page.evaluate(() => {
        const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
        const st = store?.getState() as { settings: Record<string, unknown> }
        store?.setState({ settings: { ...st.settings, boardSpotlightPanel: 35 } })
      })
      const list = page.getByTestId('spotlight-panel-list')
      const box = () => list.evaluate((el) => ({ cw: el.clientWidth, ch: el.clientHeight, sw: el.scrollWidth, sh: el.scrollHeight }))
      await expect.poll(async () => { const b = await box(); return b.sh > b.ch + 1 }).toBe(true)
      const inner = await box()
      expect(inner.sw).toBeLessThanOrEqual(inner.cw)
      for (const id of ['p2', 'p3', 'p4']) {
        const slot = await rect(page, `[data-testid="spotlight-copy-${id}"]`)
        const frame = await rect(page, `[data-testid="spotlight-copy-${id}"] .spotlight-copy-frame`)
        expect(Math.abs(slot.width - inner.cw)).toBeLessThanOrEqual(2)
        expect(frame.width).toBeGreaterThanOrEqual(slot.width - 4)
        expect(frame.bottom).toBeLessThanOrEqual(slot.bottom + 1)
      }
    })

    test('BRD-6: the room kept for the panel scrollbar is the bar itself, not a band of air @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const list = page.getByTestId('spotlight-panel-list')
      const kept = await list.evaluate((el) => ({
        reserved: (el as HTMLElement).offsetWidth - (el as HTMLElement).clientWidth,
        bar: parseFloat(getComputedStyle(el).getPropertyValue('--panel-scroll-w')),
      }))
      expect(kept.bar, 'the panel declares how wide its scrollbar is drawn').toBeGreaterThan(0)
      expect(kept.reserved, 'the gutter costs what the bar costs').toBe(kept.bar)
    })

    test('BRD-11: the pieces of the strip are one family of pills @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const pieces = await page.evaluate(() => {
        const read = (sel: string) => {
          const el = document.querySelector(sel)
          if (!el) return null
          const style = getComputedStyle(el)
          return {
            height: Math.round(el.getBoundingClientRect().height),
            background: style.backgroundImage,
            radius: style.borderTopLeftRadius,
            shadow: style.boxShadow,
            border: style.borderTopWidth,
            fontSize: style.fontSize,
          }
        }
        return {
          pills: {
            ladder: read('.phase-ladder'),
            ring: read('.turn-order-ring'),
            right: read('.game-strip-right'),
          },
          turn: read('.game-strip-left > .game-state'),
          pillType: read('.phase-ladder')?.fontSize ?? '',
        }
      })
      const all = Object.entries(pieces.pills)
      for (const [name, piece] of all) expect(piece, `the strip draws its ${name}`).toBeTruthy()
      const [firstName, first] = all[0]
      for (const [name, piece] of all.slice(1)) {
        expect(piece!.height, `${name} is as tall as ${firstName}`).toBe(first!.height)
        expect(piece!.background, `${name} is the same glass as ${firstName}`).toBe(first!.background)
        expect(piece!.radius, `${name} is rounded like ${firstName}`).toBe(first!.radius)
        expect(piece!.shadow, `${name} carries the same shadow as ${firstName}`).toBe(first!.shadow)
      }

      const turn = pieces.turn!
      expect(turn, 'the strip draws its turn counter').toBeTruthy()
      expect(turn.background, 'the counter is not a pill: no glass behind it').toBe('none')
      expect(turn.shadow, 'and no shadow under it').toBe('none')
      expect(turn.border, 'and no hairline round it').toBe('0px')
      expect(parseFloat(turn.fontSize), 'it is read bigger than the pills').toBeGreaterThan(parseFloat(pieces.pillType))
    })

    test('BRD-74: only the mat of whoever is playing carries the travelling light @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const seats = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.spotlight-main .board-zone[data-player-id]')).map((zone) => ({
        player: zone.dataset.playerId ?? '',
        turn: zone.dataset.turn === 'true',
        sweeps: zone.querySelectorAll(':scope > .turn-sweep').length,
      })))
      expect(seats.length, 'the main area draws its seat').toBeGreaterThan(0)
      for (const seat of seats) {
        expect(seat.sweeps, `${seat.player} draws the light only on its turn`).toBe(seat.turn ? 1 : 0)
      }

      const light = page.locator('.spotlight-main .board-zone[data-turn] .turn-sweep-light').first()
      const running = await light.evaluate((el) => {
        const style = getComputedStyle(el)
        return { name: style.animationName, state: style.animationPlayState, dash: style.strokeDasharray }
      })
      expect(running.name, 'the light is moved by its own animation').toBe('turnSweep')
      expect(running.state).toBe('running')
      expect(running.dash, 'and it is a dash, not the whole edge').toMatch(/\d/)

      const box = await rect(page, '.spotlight-main .board-zone[data-turn]')
      const svg = await rect(page, '.spotlight-main .board-zone[data-turn] .turn-sweep')
      const pen = await page.locator('.spotlight-main .board-zone[data-turn] .turn-sweep-light')
        .evaluate((el) => Number.parseFloat(getComputedStyle(el).strokeWidth))
      // The drawing sits half a stroke inside the mat and shows what overflows it, so the line
      // itself lands on the mat's edge: nothing of it is clipped and none of it falls outside.
      expect(svg.width + pen, 'the line runs the whole width of the mat').toBeCloseTo(box.width, 0)
      expect(svg.height + pen, 'and its whole height').toBeCloseTo(box.height, 0)
      expect(svg.left - box.left, 'half a stroke inside it on every side').toBeCloseTo(pen / 2, 0)

      // The seat has the turn all along, and priority comes and goes: with both frames on it, a line
      // with other corners than the seat's is cut there and the blue one shows instead.
      for (const holder of ['p1', 'p2']) {
        await page.evaluate((id: string) => {
          const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
          const game = store?.getState().game
          store?.setState({ game: { ...game, players: game.players.map((one: Record<string, unknown>) => ({ ...one, hasPriority: one.playerId === id })) } })
        }, holder)
        const seat = page.locator('.spotlight-main .board-zone[data-turn]')
        await expect(seat).toHaveAttribute('data-player-id', 'p1')
        await expect(page.locator('.spotlight-main .board-zone[data-turn][data-priority]')).toHaveCount(holder === 'p1' ? 1 : 0)
        const corners = await seat.evaluate((el) => {
          const style = getComputedStyle(el)
          return {
            seat: [style.borderTopLeftRadius, style.borderTopRightRadius, style.borderBottomRightRadius, style.borderBottomLeftRadius].map(Number.parseFloat),
            outline: style.outlineColor,
            lines: Array.from(el.querySelectorAll(':scope > .turn-sweep rect')).map((line) => Number.parseFloat(getComputedStyle(line).rx)),
          }
        })
        const when = holder === 'p1' ? 'with priority' : 'without priority'
        expect(corners.seat[0], `the seat that is playing is rounded ${when}`).toBeGreaterThan(0)
        expect(corners.seat, `by the same radius on its four corners ${when}`).toEqual(Array(4).fill(corners.seat[0]))
        expect(corners.lines, `and the line and its light follow them ${when}`).toEqual(Array(2).fill(corners.seat[0] - pen / 2))
        if (holder === 'p1') expect(corners.outline, 'no blue line is drawn under the gold one').toBe('rgba(0, 0, 0, 0)')
      }

      await page.evaluate(() => {
        const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
        const game = store?.getState().game
        store?.setState({ game: { ...game, activePlayerId: 'p2', activePlayerName: 'Bob', players: game.players.map((one: Record<string, unknown>) => ({ ...one, isActive: one.playerId === 'p2' })) } })
      })
      const cell = '[data-testid="spotlight-panel"] .spotlight-copy-item[data-seat-id="p2"]'
      await expect(page.locator(`${cell} > .turn-sweep`), "an opponent's cell in the panel wears the frame").toHaveCount(1)
      const moved = await page.evaluate((selector: string) => {
        const item = document.querySelector(selector)
        const sweep = item?.querySelector(':scope > .turn-sweep') ?? null
        const head = item?.querySelector('.spotlight-copy-head')
        return {
          name: sweep ? getComputedStyle(sweep.querySelector('.turn-sweep-light')!).animationName : '',
          pen: sweep ? Number.parseFloat(getComputedStyle(sweep.querySelector('.turn-sweep-light')!).strokeWidth) : 0,
          sweepBox: sweep?.getBoundingClientRect().toJSON(),
          cellBox: item?.getBoundingClientRect().toJSON(),
          headTop: head ? head.getBoundingClientRect().top : Number.NaN,
          elsewhere: document.querySelectorAll('.spotlight-copy-item:not([data-seat-id="p2"]) > .turn-sweep').length,
          onTheOldSeat: document.querySelectorAll('.spotlight-main .board-zone[data-player-id="p1"] .turn-sweep').length,
        }
      }, cell)
      expect(moved.name, 'and the light travels there as well').toBe('turnSweep')
      expect(moved.sweepBox.width + moved.pen, 'the frame is as wide as the cell').toBeCloseTo(moved.cellBox.width, 0)
      expect(moved.sweepBox.height + moved.pen, 'and as tall, so it closes over the life and the name').toBeCloseTo(moved.cellBox.height, 0)
      expect(moved.sweepBox.top - moved.pen / 2, 'it starts at the top of the cell, not under its head').toBeLessThanOrEqual(moved.headTop + 1)
      expect(moved.elsewhere, 'no other cell wears it').toBe(0)
      expect(moved.onTheOldSeat, 'the seat that stopped playing drops it').toBe(0)
    })

    test('BRD-73: the panel runs to the bottom of the board at every width and the dock never reaches it @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      for (const pct of [15, 22, 35]) {
        await page.evaluate((value: number) => {
          const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any>; setState: (s: unknown) => void } }).__mageStore
          const st = store?.getState() as { settings: Record<string, unknown> }
          store?.setState({ settings: { ...st.settings, boardSpotlightPanel: value } })
        }, pct)
        const pad = await page.getByTestId('spotlight-panel').evaluate((el) => {
          const style = getComputedStyle(el)
          return { top: parseFloat(style.paddingTop), bottom: parseFloat(style.paddingBottom) }
        })
        // Any reserve for the dock shows up here: the band under the copies is the panel's own
        // padding and nothing else.
        expect(pad.bottom, `panel at ${pct}% keeps no band under the copies`).toBeCloseTo(pad.top, 1)
        const panel = await rect(page, '[data-testid="spotlight-panel"]')
        const list = await rect(page, '[data-testid="spotlight-panel-list"]')
        expect(list.bottom, `the copies at ${pct}% reach the panel's bottom padding`).toBeGreaterThanOrEqual(panel.bottom - pad.bottom - 1)
        const dock = await rect(page, '[data-testid="game-dock"]')
        expect(intersects(panel, dock), `the dock at ${pct}% stays clear of the panel`).toBe(false)
      }
    })

    test('BRD-6: with the switch off the opponents row is drawn @spotlight', async ({ page }) => {
      await loadSpotlight(page, { spotlight: false })
      await expect(page.getByTestId('arena-board')).toBeVisible()
      await expect(page.getByTestId('spotlight-board')).toHaveCount(0)
      await expect(page.locator('.arena-opp-cell')).toHaveCount(3)
    })

    test('BRD-6: no visible player name is clipped in the main board @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await page.addStyleTag({ content: ':root { --font-ui: monospace !important; }' })
      await page.waitForTimeout(300)
      const clipped = await page.locator('[data-testid="spotlight-main"] .player-name').evaluateAll((els) =>
        els.filter((el) => el.getBoundingClientRect().width > 0 && el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
      )
      expect(clipped).toEqual([])
    })

    test('BRD-31: in every panel head the life opens the row on the left and the name closes it on the right @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await expect(page.locator('.spotlight-copy-head-name').first()).toBeVisible()
      const heads = await page.locator('[data-testid^="spotlight-head-"]').evaluateAll((els) =>
        els
          .filter((el) => el.querySelector('.spotlight-copy-head-name') && el.querySelector('.spotlight-copy-head-life'))
          .map((el) => {
            const style = getComputedStyle(el)
            const box = el.getBoundingClientRect()
            const life = el.querySelector('.spotlight-copy-head-life')!.getBoundingClientRect()
            // The painted text, not its box: a box that fills the row is flush right while its
            // name still starts on the left.
            const range = document.createRange()
            range.selectNodeContents(el.querySelector('.spotlight-copy-head-name')!)
            const name = range.getBoundingClientRect()
            return {
              seat: el.getAttribute('data-testid'),
              lifeInset: Math.round(life.left - (box.left + (parseFloat(style.paddingLeft) || 0))),
              nameInset: Math.round(box.right - (parseFloat(style.paddingRight) || 0) - name.right),
            }
          }),
      )
      expect(heads.length, 'the panel draws heads').toBeGreaterThan(1)
      for (const head of heads) {
        expect(head.lifeInset, `${head.seat}: the life opens the row`).toBeLessThanOrEqual(1)
        expect(head.nameInset, `${head.seat}: the name closes it on the right`).toBeLessThanOrEqual(1)
      }
    })

    test('BRD-7: clicking a copy brings that board to the main area and the old main board to the panel @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await clickCopy(page, 'p2')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p2')
      await expect(page.getByTestId('spotlight-copy-p1')).toBeVisible()
      await expect(page.getByTestId('spotlight-copy-p2')).toHaveCount(0)
    })

    test('BRD-7: the own pill and copy bring the own board back @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await clickCopy(page, 'p3')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p3')
      await clickCopy(page, 'p1')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p1')
      await clickCopy(page, 'p4')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p4')
      await page.getByTestId('tor-seat-p1').click()
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p1')
      await expect(page.getByTestId('tor-seat-p1')).toHaveAttribute('aria-pressed', 'true')
    })

    test('BRD-7: a spectator clicks a copy and a pill to change the main board @spotlight', async ({ page }) => {
      await loadSpotlight(page, { spectator: true })
      await expect(page.getByTestId('hand-bar')).toHaveCount(0)
      expect(await mainSeat(page)).toBe('p4')
      const seats = () => page.locator('.spotlight-copy-item').evaluateAll((els) => els.map((el) => el.getAttribute('data-seat-id')))
      const column = await seats()
      expect(column.length, 'every seat of the table has its cell').toBe(4)
      expect(column).toContain('p4')
      await clickCopy(page, 'p2')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p2')
      await expect(page.getByTestId('spotlight-copy-p4')).toBeVisible()
      await page.getByTestId('tor-seat-p3').click()
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p3')
      await expect(page.getByTestId('tor-seat-p3')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.getByTestId('spotlight-copy-p3')).toHaveCount(0)
      // BRD-6: two changes of main board, and not one seat has moved in the column.
      expect(await seats()).toEqual(column)
    })

    test('BRD-7: the own hand stays centred under the main area whatever board is main @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      for (const seat of ['p1', 'p2', 'p3']) {
        if (seat === 'p1') await page.getByTestId('tor-seat-p1').click()
        else await clickCopy(page, seat)
        await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', seat)
        const main = await rect(page, '[data-testid="spotlight-main"]')
        const panel = await rect(page, '[data-testid="spotlight-panel"]')
        const hand = await rect(page, '[data-testid="hand-bar"]')
        const cx = (hand.left + hand.right) / 2
        expect(cx).toBeGreaterThanOrEqual(main.left)
        expect(cx).toBeLessThanOrEqual(main.right)
        expect(intersects(hand, panel)).toBe(false)
      }
    })

    test('BRD-7: a hidden opponent card never shows face up, in the main area or a copy @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const visibleText = () => page.evaluate(() => document.body.innerText)
      expect(await visibleText()).not.toContain(HIDDEN_NAME)
      await clickCopy(page, 'p3')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p3')
      expect(await page.locator('[data-testid="spotlight-main"] .card-slot.face-down').count()).toBeGreaterThan(0)
      expect(await visibleText()).not.toContain(HIDDEN_NAME)
      await clickCopy(page, 'p1')
      expect(await visibleText()).not.toContain(HIDDEN_NAME)
    })

    test('BRD-6: an opponent hand in the main area is a stack of backs that never sits under the own hand bar (classic interface) @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await clickCopy(page, 'p3')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', 'p3')
      const stack = page.getByTestId('spotlight-main').locator('[data-testid="opp-hand-stack"]')
      await expect(stack).toHaveAttribute('data-count', '2')
      const overlaps = async () => {
        const handCards = await page.locator('[data-testid="hand-bar"] .hand-card-slot').evaluateAll((els) =>
          els.map((el) => {
            const b = el.getBoundingClientRect()
            return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }
          }),
        )
        if (handCards.length === 0) return -1
        let hits = 0
        for (const zone of await page.locator('[data-testid="spotlight-main"] .hand-zone').all()) {
          const r = await zone.evaluate((el) => {
            const b = el.getBoundingClientRect()
            return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }
          })
          hits += handCards.filter((card) => intersects(r, card)).length
        }
        return hits
      }
      await expect.poll(overlaps, { message: 'the settled hand fan clears the opponent hand zone' }).toBe(0)
      await expect(stack).toBeVisible()
    })

    test('BRD-11: the phase strip is above the main area and the panel @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const strip = await rect(page, '[data-testid="game-strip"]')
      const main = await rect(page, '[data-testid="spotlight-main"]')
      const panel = await rect(page, '[data-testid="spotlight-panel"]')
      expect(strip.bottom).toBeLessThanOrEqual(main.top + 1)
      expect(strip.bottom).toBeLessThanOrEqual(panel.top + 1)
    })

    test('BRD-12: every board shows library, graveyard and exile as cards in its bottom row, clicking one opens the viewer @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await expect(page.getByTestId('arena-own-piles')).toHaveCount(4)
      for (const pile of ['library', 'graveyard', 'exile']) {
        await expect(page.getByTestId('arena-own-piles').locator(`[data-testid="pile-card-${pile}"]`)).toHaveCount(4)
      }
      await page.locator('[data-testid="spotlight-main"] [data-testid="pile-card-graveyard"]').click()
      await expect(page.locator('.pile-overlay').first()).toBeVisible()
      await dismissInfoWindows(page)
    })


    for (const main of ['own', 'opponent'] as const) test(`BRD-32, BRD-39: on the board in the main area the bottom row overlaps no card and no hand, and the chip no card (${main} board main) @spotlight`, async ({ page }) => {
      await loadSpotlight(page)
      if (main === 'opponent') await clickCopy(page, 'p2')
      await expect(page.getByTestId('spotlight-main')).toHaveAttribute('data-main-seat', main === 'own' ? 'p1' : 'p2')
      await expect(page.locator('[data-testid="spotlight-main"] [data-testid="arena-own-row"] [data-testid="pile-caption"]')).toHaveCount(3)
      await expect.poll(() => page.evaluate(() => {
        const box = (el: Element) => el.getBoundingClientRect()
        const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
        const main = document.querySelector('[data-testid="spotlight-main"]')!
        const panels = Array.from(main.querySelectorAll('.arena-own-row > *, [data-testid="arena-own-chip"]')).filter((el) => box(el).width > 0)
        const cards = Array.from(main.querySelectorAll('.bz-creatures-row .card-slot, .bz-permanents-row .card-slot')).filter((el) => box(el).width > 0)
        const hand = Array.from(document.querySelectorAll('[data-testid="hand-bar"] .hand-card-slot')).filter((el) => box(el).width > 0)
        const out: string[] = []
        for (const p of panels) {
          for (const c of cards) if (hit(box(p), box(c))) out.push(`${p.className} x card`)
          if (!p.matches('[data-testid="arena-own-chip"]')) for (const h of hand) if (hit(box(p), box(h))) out.push(`${p.className} x hand`)
        }
        return out
      })).toEqual([])
    })


    test('BRD-8: a copy rings while the prompt can target a card on its board @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      await page.evaluate(() => {
        const store = (globalThis as unknown as { __mageStore?: { setState: (s: unknown) => void } }).__mageStore
        store?.setState({
          feedback: {
            method: 'GAME_TARGET',
            gameId: 'g1',
            title: '',
            message: 'Choose target creature',
            sourceName: 'Test',
            min: 1,
            max: 1,
            options: [{ id: 'carol-c-1', name: 'Serra Angel' }],
          },
        })
      })
      await expect(page.getByTestId('spotlight-copy-p3')).toHaveClass(/target-zone/)
      await expect(page.getByTestId('spotlight-copy-p2')).not.toHaveClass(/target-zone/)
    })

    test('BRD-13: dragging the panel edge widens the panel and the copies rescale; the width survives a reload of the setting @spotlight', async ({ page }) => {
      await loadSpotlight(page)
      const widthBefore = await panelWidth(page)
      const scaleBefore = await copyScale(page, 'p2')
      const handle = await rect(page, '[data-testid="spotlight-panel-handle"]')
      const cx = (handle.left + handle.right) / 2
      const cy = (handle.top + handle.bottom) / 2
      await page.mouse.move(cx, cy)
      await page.mouse.down()
      // BRD-6: the panel grows rightwards now that it is the left column.
      await page.mouse.move(cx + 120, cy, { steps: 12 })
      await page.mouse.up()
      await expect.poll(() => panelWidth(page)).toBeGreaterThan(widthBefore + 20)
      await expect.poll(() => copyScale(page, 'p2')).toBeGreaterThanOrEqual(scaleBefore)
      const slot = await rect(page, '[data-testid="spotlight-copy-p2"]')
      const frame = await rect(page, '[data-testid="spotlight-copy-p2"] .spotlight-copy-frame')
      expect(frame.right).toBeLessThanOrEqual(slot.right + 1)
      expect(frame.bottom).toBeLessThanOrEqual(slot.bottom + 1)
      const saved = await page.evaluate(() => {
        const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any> } }).__mageStore
        return store?.getState().settings.boardSpotlightPanel as number
      })
      expect(saved).toBeGreaterThan(22)
      await page.reload()
      await dismissSetupWizard(page)
      const reloaded = await page.evaluate(() => {
        const store = (globalThis as unknown as { __mageStore?: { getState: () => Record<string, any> } }).__mageStore
        return store?.getState().settings.boardSpotlightPanel as number
      })
      expect(reloaded).toBe(saved)
    })
  })
}

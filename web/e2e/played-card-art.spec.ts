import { expect, test } from './fixtures'
import { freezeClock, installClock } from './support/clock'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { quickStartGame } from './support/start-game'
import { spellsScenario } from '../fixtures/scenarios/spells'
import type { GameView } from '../src/net/types'
import type { Page } from '@playwright/test'

fakeOnly()

const FRAME_MS = 16
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" width="488" height="680"><rect width="100%" height="100%" fill="#9ecbff"/></svg>'

/** Scryfall, answering by the page's clock, so a frame is the same frame on every machine. */
class SlowScryfall {
  now = 0
  private waiting: Array<{ due: number; answer: () => void }> = []
  constructor(private readonly page: Page, private delay = 0) {}

  async start() {
    await this.page.route('**/api.scryfall.com/**', async (route) => {
      await this.wait()
      const id = /\/cards\/([^/]+\/[^/?]+)/.exec(route.request().url())?.[1] ?? 'x/1'
      const card = { object: 'card', name: id, image_uris: { normal: `https://cards.scryfall.io/normal/front/${id}.svg`, art_crop: `https://cards.scryfall.io/art_crop/front/${id}.svg` } }
      await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: route.request().url().includes('/search') ? { data: [card] } : card }).catch(() => {})
    })
    await this.page.route('**/cards.scryfall.io/**', async (route) => {
      if (!route.request().url().includes('back.png')) await this.wait()
      await route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }).catch(() => {})
    })
  }

  slowDown(ms: number) {
    this.delay = ms
  }

  private wait() {
    return this.delay === 0 ? Promise.resolve() : new Promise<void>((answer) => this.waiting.push({ due: this.now + this.delay, answer }))
  }

  async frame() {
    await this.page.clock.runFor(FRAME_MS)
    this.now += FRAME_MS
    const due = this.waiting.filter((w) => w.due <= this.now)
    this.waiting = this.waiting.filter((w) => w.due > this.now)
    for (const { answer } of due) answer()
    if (due.length > 0) await new Promise((r) => setTimeout(r, 60))
  }
}

type Play = 'spell' | 'land' | 'own'

/** The update of the server in which the card `probe` is played. */
async function play(page: Page, what: Play | 'draw') {
  await page.evaluate((kind) => {
    const store = (globalThis as unknown as { __mageStore: { getState(): { game: GameView; gameId: string }; handleMessage(m: unknown): void } }).__mageStore
    const { game, gameId } = store.getState()
    const view = structuredClone(game) as GameView & { myHand: Record<string, Record<string, unknown>> }
    const them = view.players!.find((p) => !p.controlled)!
    const me = view.players!.find((p) => p.controlled)!
    const card = {
      ...Object.values(view.myHand)[0], id: 'probe', name: 'Shock', displayName: 'Shock', expansionSetCode: 'M21', cardNumber: '159',
      cardTypes: ['INSTANT'], superTypes: [], subTypes: [], manaCostLeftStr: ['{R}'], rarity: 'COMMON', rules: ['Shock deals 2 damage to any target.'],
    }
    if (kind === 'draw') view.myHand.probe = card
    else if (kind === 'own') {
      delete view.myHand.probe
      Object.assign(view, { stack: { probe: { ...card, controllerId: me.playerId, controllerName: me.name } } })
    } else {
      them.handCount = 5
      if (kind === 'spell') Object.assign(view, { stack: { probe: { ...card, controllerId: them.playerId, controllerName: them.name } } })
      else {
        const land = { ...Object.values(me.battlefield!)[0], id: 'probe', name: 'Kessig Wolf Run', displayName: 'Kessig Wolf Run', expansionSetCode: 'ISD', cardNumber: '243', cardTypes: ['LAND'], superTypes: [], subTypes: [], rarity: 'COMMON', tapped: false, rules: ['{T}: Add {C}.'], controllerId: them.playerId, controllerName: them.name }
        them.battlefield = { ...them.battlefield, probe: land } as typeof them.battlefield
      }
    }
    store.handleMessage({ type: 'event', method: 'GAME_UPDATE', objectId: gameId, data: { gameView: view } })
  }, what)
}

/** What each drawn copy of the card shows in this frame, the one in the air and the one in its place. */
async function faces(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const seen = (el: Element) => {
      const box = el.getBoundingClientRect()
      if (box.width < 4 || box.height < 4) return false
      for (let n: Element | null = el; n; n = n.parentElement) {
        const style = getComputedStyle(n)
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 0.05) return false
      }
      return true
    }
    const has = (root: Element, selector: string) => [...root.querySelectorAll(selector)].some(seen)
    const copies = document.querySelectorAll('.flying-card-item, .stack-zone [data-card-id="probe"], .arena-board .card-slot[data-card-id="probe"]')
    return [...copies].filter((el) => seen(el) && !el.closest('.hand-bar')).map((el) => {
      const where = el.matches('.flying-card-item') ? 'air' : 'place'
      const picture = [...el.querySelectorAll('img')].some((img) => /scryfall\.io\/(normal|art_crop)/.test(img.src) && !img.closest('.rc') && seen(img))
      const what = picture ? 'picture' : has(el, '.rc, [data-played-tile]') ? 'text' : has(el, '[data-played-back]') ? 'back' : (el.textContent ?? '').trim() ? 'PLATE' : 'edge'
      return `${where}:${what}`
    })
  })
}

async function watch(page: Page, what: Play, answersIn: number, look?: (page: Page) => Promise<void>) {
  const scryfall = new SlowScryfall(page)
  await scryfall.start()
  await installClock(page)
  const frames: Array<{ at: number; faces: string[] }> = []
  await withFakeServer(() => spellsScenario('blaze'), async () => {
    const { pageErrors } = await quickStartGame(page, { prefix: 'pa', skipAsks: true })
    await expect(page.locator('.hand-bar .card-slot img').first()).toBeVisible({ timeout: 30_000 })
    await look?.(page)
    await page.evaluate(() => {
      const store = (globalThis as unknown as { __mageStore: { getState(): { game: GameView; gameId: string }; handleMessage(m: unknown): void } }).__mageStore
      const { game, gameId } = store.getState()
      const view = structuredClone(game)
      view.players!.find((p) => !p.controlled)!.handCount = 6
      store.handleMessage({ type: 'event', method: 'GAME_UPDATE', objectId: gameId, data: { gameView: view } })
    })
    // The cards drawn into that hand fly too: they are over before the clock is taken.
    await expect(page.locator('.flying-card-item').first()).toBeVisible()
    await expect(page.locator('.flying-card-item')).toHaveCount(0)
    await freezeClock(page)
    scryfall.slowDown(answersIn)
    if (what === 'own') {
      await play(page, 'draw')
      for (let i = 0; i < 4; i++) await scryfall.frame()
    }
    const start = scryfall.now
    await play(page, what)
    while (scryfall.now - start < 2 * answersIn + 900) {
      frames.push({ at: scryfall.now - start, faces: await faces(page) })
      await scryfall.frame()
    }
    expect(pageErrors).toEqual([])
  })
  const firstWith = (face: string) => frames.find((f) => f.faces.some((s) => s.endsWith(face)))?.at ?? Infinity
  return { frames, firstWith, all: frames.flatMap((f) => f.faces) }
}

const COMPACT = async (page: Page) => {
  await page.evaluate(() => (globalThis as unknown as { __mageStore: { setSetting(k: string, v: string): void } }).__mageStore.setSetting('cardStyle', 'compact'))
}

test.describe('the picture of a card just played @board', () => {
  for (const what of ['spell', 'land'] as const) {
    test(`FX-21: a ${what} from a hidden hand turns up in the air when its picture comes in time`, async ({ page }) => {
      const { all, firstWith } = await watch(page, what, 200)
      expect(all).not.toContain('air:PLATE')
      expect(all).not.toContain('place:PLATE')
      expect(all).not.toContain('air:text')
      expect(firstWith('air:back')).toBeLessThan(firstWith('air:picture'))
      expect(firstWith('air:picture')).toBeLessThan(700)
      expect(all.at(-1)).toBe('place:picture')
    })

    test(`FX-21: a ${what} whose picture is slow is read as its text before a second is out`, async ({ page }) => {
      const { all, firstWith } = await watch(page, what, 900)
      expect(all).not.toContain('air:PLATE')
      expect(all).not.toContain('place:PLATE')
      expect(firstWith('place:text')).toBeLessThan(1000)
      expect(all.at(-1)).toBe('place:picture')
    })
  }

  test('FX-21: a card of the player\'s own hand is its text from the first frame', async ({ page }) => {
    const { all, firstWith } = await watch(page, 'own', 900)
    expect(all).not.toContain('air:PLATE')
    expect(all).not.toContain('place:PLATE')
    expect(all).not.toContain('air:back')
    expect(firstWith('text')).toBeLessThan(100)
    expect(all.at(-1)).toBe('place:picture')
  })

  test('FX-21: a compact tile waits as its back and is then a field of its mana', async ({ page }) => {
    const { all, firstWith } = await watch(page, 'land', 900, COMPACT)
    expect(all).not.toContain('air:PLATE')
    expect(all).not.toContain('place:PLATE')
    expect(firstWith('place:text')).toBeLessThan(1000)
    expect(all.at(-1)).toBe('place:picture')
  })

  test('FX-21: a land of an opponent is not in its place while it is still flying to it', async ({ page }) => {
    const { frames, firstWith } = await watch(page, 'land', 200)
    const early = frames.filter((f) => f.at < 500 && f.faces.some((s) => s.startsWith('place:')))
    expect(early).toEqual([])
    expect(firstWith('air:back')).toBeLessThan(100)
  })
})

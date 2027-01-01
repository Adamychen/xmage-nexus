import type { Page } from '@playwright/test'
import { showGame } from './rich-game'
import { boardGame, type BoardSpec } from './board-geometry'

type Rec = Record<string, unknown>

export const MAIN_ZONE = '[data-testid="spotlight-main"] .board-zone'

/** What the reader saw of the main seat's creatures row: one entry per change, in ms from the switch. */
export interface RowFrame {
  t: number
  seat: string
  reserve: boolean
  cards: number
  left: number
  width: number
  /** The part of the player chip (px) that the cards cover, measured on their resting boxes. */
  covered: number
}

/** A four-seat table whose seats hold the boards given, watched with no seat of one's own when asked. */
export function seatsGame(specs: Record<number, BoardSpec>, watched: boolean): Rec {
  const base = boardGame(4, Object.values(specs)[0]) as { players: Rec[] }
  const players = base.players.map((player, index) => {
    const spec = specs[index]
    const drawn = spec
      ? (boardGame(4, spec) as { players: Rec[] }).players[0].battlefield as Record<string, Rec>
      : (player.battlefield as Record<string, Rec>)
    const battlefield = spec
      ? Object.fromEntries(Object.values(drawn).map((card) => {
          const id = `s${index}-${String(card.id)}`
          return [id, { ...card, id, parentId: id }]
        }))
      : drawn
    const seat: Rec = { ...player, battlefield, priorityTimeLeftSecs: 7165, timerActive: true, counters: [{ name: 'experience', count: 1 }] }
    return watched ? { ...seat, controlled: false, isActive: index === 0, hasPriority: false } : seat
  })
  return { ...base, players, ...(watched ? { myPlayerId: null, myHand: {} } : null) }
}

export async function showSeats(page: Page, game: Rec, settings: Rec): Promise<void> {
  await showGame(page, game, { ...settings, boardSpotlight: true, boardFill: true })
}

/** Every card of the board runs an animation that ends, from the frame it is drawn. */
export async function keepCardsAnimating(page: Page, ms: number): Promise<void> {
  await page.addStyleTag({
    content: `@keyframes busyBoard { from { translate: 0 0; } 50% { translate: 0 1px; } to { translate: 0 0; } }
      .bz-creatures-row .bz-band > * { animation: busyBoard ${ms}ms linear 1 !important; }`,
  })
}

/** Records the row as each frame left it on screen: the read runs in a task after the frame is painted. */
export async function recordRow(page: Page): Promise<void> {
  await page.evaluate((selector) => {
    const w = window as unknown as { __row: { frames: RowFrame[]; origin: number; stop: boolean } }
    const state = { frames: [] as RowFrame[], origin: performance.now(), stop: false }
    w.__row = state
    const read = () => {
      const zone = document.querySelector<HTMLElement>(selector)
      const chip = zone?.querySelector<HTMLElement>('.arena-own-chip')
      const cards = zone ? Array.from(zone.querySelectorAll<HTMLElement>('.bz-creatures-row .creatures-band > *')) : []
      if (!zone || !chip || cards.length === 0) return
      const boxes = cards.map((el) => {
        let left = 0
        let top = 0
        for (let at: HTMLElement | null = el; at && at !== zone; at = at.offsetParent as HTMLElement | null) {
          left += at.offsetLeft
          top += at.offsetTop
        }
        return { left, top, width: el.offsetWidth }
      })
      const chipRight = chip.offsetLeft + chip.offsetWidth
      const chipBottom = chip.offsetTop + chip.offsetHeight
      const covered = Math.max(0, ...boxes.filter((b) => b.left < chipRight).map((b) => chipBottom - b.top))
      const frame: RowFrame = {
        t: Math.round(performance.now() - state.origin),
        seat: zone.dataset.playerId ?? '',
        reserve: zone.hasAttribute('data-chip-reserve'),
        cards: cards.length,
        left: Math.round(boxes[0].left),
        width: boxes[0].width,
        covered: Math.round(covered),
      }
      const last = state.frames[state.frames.length - 1]
      const same = last && (['seat', 'reserve', 'cards', 'left', 'width', 'covered'] as const).every((k) => last[k] === frame[k])
      if (!same) state.frames.push(frame)
    }
    const channel = new MessageChannel()
    channel.port1.onmessage = read
    const tick = () => {
      channel.port2.postMessage(0)
      if (!state.stop) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, MAIN_ZONE)
}

/** Puts another seat in the main area, the way a click on its copy does, and restarts the clock. */
export async function switchSeat(page: Page, seatId: string): Promise<void> {
  await page.evaluate((id) => {
    const state = (window as unknown as { __row: { frames: RowFrame[]; origin: number } }).__row
    state.frames.length = 0
    state.origin = performance.now()
    document.querySelector<HTMLElement>(`[data-seat-id="${id}"] button, [data-seat-id="${id}"] [role="button"]`)!.click()
  }, seatId)
}

export async function rowFrames(page: Page, seatId: string): Promise<RowFrame[]> {
  const frames = await page.evaluate(() => (window as unknown as { __row: { frames: RowFrame[] } }).__row.frames)
  return frames.filter((frame) => frame.seat === seatId)
}

import type { Page } from '@playwright/test'

/**
 * For the specs that sample an animation frame by frame. A machine that paints few frames skips
 * the very instant the spec is about, so the page's clock is taken over: timers, `Date` and
 * `requestAnimationFrame` only move when the spec says so, one 60 Hz frame at a time.
 * CSS transitions and animations keep the real clock.
 */
const FRAME_MS = 16

/** Call it before the page loads: GSAP keeps the clock it finds. Time runs as usual until `freezeClock`. */
export async function installClock(page: Page): Promise<void> {
  await page.clock.install()
}

export async function freezeClock(page: Page): Promise<void> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)
}

/** Draws frames one at a time until the condition holds. The limit is in drawn frames (ten seconds
 *  of the page's clock), so it is the same on every machine. */
export async function drawFramesUntil(page: Page, what: string, done: () => Promise<boolean>): Promise<void> {
  for (let frame = 0; frame < 625; frame++) {
    if (await done()) return
    await page.clock.runFor(FRAME_MS)
  }
  throw new Error(`not seen in ten seconds of the page's clock: ${what}`)
}

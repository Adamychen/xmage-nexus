// Records the gameplay clips of the README and the website as PNG frames, and encode-media.py joins them.
// The page's clock only moves between two screenshots, so a slow machine never makes a clip stutter.
// Usage (from web/): npm run record:media [-- mythic combat ...]   needs Python 3 with Pillow
import { spawnSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const MEDIA = '../docs/media'
const SITE = '../site/assets/demo'
/** The window each scene is played in, and the files made from it with their width. */
const CLIPS = {
  mythic: { window: [1600, 900], files: [[`${MEDIA}/mythic-summon.gif`, 800]] },
  combat: { window: [1600, 900], files: [[`${MEDIA}/combat-strikes.gif`, 800], [`${SITE}/combat.webp`, 640]] },
  compact: { window: [1440, 810], files: [[`${MEDIA}/arena-design.gif`, 800]] },
  removal: { window: [1600, 900], files: [[`${SITE}/cast-spell.webp`, 640]] },
}
const FRAME_MS = 50
/** The screen of the page is redrawn at 60 Hz. */
const TICKS_MS = [17, 17, 16]

const WORK = process.env.MEDIA_WORK || join(tmpdir(), 'nexus-media')
const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CLIPS)

const vite = await createServer({ server: { port: 0 }, logLevel: 'error' })
await vite.listen()
const { FakeServer } = await vite.ssrLoadModule('/fixtures/fake.ts')
const { SCENES, MY_NAME, readmeScenario } = await vite.ssrLoadModule('/fixtures/scenarios/readmeScenes.ts')
const origin = `http://localhost:${vite.httpServer.address().port}`
// The profile keeps the card images between clips.
const context = await chromium.launchPersistentContext(join(WORK, 'profile'), { locale: 'en-US', args: ['--mute-audio'] })
// Vite does not serve the fonts of a node_modules that is a link to another folder.
await context.route(/@fontsource.*\.woff2?/, (route) => {
  const [, file] = /(@fontsource\/[^?]+)/.exec(route.request().url())
  return route.fulfill({ path: join('node_modules', file) })
})
await context.addInitScript(() => {
  localStorage.clear()
  localStorage.setItem('mage-web-smart-stops', 'false')
  // CSS animations and transitions do not follow the page's clock: they are held and moved by hand.
  // React's effects run in a later task, so each move waits for them.
  const task = () => new Promise((done) => { const c = new MessageChannel(); c.port1.onmessage = done; c.port2.postMessage(0) })
  window.__moveAnimations = async (ms) => {
    await task()
    for (const a of document.getAnimations()) {
      if (a.playState === 'finished' || a.playState === 'idle') continue
      if (!a.__held) { a.pause(); a.__held = true; a.__rate = a.playbackRate || 1; a.currentTime ??= 0 }
      const end = a.effect?.getComputedTiming().endTime ?? 0
      const next = Number(a.currentTime) + ms * a.__rate
      if (next >= end && Number.isFinite(Number(end))) a.finish()
      else a.currentTime = next
    }
    await task()
  }
})

async function openGame(page, port, settings) {
  await page.goto(`${origin}/?proxyPort=${port}&mute=1`)
  const skip = page.getByTestId('setup-skip')
  await skip.or(page.getByTestId('login-server-current')).first().waitFor()
  if (await skip.isVisible()) await skip.click()
  await page.getByTestId('login-server-current').click()
  await page.getByTestId('login-preset-custom').click()
  await page.getByTestId('login-server-host').fill('localhost')
  await page.getByTestId('login-proxy').locator('summary').click()
  await page.getByTestId('login-proxy-host').fill('localhost')
  await page.getByLabel(/Username/i).fill(MY_NAME)
  await page.getByRole('button', { name: /Connect/i }).click()
  await page.evaluate((s) => Object.entries(s).forEach(([k, v]) => window.__mageStore.setSetting(k, v)), settings)
  await page.getByRole('button', { name: /^Start/i }).first().click({ force: true })
  await page.getByTestId('game-status').waitFor()
  await page.mouse.move(0, 0)
}

const artReady = (page) => page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 60_000, polling: 250 })

async function redraw(page, ms) {
  await page.evaluate((t) => window.__moveAnimations(t), ms)
  await page.clock.runFor(ms)
  await page.evaluate(() => window.__moveAnimations(0))
}

async function record(name) {
  const clip = CLIPS[name]
  const scene = SCENES[name]()
  const frames = join(WORK, name)
  rmSync(frames, { recursive: true, force: true })
  mkdirSync(frames, { recursive: true })
  const { scenario, play } = readmeScenario(scene)
  const fake = await FakeServer.start(0, scenario)
  const page = await context.newPage()
  await page.setViewportSize({ width: clip.window[0], height: clip.window[1] })
  page.on('pageerror', (e) => console.error(`${name}: ${e.message}`))
  await page.clock.install()
  await openGame(page, fake.port, scene.settings ?? {})
  await page.waitForTimeout(2500)
  await artReady(page)
  const fonts = await page.evaluate(() => Promise.all(['700 16px Cinzel', '400 16px Merriweather'].map((f) => document.fonts.load(f))))
  if (fonts.some((faces) => faces.length === 0)) throw new Error('the fonts of the game did not load')
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000)

  const steps = scene.steps.filter((s) => s.at > 0)
  for (let frame = 0; frame * FRAME_MS < scene.length; frame++) {
    while (steps.length && steps[0].at <= frame * FRAME_MS) {
      const step = steps.shift()
      play(step)
      if (step.setting) await page.evaluate(([k, v]) => window.__mageStore.setSetting(k, v), step.setting)
      if (step.hover !== undefined) {
        const box = step.hover && (await page.locator(`[data-card-id="${step.hover}"]`).first().boundingBox())
        await page.mouse.move(box ? box.x + box.width / 2 : 0, box ? box.y + box.height / 2 : 0)
      }
      await new Promise((r) => setTimeout(r, 120))
    }
    await page.screenshot({ path: join(frames, `${String(frame).padStart(4, '0')}.png`) })
    for (const tick of TICKS_MS) await redraw(page, tick)
    // A card that has just taken off waits in the corner for the next redraw to get its place.
    if (await page.locator('.flying-card-item:not([style*="transform"])').count()) await redraw(page, TICKS_MS[0])
  }
  // The clock belongs to the browser: the next clip needs it running to open its game.
  await page.clock.resume()
  await page.close()
  await fake.stop()
  for (const [file, width] of clip.files) {
    const made = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['fixtures/encode-media.py', frames, file, String(width), String(FRAME_MS)], { stdio: 'inherit' })
    if (made.status !== 0) throw new Error(`${file} could not be encoded`)
  }
}

try {
  for (const name of names) await record(name)
} finally {
  await context.close()
  await vite.close()
}
process.exit(0)

/**
 * Real-browser proof that the gallery "Replay" button actually runs each FX
 * keyframe. jsdom does not apply the CSS cascade, so a later stylesheet rule
 * can silently override an FX class's `animation` and nothing plays; here
 * `getComputedStyle(el).animationName` is read after pressing Replay.
 */
import { test, expect, type Page } from '@playwright/test'
import { drawFramesUntil, freezeClock, installClock } from './support/clock'
import { retryTimingSpecInCi } from './support/timing'

retryTimingSpecInCi()

async function openGallery(page: Page) {
  await page.addInitScript(() => localStorage.clear())
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#/gallery')
  await expect(page.locator('[data-gallery]')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => document.fonts.ready)
}

async function showEntry(page: Page, id: string) {
  const button = page.locator(`[data-gallery-entry="${id}"]`)
  await expect(button, `entry ${id} is missing`).toHaveCount(1)
  await button.click()
  await expect(page.locator(`[data-gallery-stage="${id}"]`)).toBeAttached({ timeout: 10_000 })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(150)
}

async function replayEntry(page: Page, id: string) {
  await showEntry(page, id)
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Replay' }).first().click()
}

async function animationOf(page: Page, selector: string): Promise<string> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    return el ? getComputedStyle(el).animationName : ''
  }, selector)
}

async function expectAnimation(page: Page, selector: string, keyframes: string) {
  await expect
    .poll(() => animationOf(page, selector), { timeout: 4000, intervals: [30] })
    .toContain(keyframes)
}

function trackPageErrors(page: Page): string[] {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))
  return errors
}

test.describe('animations really play @board', { tag: '@timing' }, () => {
  test('FX-12: anim:countered runs counteredDrain', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:countered')
    await expectAnimation(page, '.fx-countered-shake', 'counteredDrain')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:played-without-picture turns its back over on the stack', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:played-without-picture')
    await expect(page.locator('.stack-zone [data-played-back]')).toBeAttached({ timeout: 4000 })
    await expectAnimation(page, '.stack-zone .face-turn-in', 'faceTurnIn')
    await expect(page.locator('.stack-zone .rc')).toBeVisible()
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:fizzle runs fizzleSmoke', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:fizzle')
    await expectAnimation(page, '.fx-fizzle', 'fizzleSmoke')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:designation-monstrous runs designationGlow and designationSwell', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:designation-monstrous')
    await expectAnimation(page, '.designation-badge.designation-gained--monstrous', 'designationGlow')
    await expectAnimation(page, '.card-slot.fx-designation-swell', 'designationSwell')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:designation-suspected runs designationJolt', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:designation-suspected')
    await expectAnimation(page, '.designation-badge.designation-gained--suspected', 'designationJolt')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:designation-classlevel runs designationGlow', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:designation-classlevel')
    await expectAnimation(page, '.designation-badge.designation-gained--classlevel', 'designationGlow')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:designation-casesolved runs designationGlow', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:designation-casesolved')
    await expectAnimation(page, '.designation-badge.designation-gained--casesolved', 'designationGlow')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:scry runs peekLift with two cards', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:scry')
    await expectAnimation(page, '[data-testid="fx-library-peek"] .peek-lift', 'peekLift')
    await expect(page.locator('[data-testid="fx-library-peek"]')).toHaveAttribute('data-count', '2')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:surveil-opp shows the opponent library peek with three cards', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:surveil-opp')
    await expect(page.locator('[data-testid="fx-library-peek"]')).toHaveAttribute('data-count', '3')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:pay-paid runs payPaid', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:pay-paid')
    await expectAnimation(page, '.player-info-bar.fx-paid', 'payPaid')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:pay-declined-opp runs payDeclined', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:pay-declined-opp')
    await expectAnimation(page, '.player-info-bar.fx-declined', 'payDeclined')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:chosen-card shows the Blue floater', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:chosen-card')
    await expect(page.locator('.fx-floater', { hasText: 'Blue' }).first()).toBeVisible({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:behold runs beholdLift', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:behold')
    await expectAnimation(page, '.card-slot.fx-behold', 'beholdLift')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:dungeon-complete runs plaqueDungeonComplete', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:dungeon-complete')
    await expectAnimation(page, '[data-plaque="dungeon"].fx-dungeon-complete', 'plaqueDungeonComplete')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:goad runs goadPulse', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:goad')
    await expectAnimation(page, '.card-icon.icon-gained--goad', 'goadPulse')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:player-conceded shows the conceded overlay without eliminated', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:player-conceded')
    await expect(page.locator('[data-testid="fx-conceded"]')).toBeAttached({ timeout: 4000 })
    await expect(page.locator('[data-testid="fx-eliminated"]')).toHaveCount(0)
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:player-eliminated shows the eliminated overlay', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:player-eliminated')
    await expect(page.locator('[data-testid="fx-eliminated"]')).toBeAttached({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:seat-focus-pulse pulses the shrunk seat strip once', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:seat-focus-pulse')
    await expectAnimation(page, '.seat-strip-pulse', 'seatStripPulse')
    expect(pageErrors).toEqual([])
  })

  test('FX-12, BRD-8: anim:spotlight-copy-pulse pulses the copy once', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:spotlight-copy-pulse')
    await expectAnimation(page, '.spotlight-copy-pulse', 'spotlightCopyPulse')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:keyword-auras runs one looping aura per keyword', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:keyword-auras')
    await expectAnimation(page, '.kw-aura--indestructible', 'kwAuraIndestructible')
    await expectAnimation(page, '.kw-aura--hexproof', 'kwAuraHexproof')
    await expectAnimation(page, '.kw-aura--deathtouch', 'kwAuraDeathtouch')
    await expectAnimation(page, '.kw-aura--flying', 'kwAuraFlying')
    await expectAnimation(page, '.kw-aura--lifelink', 'kwAuraLifelink')
    await expectAnimation(page, '.kw-aura--trample', 'kwAuraTrample')
    await expectAnimation(page, '.kw-aura--haste', 'kwAuraHaste')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:keyword-gain pops the coin and flares the aura', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:keyword-gain')
    await expectAnimation(page, '.kw-coin.kw-gained', 'kwCoinGained')
    await expectAnimation(page, '.kw-aura-flare--flying', 'kwAuraFlare')
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:kw-first-strike flashes the first-strike slash', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:kw-first-strike')
    await expect(page.locator('[data-testid="fx-first-strike"]')).toBeAttached({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:kw-deathtouch shows the deathtouch kill', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:kw-deathtouch')
    await expect(page.locator('[data-testid="fx-deathtouch"]')).toBeAttached({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:kw-lifelink sends the lifelink motes', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:kw-lifelink')
    await expect(page.locator('[data-testid="fx-lifelink"]')).toBeAttached({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:kw-trample sends the overflow wave to the player', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:kw-trample')
    await expect(page.locator('[data-testid="fx-trample"]')).toBeAttached({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  test('FX-12: anim:kw-indestructible flashes the burst on the surviving creature', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await replayEntry(page, 'anim:kw-indestructible')
    await expect(page.locator('[data-testid="fx-indestructible"]')).toBeAttached({ timeout: 4000 })
    expect(pageErrors).toEqual([])
  })

  async function boardShake(page: Page, id: string): Promise<{ peak: number; last: number }> {
    await showEntry(page, id)
    await page.waitForTimeout(600)
    await freezeClock(page)
    await page.evaluate(() => {
      const w = window as unknown as { __shake: number[] }
      w.__shake = []
      const sample = () => {
        const board = document.querySelector('.board-shell')
        if (board) w.__shake.push(Math.abs(new DOMMatrix(getComputedStyle(board).transform).m41))
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.getByRole('button', { name: 'Replay' }).first().click()
    const shake = () => page.evaluate(() => (window as unknown as { __shake: number[] }).__shake)
    await drawFramesUntil(page, 'the board shakes', async () => Math.max(0, ...(await shake())) > 0)
    await drawFramesUntil(page, 'the board comes to rest', async () => Math.max(...(await shake()).slice(-20)) === 0)
    const samples = await shake()
    await page.clock.resume()
    return { peak: Math.max(...samples), last: samples.at(-1)! }
  }

  test('FX-17: a heavy hit shakes the board more than a light one, and both leave it at rest', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await installClock(page)
    await openGallery(page)
    const light = await boardShake(page, 'anim:hit-light')
    const heavy = await boardShake(page, 'anim:hit-heavy')
    expect(heavy.peak).toBeGreaterThan(2 * light.peak)
    expect([light.last, heavy.last]).toEqual([0, 0])
    expect(pageErrors).toEqual([])
  })

  /** Measured as the number is mounted: it lives 0.7 s, which a loaded machine can skip between two polls. */
  async function watchDamageNumber(page: Page) {
    await page.evaluate(() => {
      const w = window as unknown as { __number: unknown }
      w.__number = null
      new MutationObserver(() => {
        const number = document.querySelector<HTMLElement>('.damage-number')
        const canvas = document.querySelector<HTMLElement>('.vfx-canvas')
        const host = document.querySelector('.player-info-bar > span[hidden]')?.parentElement
        if (w.__number || !number || !canvas || !host) return
        number.style.pointerEvents = 'auto'
        canvas.style.pointerEvents = 'auto'
        const r = number.getBoundingClientRect()
        const h = host.getBoundingClientRect()
        const stack = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        w.__number = {
          text: number.textContent,
          above: stack.includes(number) && stack.indexOf(number) < stack.indexOf(canvas),
          inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
          offCentre: Math.round(Math.abs(r.left + r.width / 2 - (h.left + h.width / 2))),
        }
        canvas.style.pointerEvents = ''
      }).observe(document.body, { childList: true, subtree: true })
    })
    await page.getByRole('button', { name: 'Replay' }).first().click()
    const seen = await page.waitForFunction(() => (window as unknown as { __number: unknown }).__number, undefined, { timeout: 15_000 })
    return seen.jsonValue()
  }

  test('FX-17: the damage number is painted above the particles, on the player it hit', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await showEntry(page, 'anim:hit-heavy')
    await page.waitForTimeout(600)
    expect(await watchDamageNumber(page)).toEqual({ text: '-12', above: true, inside: true, offCentre: 0 })
    expect(pageErrors).toEqual([])
  })

  test('FX-17: the damage number stays on the player it hit at a larger interface size', async ({ page }) => {
    await openGallery(page)
    await showEntry(page, 'anim:hit-heavy')
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+=')
    await expect.poll(() => page.evaluate(() => Number(document.documentElement.style.getPropertyValue('zoom')))).toBeGreaterThan(1.2)
    await page.waitForTimeout(600)
    expect(await watchDamageNumber(page)).toEqual({ text: '-12', above: true, inside: true, offCentre: 0 })
  })

  for (const [entry, pile] of [['anim:destroy', '.pile-card--graveyard'], ['anim:death-burn', '.pile-card--graveyard'], ['anim:death-wither', '.pile-card--graveyard'], ['anim:exile', '.pile-card--exile']] as const) {
    test(`FX-19: ${entry} breaks the card, leaves no copy behind and reaches the pile`, async ({ page }) => {
      const pageErrors = trackPageErrors(page)
      await openGallery(page)
      await showEntry(page, entry)
      await page.evaluate(() => {
        const seen = { broken: 0, copies: 0, inked: 0, clear: 0 }
        ;(window as unknown as { __seen: typeof seen }).__seen = seen
        const canvas = document.querySelector<HTMLCanvasElement>('.vfx-canvas')!
        const small = document.createElement('canvas')
        small.width = 150
        small.height = 90
        const ctx = small.getContext('2d', { willReadFrequently: true })!
        const watch = () => {
          const flight = document.querySelector('.flight-broken')
          if (flight) seen.broken++
          if (flight?.querySelector('img, .rc')) seen.copies++
          ctx.clearRect(0, 0, 150, 90)
          ctx.drawImage(canvas, 0, 0, 150, 90)
          const inked = ctx.getImageData(0, 0, 150, 90).data.some((v) => v > 0)
          if (flight && inked) seen.inked++
          seen.clear = inked || flight ? 0 : seen.clear + 1
          requestAnimationFrame(watch)
        }
        requestAnimationFrame(watch)
      })
      const seen = () => page.evaluate(() => (window as unknown as { __seen: Record<'broken' | 'copies' | 'inked' | 'clear', number> }).__seen)
      await page.getByRole('button', { name: 'Replay', exact: true }).click()
      await expect.poll(async () => (await seen()).inked, { timeout: 5000 }).toBeGreaterThan(0)
      await expect.poll(async () => (await seen()).clear, { timeout: 5000 }).toBeGreaterThan(0)
      expect((await seen()).copies).toBe(0)
      await expect(page.locator('.card-dissolve-ghost, .flying-card-item')).toHaveCount(0)
      await expect(page.locator(`${pile} [data-card-id]`).first()).toBeVisible()
      expect(pageErrors).toEqual([])
    })
  }

  test('FX-20: a mythic legend shows itself in the centre and lands without a gap, and only the first time', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await showEntry(page, 'anim:mythic-legend-enter')
    await page.evaluate(() => {
      const seen = { name: '', nameInside: true, tallest: 0, gap: 0, halo: false, dark: 0 }
      ;(window as unknown as { __seen: typeof seen }).__seen = seen
      const canvas = document.querySelector<HTMLCanvasElement>('.vfx-canvas')!
      let landed = false
      const watch = () => {
        const clone = document.querySelector<HTMLElement>('.flight-grand')
        const name = document.querySelector<HTMLElement>('.entrance-name')
        const slot = document.querySelector<HTMLElement>('.creatures-band [data-card-id="gallery-grand-card"]')
        if (document.querySelector('.stack-halo')) seen.halo = true
        if (clone) seen.tallest = Math.max(seen.tallest, clone.getBoundingClientRect().height)
        if (name) {
          const r = name.getBoundingClientRect()
          seen.name = name.textContent ?? ''
          if (r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) seen.nameInside = false
          seen.dark = Math.max(seen.dark, canvas.getContext('2d')!.getImageData(4, canvas.height - 4, 1, 1).data[3]!)
        }
        if (slot?.classList.contains('flight-land')) landed = true
        if (landed && slot) {
          const shown = Math.max(Number(getComputedStyle(slot).opacity), clone ? Number(getComputedStyle(clone).opacity) : 0)
          if (shown < 0.9) seen.gap++
        }
        requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
    })
    const seen = () => page.evaluate(() => (window as unknown as { __seen: { name: string; nameInside: boolean; tallest: number; gap: number; halo: boolean; dark: number } }).__seen)
    await page.getByRole('button', { name: 'Replay', exact: true }).click()
    await expect.poll(async () => (await seen()).name, { timeout: 8000 }).toBe('Omnath')
    await expect(page.locator('.flying-card-item')).toHaveCount(0, { timeout: 8000 })
    await expect(page.locator('.creatures-band [data-card-id="gallery-grand-card"]')).toBeVisible()
    const result = await seen()
    expect(result).toMatchObject({ nameInside: true, gap: 0, halo: true })
    expect(result.dark).toBeGreaterThan(90)
    expect(result.tallest).toBeGreaterThan((page.viewportSize()?.height ?? 720) * 0.5)
    await expect.poll(() => page.evaluate(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('.vfx-canvas')!
      return canvas.getContext('2d')!.getImageData(4, canvas.height - 4, 1, 1).data[3]
    }), { timeout: 5000 }).toBe(0)

    await showEntry(page, 'anim:legend-again')
    await page.evaluate(() => {
      const w = window as unknown as { __grand: Set<string>; __entries: Set<string> }
      w.__grand = new Set()
      w.__entries = new Set()
      const watch = () => {
        for (const el of document.querySelectorAll<HTMLElement>('.flying-card-item.flight-enter')) {
          w.__entries.add(el.dataset.flightId!)
          if (el.classList.contains('flight-grand')) w.__grand.add(el.dataset.flightId!)
        }
        requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
    })
    await page.getByRole('button', { name: 'Replay', exact: true }).click()
    const entries = () => page.evaluate(() => {
      const w = window as unknown as { __grand: Set<string>; __entries: Set<string> }
      return [w.__entries.size, w.__grand.size]
    })
    await expect.poll(entries, { timeout: 15000 }).toEqual([2, 1])
    expect(pageErrors).toEqual([])
  })

  test('FX-20: the card holds in the centre at a larger interface size too', async ({ page }) => {
    await openGallery(page)
    await showEntry(page, 'anim:legend-enter')
    for (let i = 0; i < 3; i++) await page.keyboard.press('Control+=')
    await expect.poll(() => page.evaluate(() => Number(document.documentElement.style.getPropertyValue('zoom')))).toBeGreaterThan(1.2)
    await page.evaluate(() => {
      const w = window as unknown as { __off: number }
      w.__off = Infinity
      const watch = () => {
        const r = document.querySelector('.flight-grand')?.getBoundingClientRect()
        if (r && r.height > window.innerHeight * 0.5) w.__off = Math.min(w.__off, Math.abs(r.left + r.width / 2 - window.innerWidth / 2))
        requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
    })
    await page.getByRole('button', { name: 'Replay', exact: true }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { __off: number }).__off), { timeout: 8000 }).toBeLessThan(3)
  })

  /** The strongest colour the canvas shows over the target, watched frame by frame while the spell plays. */
  async function castAndWatch(page: Page, identity: string) {
    await page.evaluate(() => {
      const w = window as unknown as { __light: number[]; __ink: number }
      w.__light = [0, 0, 0]
      const canvas = document.querySelector<HTMLCanvasElement>('.vfx-canvas')!
      const r = document.querySelector('[data-fx-to]')!.getBoundingClientRect()
      const k = canvas.width / window.innerWidth
      const sample = () => {
        const { data } = canvas.getContext('2d')!.getImageData(r.left * k, r.top * k, r.width * k, r.height * k)
        const sum = [0, 0, 0]
        w.__ink = 0
        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3]!
          w.__ink += alpha
          for (let c = 0; c < 3; c++) sum[c]! += (data[i + c]! * alpha) / 255
        }
        if (sum[0]! + sum[1]! + sum[2]! > w.__light[0]! + w.__light[1]! + w.__light[2]!) w.__light = sum
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    await page.locator(`[data-identity="${identity}"]`).click()
    const read = () => page.evaluate(() => {
      const { __light, __ink } = window as unknown as { __light: number[]; __ink: number }
      return { light: __light, ink: __ink }
    })
    await expect.poll(async () => (await read()).ink, { timeout: 5000 }).toBeGreaterThan(0)
    await expect.poll(async () => (await read()).ink, { timeout: 5000 }).toBe(0)
    return (await read()).light
  }

  test('FX-12, FX-18: a red and a blue spell paint their own colour on the target and leave it clear', async ({ page }) => {
    const pageErrors = trackPageErrors(page)
    await openGallery(page)
    await showEntry(page, 'anim:spell-colours')
    await expect(page.locator('[data-identity]')).toHaveCount(32)
    const red = await castAndWatch(page, 'R')
    expect(red[0]).toBeGreaterThan(1.3 * red[2]!)
    await showEntry(page, 'anim:projectile')
    await showEntry(page, 'anim:spell-colours')
    const blue = await castAndWatch(page, 'U')
    expect(blue[2]).toBeGreaterThan(1.3 * blue[0]!)
    expect(pageErrors).toEqual([])
  })
})

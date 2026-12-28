/**
 * P3 — galería de estados (`#/gallery`, solo dev).
 *
 * Siempre: recorre TODAS las entradas y exige que cada una monte sin errores de
 * página (el número lo fija el builder; hoy 160+).
 *
 * Regresión visual (`E2E_VISUAL=1`): compara una selección representativa con
 * `toHaveScreenshot` (animaciones desactivadas, red externa bloqueada para que
 * los placeholders de carta sean deterministas). Los baselines son por
 * plataforma: se generan en local con `E2E_VISUAL=1 npx playwright test
 * gallery.spec.ts --update-snapshots`; en CI quedan opt-in.
 */
import { test, expect, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const HIDE_ARROWS_CSS = fileURLToPath(new URL('./gallery-visual.css', import.meta.url))

const VISUAL = process.env.E2E_VISUAL === '1'

// `E2E_VISUAL_ENTRIES=prompt:trigger-order,...` regenera/verifica solo esas
// entradas (p. ej. tras cambiar un diálogo) sin reescribir toda la matriz.
const VISUAL_ENTRIES_ALL = [
  'frame:mutate',
  'frame:combat',
  'frame:xcosts',
  'frame:block',
  'prompt:target',
  'prompt:mana',
  'prompt:combat-attack',
  'prompt:card-grid',
  'prompt:mulligan',
  'prompt:trigger-order',
  'prompt:voting',
  'screen:login',
  'screen:lobby-empty',
  'screen:lobby-overflow',
  'screen:decks',
  'screen:draft',
  'screen:draft-piles',
  'screen:draft-waiting',
  'screen:construct',
  'screen:construct-overflow',
  'screen:tournament-inprogress',
  'screen:tournament-finished',
  'screen:tournament-loading',
  'screen:tournament-error',
  'screen:tournament-empty',
  'screen:tournament-waiting',
  'screen:tournament-elimination',
  'screen:tournament-elimination-finished',
  'screen:tournament-panel',
  'screen:draft-stalled',
  'screen:setup',
  'screen:login-connecting',
  'screen:login-error',
  'screen:lobby-error',
  'screen:wizard',
  'screen:staging-player',
  'screen:staging-pod',
  'screen:staging-spectator',
  'screen:gameend-game',
  'screen:gameend-match',
  'screen:settings',
  'screen:about',
  'screen:help',
  'board:table-4',
  'board:arena-4',
  'board:table-commander',
  'game:hand-15',
  'game:long-names',
  'global:lang-lobby-ru',
  'global:lang-game-ja',
  'global:zoom-lobby-125',
  'global:reconnecting',
]

const VISUAL_ENTRIES = process.env.E2E_VISUAL_ENTRIES
  ? process.env.E2E_VISUAL_ENTRIES.split(',').map((id) => id.trim()).filter(Boolean)
  : VISUAL_ENTRIES_ALL

async function openGallery(page: Page) {
  await page.addInitScript(() => localStorage.clear())
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort())
  // Movimiento reducido a nivel de página: `test.use({ reducedMotion })` no
  // llega a aplicarse en este setup (verificado: matchMedia da false), y sin
  // esto las flechas conservan trazo discontinuo animado cuya fase no es
  // reproducible entre sesiones (WebKit no la congela ni con
  // `animations:'disabled'`). Con `emulateMedia` el CSS de producto
  // (`@media (prefers-reduced-motion: reduce)`) apaga pulsos/glows y deja los
  // trazos sólidos → capturas deterministas.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#/gallery')
  // Arranque en frío: el primer `/#/gallery` de cada worker compila el builder
  // de la galería en Vite, y con varios bloques a la vez 5 s no bastan.
  await expect(page.locator('[data-gallery]')).toBeVisible({ timeout: 30_000 })
  // Wait for the fonts before mounting entries: the layout measurements (the
  // board layout solver, cards) must use final metrics, not the fallback ones.
  await page.evaluate(() => document.fonts.ready)
}

async function entryIds(page: Page): Promise<string[]> {
  return page
    .locator('[data-gallery-entry]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-gallery-entry') ?? '').filter(Boolean))
}

async function showEntry(page: Page, id: string) {
  const button = page.locator(`[data-gallery-entry="${id}"]`)
  await expect(button, `falta la entrada ${id}`).toHaveCount(1)
  await button.click()
  await expect(page.locator(`[data-gallery-stage="${id}"]`)).toBeAttached({ timeout: 10_000 })
  // Fuentes tras montar la entrada: las pantallas del juego piden tipografías
  // nuevas al aparecer y un swap tardío cambia métricas a mitad de captura.
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(250)
  // CombatArrowsOverlay measures its rects once on mount and only recomputes
  // when the board (or the window) changes size. The first measurement can
  // land before the board layout settles, and some sessions then get one more
  // ResizeObserver tick than others: the arrow geometry differed between
  // sessions by up to 9 px (WebKit exposed it). Taking the same recompute path
  // the app takes on a resize leaves the state settled and reproducible.
  await page.evaluate(() => window.dispatchEvent(new Event('resize')))
  await page.waitForTimeout(150)
}

/**
 * Text on the page, seen or said by a screen reader, that still carries a marker or an object id of the engine.
 * The gallery's own list is left out: its notes name the markers on purpose, and players never see it.
 */
async function serverNotation(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const raw = /ICON_[A-Z]|\[[0-9a-f]{3}\]|hintstart/
    const ownList = '.gallery-sidebar, .gallery-mini'
    const texts: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement?.closest(ownList)) texts.push(walker.currentNode.textContent ?? '')
    }
    for (const el of document.querySelectorAll('[title], [aria-label], [alt]')) {
      if (el.closest(ownList)) continue
      for (const name of ['title', 'aria-label', 'alt']) texts.push(el.getAttribute(name) ?? '')
    }
    return texts.filter((text) => raw.test(text)).map((text) => text.trim().slice(0, 120))
  })
}

const GALLERY_MOUNT_CHUNKS = 12

test.describe('galería de estados (P3)', () => {
  // Las entradas salen del DOM (el builder las genera en runtime), así que no
  // se conocen al cargar el spec: cada bloque abre la galería y monta las
  // entradas de su rebanada (índice módulo N). Cualquier entrada nueva cae en
  // algún bloque; el total sigue siendo el de la galería, y los bloques se
  // reparten entre workers en vez de ir todos en un único test.
  for (let block = 0; block < GALLERY_MOUNT_CHUNKS; block++) {
    test(`CRD-20: every entry mounts with no page error and no server notation (block ${block + 1}/${GALLERY_MOUNT_CHUNKS})`, async ({ page }) => {
      const pageErrors: string[] = []
      const leaks: string[] = []
      page.on('pageerror', (error) => pageErrors.push(String(error)))

      await openGallery(page)
      const ids = await entryIds(page)
      expect(ids.length).toBeGreaterThan(40)

      for (const id of ids.filter((_, index) => index % GALLERY_MOUNT_CHUNKS === block)) {
        await showEntry(page, id)
        leaks.push(...(await serverNotation(page)).map((text) => `${id}: ${text}`))
      }

      expect(pageErrors).toEqual([])
      expect(leaks).toEqual([])
    })
  }

  test('the state list folds away so the stage gets the full width, keeps Replay at hand and is remembered', async ({ page }) => {
    await openGallery(page)
    await showEntry(page, 'anim:spotlight-copy-pulse')
    const stage = page.locator('.gallery-stage')
    const narrow = (await stage.boundingBox())!.width
    await page.locator('[data-gallery-collapse]').click()
    await expect(page.locator('.gallery-sidebar')).toBeHidden()
    await expect.poll(async () => (await stage.boundingBox())!.width).toBeGreaterThan(narrow + 200)
    await expect(page.locator('[data-gallery-mini] [data-gallery-action]')).toBeVisible()
    const remembered = () => page.evaluate(() => localStorage.getItem('mage-web-gallery-collapsed'))
    expect(await remembered()).toBe('1')
    await page.locator('[data-gallery-expand]').click()
    await expect(page.locator('.gallery-sidebar')).toBeVisible()
    await expect(page.locator('[data-gallery-mini]')).toHaveCount(0)
    expect(await remembered()).toBe('0')
  })

  test('el ASK de Slicer sanea {this} con el nombre de la fuente', async ({ page }) => {
    await openGallery(page)
    await showEntry(page, 'prompt:ask-slicer')

    const dialog = page.locator('.ask-prompt-bar')
    await expect(dialog).toBeVisible()
    await expect(dialog).not.toContainText('{this}')
    // PRM-18: the question is read across the board, and a message that is the ability's whole text
    // becomes a question about its source (the text itself is on the stack).
    const order = page.getByTestId('board-order')
    await expect(order).toContainText('Slicer, Hired Muscle')
    await expect(order).not.toContainText('{this}')
    await expect(dialog).not.toContainText('upkeep')
  })

  test('PRM-23: the board marks the permanent the ask comes from', async ({ page }) => {
    await openGallery(page)
    await showEntry(page, 'prompt:ask-slicer')

    await expect(page.locator('.ask-prompt-bar')).toBeVisible()
    const marked = page.locator('.card-slot[data-prompt-source]')
    await expect(marked).toHaveCount(1)
    await expect(marked).toHaveAttribute('data-card-name', /Slicer, Hired Muscle/)
    await expect(marked.getByTestId('prompt-source')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('prompt-source.png') })
  })

  test('los visores revelados se pintan por encima de la galería', async ({ page }) => {
    await openGallery(page)
    await showEntry(page, 'frame:opponent-reveal')

    // BRD-66: the reveal is a corner notice first; it too must sit above the gallery.
    const notice = page.getByTestId('reveal-toast')
    await expect(notice).toBeVisible()
    const noticeOnTop = await notice.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return hit === el || el.contains(hit)
    })
    expect(noticeOnTop).toBe(true)
    await notice.locator('.reveal-toast-expand').click()

    const overlay = page.locator('.pile-overlay')
    await expect(overlay).toBeVisible()
    await expect(overlay).toContainText('Aether Vial')
    // `toBeVisible` no detecta oclusión: el portal quedaba bajo la galería
    // (z-index 100 vs 500) y la aserción de visibilidad pasaba igual.
    const topmost = await overlay.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + 10)
      return hit === el || el.contains(hit)
    })
    expect(topmost).toBe(true)
  })

  test('el wizard de crear mesa no se recorta (el panel cabe en el viewport)', async ({ page }) => {
    await openGallery(page)

    // Regresión de issue #12: con la clase legacy `.overlay` ganándole por orden
    // de import a `.dlg-backdrop`, el `align-items: center` anulaba el
    // `place-items: safe center` y el panel se recortaba sin scroll posible;
    // además `.create-table-body` era un segundo scroller con `max-height: 52vh`.
    // Ahora el panel es el único eje de scroll y el fondo es el respaldo.
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 900, height: 700 },
      { width: 1366, height: 768 },
    ]) {
      await page.setViewportSize(viewport)
      await showEntry(page, 'screen:wizard')

      const metrics = await page.evaluate(() => {
        const panel = document.querySelector('.dlg-panel') as HTMLElement | null
        const backdrop = document.querySelector('.dlg-backdrop') as HTMLElement | null
        const body = document.querySelector('.create-table-body') as HTMLElement | null
        if (!panel || !backdrop || !body) return null
        const rect = panel.getBoundingClientRect()
        const steps = [...document.querySelectorAll('.wizard-step')] as HTMLElement[]
        return {
          top: rect.top,
          bottom: rect.bottom,
          viewportHeight: window.innerHeight,
          backdropAlign: getComputedStyle(backdrop).alignItems,
          bodyOverflowY: getComputedStyle(body).overflowY,
          submitBottom: (() => {
            const btn = document.querySelector('.create-submit-btn') as HTMLElement | null
            if (!btn) return null
            return Math.round(btn.getBoundingClientRect().bottom)
          })(),
          stepperTop: (() => {
            const nav = document.querySelector('[aria-label*="Pasos"], [aria-label*="steps"], [aria-label*="Creation"]') as HTMLElement | null
            return nav ? Math.round(nav.getBoundingClientRect().top) : null
          })(),
          stepWidths: steps.map((s) => Math.round(s.getBoundingClientRect().width)),
        }
      })

      expect(metrics, `el wizard no montó el panel`).not.toBeNull()
      const m = metrics!
      // El panel completo dentro del viewport: el complaint era "no puedo ver
      // todo el menú a la vez".
      expect(m.top).toBeGreaterThanOrEqual(0)
      expect(m.bottom).toBeLessThanOrEqual(m.viewportHeight + 1)
      // El fondo conserva el `safe center` (si `.overlay` vuelve, esto falla).
      expect(m.backdropAlign).toBe('safe center')
      // El scroll vive en el cuerpo del paso, para que el stepper y el botón
      // Crear Mesa sigan a mano sin desplazar el panel entero.
      expect(m.bodyOverflowY).toBe('auto')
      // Pasos del wizard de igual anchura: si una etiqueta larga ensancha un
      // paso, el conector (positionado en %) se desalinea.
      expect(new Set(m.stepWidths).size).toBe(1)
      // El botón Crear Mesa queda dentro del viewport sin desplazar el panel.
      if (m.submitBottom !== null) {
        expect(m.submitBottom).toBeLessThanOrEqual(m.viewportHeight + 1)
      }
    }
  })

  test('regresión visual de la selección representativa', async ({ page }) => {
    test.skip(!VISUAL, 'E2E_VISUAL=1 requerido (baselines por plataforma)')
    await openGallery(page)
    const viewport = page.viewportSize() ?? { width: 0, height: 0 }

    for (const id of VISUAL_ENTRIES) {
      await showEntry(page, id)
      const name = `${id.replace(/[^a-z0-9]+/gi, '-')}-${viewport.width}x${viewport.height}.png`
      await expect(page.locator('.gallery-stage')).toHaveScreenshot(name, {
        animations: 'disabled',
        caret: 'hide',
        // El rasterizado de los trazos discontinuos y marcadores SVG de las
        // flechas cambia de una sesión a otra (medido 452–3 504 px en
        // `board:arena-4` a 2560, con jitter estable dentro de cada sesión), así
        // que la capa se oculta (no se enmascara: `.combat-arrows-overlay` mide
        // el tablero entero y un `mask` lo dejaba todo magenta). Su geometría la
        // cubren los e2e de combate.
        // 1200 px restantes absorben el AA del resto del stage (~0,05 %) y
        // siguen fallando ante regresiones reales de layout (decenas de miles).
        stylePath: HIDE_ARROWS_CSS,
        maxDiffPixels: 1200,
      })
    }
  })
})


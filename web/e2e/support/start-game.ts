/**
 * Setup modular de partida para los E2E. `startGame` encapsula TODO el flujo
 * repetido en cada spec: captura de frames/pageerrors, login (con reintento del
 * switch de sesión del proxy), mesa humana vs Sim determinista, arranque y
 * helper WS. Cada test crea SU PROPIA partida (independencia total).
 */

import { expect, type Locator, type Page } from '@playwright/test'
import { cleanupUser, registerHelper } from '../cleanup'
import { HumanHelper } from '../wshelper'
import { captureFrame, parsedLen } from './frames'
import { FAKE_MODE } from '../dual'
import { getFakePort } from './fake-port'

export const MAX_FRAMES = 500

export interface CaptureBuffers {
  frames: Array<Record<string, unknown> | null>
  sent: Array<Record<string, unknown> | null>
  pageErrors: Error[]
}

export function installCapture(page: Page, buffers: CaptureBuffers, maxFrames = MAX_FRAMES): void {
  ;(page as unknown as { __frames: Array<Record<string, unknown> | null> }).__frames = buffers.frames
  ;(page as unknown as { __sent: Array<Record<string, unknown> | null> }).__sent = buffers.sent
  page.on('pageerror', (err) => buffers.pageErrors.push(err))
  page.on('websocket', (ws) => {
    // con auto-pase los turnos vuelan y los frames se acumulan sin límite
    // (OOM: ~4GB en un minuto); se guardan solo los últimos MAX_FRAMES, ya
    // parseados (re-parsear en cada poll también agotaba el heap)
    ws.on('framereceived', (e) => {
      let frame: Record<string, unknown> | null = null
      try {
        frame = JSON.parse(String(e.payload)) as Record<string, unknown>
        frame.__t = Date.now()
      } catch {
        frame = null
      }
      captureFrame(buffers.frames, frame, maxFrames)
    })
    ws.on('framesent', (e) => {
      try {
        const f = JSON.parse(String(e.payload)) as Record<string, unknown>
        f.__t = Date.now()
        buffers.sent.push(f)
      } catch {
        buffers.sent.push(null)
      }
      if (buffers.sent.length > maxFrames) buffers.sent.splice(0, buffers.sent.length - maxFrames)
    })
  })
}

export interface LoginOptions {
  /** Reintentar "Conectar" si el lobby no aparece (switch de sesión del proxy). */
  retryLobby?: boolean
  /** CSS selector of the screen the session lands on instead of the lobby
   *  (e.g. a scenario that starts a draft right after connect: the lobby heading
   *  can be replaced before it ever becomes visible on a slow runner). */
  landsOn?: string
}

export async function dismissSetupWizard(page: Page): Promise<void> {
  const wizard = page.getByTestId('setup-wizard')
  // El wizard se auto-abre en contextos frescos: esperar a que React monte
  // (si ya estaba hecho no hay wizard y es no-op).
  await wizard.waitFor({ state: 'attached', timeout: 15_000 }).catch(() => {})
  if (await wizard.isVisible().catch(() => false)) {
    await page.getByTestId('setup-skip').click()
    await expect(wizard).toBeHidden({ timeout: 5_000 })
  }
}

/** Opens Settings from the ⋯ menu of a running game: it starts on the Gameplay section. */
export async function openGameSettings(page: Page): Promise<Locator> {
  await page.getByTestId('game-menu-btn').click()
  await page.getByTestId('game-menu-settings').click()
  const gameplay = page.getByTestId('settings-section-gameplay')
  await expect(gameplay).toBeVisible()
  return gameplay
}

/**
 * SET-15 starts a player who has set nothing on the Simple preset: smart stops on, no stop of
 * their own. The game specs drive priority themselves and the web's auto-pass competes with their
 * launch windows, so a session opened through `login` runs on the stops this suite has always
 * used. A spec about the defaults seeds nothing and reads them as a new player would.
 */
async function seedSuiteStops(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const steps = ['upkeep', 'draw', 'main1', 'beginCombat', 'endCombat', 'main2', 'endStep']
    const row = () => Object.fromEntries(steps.map((key) => [key, true]))
    // Only what this session has not set: a spec that seeds its own stops, or one that changed
    // them and reloads, keeps its own, here and on every later navigation.
    const seed = (key: string, value: string) => {
      if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value)
    }
    try {
      seed('mage-web-smart-stops', 'false')
      seed('mage-web-phase-stops', JSON.stringify({ yourTurn: row(), opponentTurn: row() }))
    } catch {}
  })
}

export async function login(page: Page, username: string, opts: LoginOptions = {}): Promise<void> {
  await seedSuiteStops(page)
  await page.goto(`/?proxyPort=${FAKE_MODE ? getFakePort() : 8787}`)
  await dismissSetupWizard(page)
  await page.getByTestId('login-server-current').click()
  await page.getByTestId('login-preset-custom').click()
  // en fake el FixtureServer ignora el target, pero fijar localhost evita que
  // una regresión de enrutado lance los tests contra el XMage real (beta)
  await page.getByTestId('login-server-host').fill(process.env.E2E_SERVER_HOST || (FAKE_MODE ? 'localhost' : 'beta.xmage.today'))
  await page.getByTestId('login-port').fill(process.env.E2E_SERVER_PORT || '17171')
  await page.getByTestId('login-proxy').locator('summary').click()
  await page.getByTestId('login-proxy-host').fill('localhost')
  await page.getByLabel(/Nombre de usuario|Usuario|Username/i).fill(username)
  // The official server has no password field (LBY-3): filling it blindly would use up the test's timeout.
  const password = page.getByLabel(/Contraseña|Password/i)
  if (await password.isVisible()) await password.fill('x')
  const lobby = opts.landsOn
    ? page.getByRole('heading', { name: /Lobby|XMage Nexus/i }).or(page.locator(opts.landsOn)).first()
    : page.getByRole('heading', { name: /Lobby|XMage Nexus/i })
  const connect = page.getByRole('button', { name: /Conectar|Connect/i })
  await connect.click()
  if (opts.retryLobby) {
    // el switch de sesión del proxy tras un usuario anterior puede tardar o fallar
    // transitoriamente; el connect es idempotente, así que reintentar es seguro
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await expect(lobby).toBeVisible({ timeout: 15_000 })
        return
      } catch {
        await connect.click()
      }
    }
  }
  await expect(lobby).toBeVisible({ timeout: 20_000 })
}

export interface CreateTableOptions {
  tableName?: string
  /** Mazo del humano ('Mage Web advanced', 'Mage Web lands', ...). */
  deck?: string
  /** Mazo del asiento bot. En real rellena la plaza con la IA nativa del
   *  servidor (Mad); en fake lo ignora el FixtureServer (el oponente va
   *  guionizado por el escenario). */
  simDeck?: string
  /** Formato (Deck Type) p.ej. 'Constructed - Pioneer'. Por defecto el del diálogo. */
  deckType?: string
  skipShuffle?: boolean
  skipStartingPlayer?: boolean
  /** Rellenar la plaza del bot: en real, IA Mad nativa del servidor (el bot
   *  SIM del proxy es dev-only y ya no se puede elegir desde el cliente). */
  sim?: boolean
  /** Match best-of-N: victorias necesarias (1 = un solo game). */
  winsNeeded?: number
}

/** Selecciona un mazo por nombre en los selects del wizard: las option ahora
 *  llevan como value la referencia estable (id) y el nombre en la etiqueta. */
/** Format fields open the gallery: open the trigger and double-click the tile or mode chip whose value is `option`. */
export async function pickFormatOption(page: Page, field: 'format-game-type' | 'format-deck-type', option: string): Promise<void> {
  await page.getByTestId(field).click()
  await page.locator(`.fg-body [data-value="${option}"]`).dblclick()
}

async function selectDeckCard(carousel: Locator, deckName: string): Promise<void> {
  const card = carousel.getByRole('radio', { name: deckName })
  if (await card.count() === 0) throw new Error(`No encuentro el mazo "${deckName}" en el carrusel del wizard`)
  await card.click()
}

/** Opens the create-table wizard from the lobby's "Create" menu (a match or a tournament). */
export async function openCreateDialog(page: Page, kind: 'match' | 'tourney' = 'match'): Promise<void> {
  await page.getByTestId('create-menu').click()
  await page.getByRole('button', { name: kind === 'match' ? /Nueva mesa|New table/i : /Nuevo torneo|New tournament/i }).click()
}

export async function createTable(page: Page, tableName: string, opts: CreateTableOptions = {}): Promise<void> {
  await openCreateDialog(page)
  await expect(page.getByRole('heading', { name: /Nueva mesa|Crear Mesa/i })).toBeVisible()
  await page.getByLabel(/Nombre/i).fill(tableName)

  if (opts.winsNeeded && opts.winsNeeded > 1) {
    if (opts.winsNeeded === 2) {
      await page.getByRole('tab', { name: /^Bo3/i }).click()
    } else if (opts.winsNeeded === 3) {
      await page.getByRole('tab', { name: /^Bo5/i }).click()
    }
  }

    if (opts.deckType) {
      await pickFormatOption(page, 'format-deck-type', opts.deckType)
    }
    if (opts.deck || opts.simDeck || !FAKE_MODE) {
      // paso del wizard (rediseño 2026-09): "🤖 Multijugador" (scope al
      // wizard-step: la tarjeta de modo "Commander / Multijugador" también matchea)
      await page.locator('button.wizard-step', { hasText: /Multijugador/i }).click()
      if (opts.deck) {
        await selectDeckCard(page.getByRole('radiogroup', { name: /Mazo activo|Active deck/i }), opts.deck)
      }
      if (!FAKE_MODE) {
        // El bot SIM del proxy es dev-only y el cliente ya no lo ofrece: los
        // specs de backend real optan por la IA Mad nativa del servidor (la
        // misma fuente que self-test/human-test usan por WS directo).
        const firstOpponent = page.getByTestId('seat-node-1')
        if (await firstOpponent.isVisible().catch(() => false)) {
          await firstOpponent.click()
          await page.getByRole('radio', { name: /Mad/ }).click()
          if (opts.simDeck) {
            await selectDeckCard(page.getByRole('radiogroup', { name: /Mazo plaza 2|Seat 2 deck/i }), opts.simDeck)
          }
        }
      }
    }

  if ((opts.skipShuffle ?? true) || (opts.skipStartingPlayer ?? true)) {
    // paso del wizard: "🛠️ Dev" (antes "Ajustes / Dev")
    await page.getByRole('button', { name: /Dev/i }).click()
    if (opts.skipShuffle ?? true) {
      const shuffle = page.getByRole('checkbox', { name: /No barajar el mazo inicial/i })
      if (!(await shuffle.isChecked())) await shuffle.check()
    }
    if (opts.skipStartingPlayer ?? true) {
      const starting = page.getByRole('checkbox', { name: /Sin sorteo de jugador inicial/i })
      if (!(await starting.isChecked())) await starting.check()
    }
  }

  // selector específico del submit del diálogo: el empty-state del lobby también
  // tiene un botón "Crear Mesa" cuando el server no tiene ninguna
  const submit = page.locator('.create-submit-btn')
  await submit.click()
}

/** Si el salto automático a la sala de espera (JOINED_TABLE) está activo, vuelve al lobby. */
export async function dismissStaging(page: Page): Promise<void> {
  const back = page.getByTestId('staging-back')
  if (await back.isVisible().catch(() => false)) {
    await back.click()
    await expect(back).toBeHidden({ timeout: 5_000 }).catch(() => {})
  }
}

/** ¿Botón de arranque de staging visible Y habilitado? (OJO: `isEnabled()`
 *  espera hasta el timeout por defecto; aquí se acota explícito para usarlo
 *  como sonda dentro de polls.) */
export async function stagingStartReady(page: Page, timeoutMs = 1_000): Promise<boolean> {
  try {
    await expect(page.getByTestId('staging-start')).toBeEnabled({ timeout: timeoutMs })
    return true
  } catch {
    return false
  }
}

/** Espera a que la mesa del usuario esté lista (asiento SIM unido, botón Empezar).
 *  El JOINED_TABLE del server real puede llegar tarde: cada vuelta considera los
 *  dos caminos (sala de espera lista o fila del lobby con 2/2) en vez de fijar
 *  uno a los 500 ms -- con la app en staging el listado del lobby queda rancio. */
export async function waitTableReady(page: Page, tableName: string): Promise<void> {
  const row = page.locator('.table-row', { hasText: tableName }).first()
  await expect(async () => {
    if (await stagingStartReady(page)) return
    await dismissStaging(page)
    await expect(row).toBeVisible({ timeout: 1_000 })
    await expect(row.locator('.table-seats')).toHaveText(/2\/2/, { timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
}

/** Arranca la partida (botón Empezar/Iniciar) y espera la pantalla de partida. */
export async function startMatch(page: Page, tableName: string): Promise<void> {
  // El lobby puede auto-saltar a staging al unirse: arrancar desde allí.
  const stagingStart = page.getByTestId('staging-start')
  const row = page.locator('.table-row', { hasText: tableName }).first()
  // Tu mesa activa muestra el botón de iniciar en la banda superior, no en la tarjeta.
  const activeStrip = page.locator('.active-table-strip', { hasText: tableName })
  const startButton = row
    .getByRole('button', { name: /Empezar|Iniciar Partida|Start/i })
    .or(activeStrip.getByTestId('btn-start'))
    .first()
  await expect(async () => {
    if (await stagingStartReady(page)) return
    await dismissStaging(page)
    await expect(startButton).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 20_000 })
  if (await stagingStart.isVisible().catch(() => false)) {
    await stagingStart.click()
  } else {
    // Forzado: la lista viva del lobby se re-renderiza sin parar y el botón nunca
    // se estabiliza para un click normal (cuelgue hasta el timeout del test).
    await startButton.click({ force: true })
  }
  await expect(page.getByTestId('game-status')).toBeVisible({ timeout: 20_000 })
}

export interface GameSession {
  page: Page
  frames: Array<Record<string, unknown> | null>
  sent: Array<Record<string, unknown> | null>
  pageErrors: Error[]
  username: string
  helper: HumanHelper
  /** Índice del último frame procesado (cursor para waitFrame). */
  cursor(): number
}

export interface StartGameOptions extends CreateTableOptions {
  /** Prefijo del usuario único (sp/tg/cb/e2e...). */
  prefix?: string
  maxFrames?: number
  /** El helper no toca las ventanas de combate (el humano las ejerce por la UI). */
  skipCombat?: boolean
  skipAsks?: boolean
  /** `false` deja la ventana de mulligan y la del jugador inicial al test (para ejercitarlas). */
  autoStartingPlayer?: boolean
}

interface SessionStart {
  username: string
  buffers: CaptureBuffers
}

/** Keeps the opening hand for the page under test. The client only answers the starting
 *  player question on its own (PRM-16), so a test that is not about the mulligan has to
 *  click "keep" itself, every time the bar comes up. The poll outlives the ask on purpose:
 *  a match is several games and each one opens its own mulligan. */
async function autoKeepOpeningHand(page: Page): Promise<void> {
  await page.evaluate(() => {
    interface StoreBridge {
      getState: () => { feedback?: { isMulligan?: boolean; isMulliganLondon?: boolean } | null }
    }
    const store = (globalThis as unknown as { __mageStore?: StoreBridge }).__mageStore
    if (!store) return
    // The bar is painted a frame after the store changes, so this polls instead of
    // reacting to the store: by the time the button exists the subscriber is long gone.
    setInterval(() => {
      const feedback = store.getState().feedback
      if (!feedback?.isMulligan || feedback.isMulliganLondon) return
      const keep = document.querySelector('.mulligan-bar-keep') as HTMLButtonElement | null
      if (keep && !keep.disabled) keep.click()
    }, 100)
  })
}

/** Login and session settings (frame capture, opening hand, starting player). Shared by
 *  `startGame` and `quickStartGame`; only the way the game is reached differs. */
async function beginSession(page: Page, opts: StartGameOptions): Promise<SessionStart> {
  const prefix = opts.prefix ?? 'e2e'
  // El servidor limita el username a 14 chars y el login lo recorta (maxLength):
  // el helper debe usar EXACTAMENTE el mismo nombre para compartir sesión.
  const username = `${prefix}-${String(Date.now()).slice(-8)}`.slice(0, 14)
  cleanupUser(username)
  const buffers: CaptureBuffers = { frames: [], sent: [], pageErrors: [] }
  installCapture(page, buffers, opts.maxFrames)
  await login(page, username, { retryLobby: true })
  if (opts.autoStartingPlayer !== false) {
    await page.evaluate(() => {
      const store = (globalThis as unknown as { __mageStore?: { setSetting?: (k: string, v: unknown) => void } }).__mageStore
      store?.setSetting?.('autoStartingPlayer', true)
      store?.setSetting?.('autoSubmitSideboard', true)
    })
    await autoKeepOpeningHand(page)
  } else {
    await page.evaluate(() => {
      const store = (globalThis as unknown as { __mageStore?: { setSetting?: (k: string, v: unknown) => void } }).__mageStore
      store?.setSetting?.('autoStartingPlayer', false)
      store?.setSetting?.('autoSubmitSideboard', true)
    })
  }
  return { username, buffers }
}

/** Mounts the game (login → table → Sim → start), starts the HumanHelper
 *  (land drops, discards and asks over WS) and returns the session. */
export async function startGame(page: Page, opts: StartGameOptions = {}): Promise<GameSession> {
  const { username, buffers } = await beginSession(page, opts)
  const tableName = opts.tableName ?? `${username}-t`
  await createTable(page, tableName, opts)
  await waitTableReady(page, tableName)
  // el helper se conecta ANTES de arrancar la partida para capturar el
  // START_GAME/GAME_INIT desde el primer evento (el waitGameId espera)
  const helper = new HumanHelper(username, 'x', { skipCombat: opts.skipCombat, skipAsks: opts.skipAsks })
  registerHelper(helper)
  await helper.start()
  await startMatch(page, tableName)
  await helper.waitGameId(20_000)
  return { page, ...buffers, username, helper, cursor: () => parsedLen(page) }
}

/** Like `startGame` without the table-creation UI. In fake mode the FixtureServer gets
 *  START_MATCH from the helper's WS connection (the message the client sends on Start)
 *  and emits START_GAME + GAME_INIT. The fake never reads deck/simDeck/deckType/sim, so
 *  passing them throws (use `startGame`); tableName is ignored. Scenarios that begin at
 *  createTable (draft, tournament) and matches with winsNeeded > 1 need `startGame` too.
 *  In real mode it delegates to `startGame` unchanged, options included. */
export async function quickStartGame(page: Page, opts: StartGameOptions = {}): Promise<GameSession> {
  if (!FAKE_MODE) return startGame(page, opts)
  if ((opts.winsNeeded ?? 1) > 1) throw new Error('quickStartGame: winsNeeded > 1 needs the table dialog (use startGame)')
  const tableOnly = (['deck', 'simDeck', 'deckType', 'sim'] as const).filter((key) => opts[key] !== undefined)
  if (tableOnly.length > 0) {
    throw new Error(`quickStartGame: the fake mode ignores ${tableOnly.join(', ')} (they belong to the table dialog): use startGame or drop them`)
  }
  const { username, buffers } = await beginSession(page, opts)
  const helper = new HumanHelper(username, 'x', { skipCombat: opts.skipCombat, skipAsks: opts.skipAsks })
  registerHelper(helper)
  await helper.start()
  if (!(await helper.raw('startMatch', {}))) throw new Error('quickStartGame: the FixtureServer rejected startMatch')
  await helper.waitGameId(20_000)
  await expect(page.getByTestId('game-status')).toBeVisible({ timeout: 20_000 })
  // the pointer still rests where the login's Connect button was: park it off the board
  // so no card preview opens under it before the test acts
  await page.mouse.move(0, 0)
  return { page, ...buffers, username, helper, cursor: () => parsedLen(page) }
}

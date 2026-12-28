import { expect } from './fixtures'
import { test } from './fixtures'
import { withFakeServer } from './support/fake-backend'
import { proxyPort, FAKE_MODE } from './dual'
import { deckIssuesScenario, MISMATCH_CARD } from '../fixtures/scenarios/deckIssues'
import { TABLE } from '../fixtures/table-names'
import { dismissSetupWizard, installCapture, openCreateDialog, pickFormatOption, type CaptureBuffers } from './support/start-game'
import { showDeckListView } from './support/deck-editor'

/**
 * @deckvalidation — Pre-validación de mazos contra la BD de cartas del proxy.
 * En fake el FixtureServer responde a `validateDeck` con un informe
 * declarativo; el flujo (diálogo → reparar/quitar → joinTable con el mazo
 * corregido) es idéntico al real.
 */

async function openJoinDialogWithBadDeck(page: import('@playwright/test').Page): Promise<CaptureBuffers> {
  const buffers: CaptureBuffers = { frames: [], sent: [], pageErrors: [] }
  installCapture(page, buffers)
  await page.goto(`/?proxyPort=${proxyPort()}`)
  await dismissSetupWizard(page)
  const username = `dv_${Date.now()}`.slice(0, 13)
  await page.getByPlaceholder(/Usuario|Username/i).fill(username)
  await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
  await page.getByRole('button', { name: /Conectar/i }).click()
  await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })

  const row = page.locator('.table-row', { hasText: TABLE.deckIssues }).first()
  await expect(row).toBeVisible({ timeout: 10_000 })
  await row.getByRole('button', { name: /^(Unirse|Join)$/ }).click()
  await expect(page.getByTestId('join-table-dialog')).toBeVisible()

  // importar un mazo con la carta problemática (set "CY" inexistente en XMage)
  await page.locator('[data-testid="join-import-toggle-btn"]').click()
  await page.locator('.import-textarea').fill(`1 [CY:77] Rhystic Tutor\n20 [LEA:288] Island`)
  await page.locator('[data-testid="import-submit-btn"]').click()
  await expect(page.locator('.join-deck-card.selected', { hasText: /Rhystic Tutor/i })).toBeVisible()
  await page.locator('.join-submit-btn').click()
  return buffers
}

/** Un mazo de la galería (storage v2) con la impresión que el servidor rechaza. */
const STORED_BAD_DECK = {
  id: 'dv-stored-1',
  name: 'DV Stored',
  format: 'Freeform',
  colors: ['U'],
  createdAt: 1,
  updatedAt: 1,
  source: 'custom',
  cards: [
    { cardName: 'Rhystic Tutor', setCode: 'CY', cardNumber: '77', amount: 1 },
    { cardName: 'Island', setCode: 'LEA', cardNumber: '288', amount: 20 },
  ],
  sideboard: [],
}

/** How long a deck write takes in the DCK-30 test: far longer than the join needs to go out. */
const SLOW_DECK_WRITE_MS = 1_500

/**
 * Makes every IndexedDB deck write slow, as on a busy machine. The transaction is kept open with
 * reads until the delay has passed and only then does the real write, so a page that goes away
 * before that loses the write, exactly like a real one that had not finished.
 */
async function slowDownDeckWrites(page: import('@playwright/test').Page): Promise<void> {
  await page.addInitScript((delay) => {
    const realPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (this.name !== 'decks-v2') return realPut.call(this, value, key)
      const writeAt = performance.now() + delay
      const hold = (): IDBRequest<IDBValidKey> => {
        const request = this.count() as IDBRequest<IDBValidKey>
        request.onsuccess = () => {
          if (performance.now() < writeAt) hold()
          else realPut.call(this, value, key)
        }
        return request
      }
      return hold()
    }
  }, SLOW_DECK_WRITE_MS)
}

/** Entra a la mesa con problemas eligiendo el mazo ya guardado (no importando uno). */
async function openJoinDialogWithStoredDeck(page: import('@playwright/test').Page): Promise<CaptureBuffers> {
  const buffers: CaptureBuffers = { frames: [], sent: [], pageErrors: [] }
  installCapture(page, buffers)
  await page.goto(`/?proxyPort=${proxyPort()}`)
  await dismissSetupWizard(page)
  // la segunda entrada parte de una sesión ya conectada: el formulario de
  // login no está, el lobby sale solo
  const userField = page.getByPlaceholder(/Usuario|Username/i)
  const lobby = page.getByRole('button', { name: /Mesas/ })
  await expect(userField.or(lobby).first()).toBeVisible({ timeout: 20_000 })
  if (await userField.isVisible()) {
    await userField.fill(`dv_${Date.now()}`.slice(0, 13))
    await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
    await page.getByRole('button', { name: /Conectar/i }).click()
  }
  await expect(lobby).toBeVisible({ timeout: 15000 })

  const row = page.locator('.table-row', { hasText: TABLE.deckIssues }).first()
  await expect(row).toBeVisible({ timeout: 10_000 })
  await row.getByRole('button', { name: /^(Unirse|Join)$/ }).click()
  await expect(page.getByTestId('join-table-dialog')).toBeVisible()

  await page.locator('.join-deck-card', { hasText: STORED_BAD_DECK.name }).first().click()
  await expect(page.locator('.join-deck-card.selected', { hasText: STORED_BAD_DECK.name })).toBeVisible()
  await page.locator('.join-submit-btn').click()
  return buffers
}

async function waitJoinSent(buffers: CaptureBuffers): Promise<Record<string, unknown>> {
  let joinSent: Record<string, unknown> | null | undefined
  await expect(async () => {
    joinSent = buffers.sent.find((f) => f?.action === 'joinTable')
    expect(joinSent, 'joinTable should be sent after the dialog resolves').toBeTruthy()
  }).toPass({ timeout: 15_000 })
  return joinSent as unknown as Record<string, unknown>
}

test.describe('Deck validation pre-join @deckvalidation @real', () => {
  test('shows missing cards dialog and repairs via suggestion', async ({ page }) => {
    // Solo fake: en real la mesa la tendría que crear otro humano (el dueño no
    // puede abandonarla sin eliminarla — TableController.leaveTable borra la
    // mesa sin empezar del creador). La validación real sí se cubre en el
    // tercer test (re-validación en vivo del builder contra la BD real).
    test.skip(!FAKE_MODE, 'requiere una mesa ajena con asiento libre (solo el escenario fake la provee)')
    await withFakeServer(deckIssuesScenario, async () => {
      const buffers = await openJoinDialogWithBadDeck(page)

      // el diálogo de problemas aparece con la carta y el motivo
      const dialog = page.getByTestId('deck-issues-dialog')
      await expect(dialog).toBeVisible({ timeout: 10_000 })
      const missingRow = page.getByTestId('deck-issue-row').first()
      await expect(missingRow).toContainText('Rhystic Tutor')
      await expect(missingRow).toContainText('CY #77')

      // reparar con la sugerencia implementada (PCY #77) → re-valida limpio y une
      await page.getByTestId('deck-issue-suggestion').first().click()
      await expect(page.getByTestId('deck-issues-dialog')).toBeHidden({ timeout: 10_000 })

      const joinSent = await waitJoinSent(buffers)
      const deck = (joinSent.args as { deck?: { cards: Array<{ cardName: string; setCode: string }> } }).deck!
      expect(deck.cards.some((c) => c.setCode === 'CY')).toBe(false)
      expect(deck.cards.some((c) => c.setCode === 'PCY' && c.cardName === 'Rhystic Tutor')).toBe(true)
    })
  })

  test('auto-resolve applies every suggestion and joins', async ({ page }) => {
    test.skip(!FAKE_MODE, 'requiere una mesa ajena con asiento libre (solo el escenario fake la provee)')
    await withFakeServer(deckIssuesScenario, async () => {
      const buffers = await openJoinDialogWithBadDeck(page)

      await expect(page.getByTestId('deck-issues-dialog')).toBeVisible({ timeout: 10_000 })
      await page.getByTestId('deck-issues-auto-resolve').click()
      await expect(page.getByTestId('deck-issues-dialog')).toBeHidden({ timeout: 10_000 })

      const joinSent = await waitJoinSent(buffers)
      const deck = (joinSent.args as { deck?: { cards: Array<{ cardName: string; setCode: string }> } }).deck!
      expect(deck.cards.some((c) => c.setCode === 'CY')).toBe(false)
      expect(deck.cards.some((c) => c.setCode === 'PCY' && c.cardName === 'Rhystic Tutor')).toBe(true)
    })
  })

  test('DCK-30: auto-resolve saves the repair, so the dialog does not come back', async ({ page }) => {
    test.skip(!FAKE_MODE, 'requiere una mesa ajena con asiento libre (solo el escenario fake la provee)')
    await withFakeServer(deckIssuesScenario, async () => {
      // un mazo de la galería (storage v2) con la impresión vieja; se siembra
      // una sola vez, para que la recarga lea lo que guardó la reparación
      await page.addInitScript((deck) => {
        if (!localStorage.getItem('mage_decks_v2')) {
          localStorage.setItem('mage_decks_v2', JSON.stringify([deck]))
        }
      }, STORED_BAD_DECK)
      // the page is reloaded as soon as the join is out: a join sent before the
      // repair is saved would lose it
      await slowDownDeckWrites(page)

      const buffers = await openJoinDialogWithStoredDeck(page)
      await expect(page.getByTestId('deck-issues-dialog')).toBeVisible({ timeout: 10_000 })
      await expect(page.getByTestId('deck-issues-saved-note')).toBeVisible()
      await page.getByTestId('deck-issues-auto-resolve').click()
      await expect(page.getByTestId('deck-issues-dialog')).toBeHidden({ timeout: 10_000 })

      const joinSent = await waitJoinSent(buffers)
      const sent = (joinSent.args as { deck?: { cards: Array<{ cardName: string; setCode: string }> } }).deck!
      expect(sent.cards.some((c) => c.setCode === 'PCY' && c.cardName === 'Rhystic Tutor')).toBe(true)

      // volver a entrar con el mismo mazo: ya no hay nada que reparar
      const second = await openJoinDialogWithStoredDeck(page)
      const rejoinSent = await waitJoinSent(second)
      await expect(page.getByTestId('deck-issues-dialog')).toBeHidden()
      const rejoined = (rejoinSent.args as { deck?: { cards: Array<{ cardName: string; setCode: string }> } }).deck!
      expect(rejoined.cards.some((c) => c.setCode === 'CY')).toBe(false)
      expect(rejoined.cards.some((c) => c.setCode === 'PCY' && c.cardName === 'Rhystic Tutor')).toBe(true)
    })
  })

  test('remove-and-play joins with the fixed deck', async ({ page }) => {
    test.skip(!FAKE_MODE, 'requiere una mesa ajena con asiento libre (solo el escenario fake la provee)')
    await withFakeServer(deckIssuesScenario, async () => {
      const buffers = await openJoinDialogWithBadDeck(page)

      await expect(page.getByTestId('deck-issues-dialog')).toBeVisible({ timeout: 10_000 })
      await page.getByTestId('deck-issues-remove-and-play').click()
      await expect(page.getByTestId('deck-issues-dialog')).toBeHidden({ timeout: 10_000 })

      const joinSent = await waitJoinSent(buffers)
      const deck = (joinSent.args as { deck?: { cards: Array<{ cardName: string; setCode: string; amount: number }> } }).deck!
      expect(deck.cards.some((c) => c.cardName === 'Rhystic Tutor')).toBe(false)
      const island = deck.cards.find((c) => c.cardName === 'Island')
      expect(island?.amount).toBe(20)
    })
  })

  test('deck builder re-validates live: badge appears on edit and clears when fixed', async ({ page }) => {
    await withFakeServer(deckIssuesScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`dv_${Date.now()}`.slice(0, 13))
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })

      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await page.locator('.deck-box-create').click()
      await expect(page.locator('.deck-builder')).toBeVisible({ timeout: 8000 })
      await showDeckListView(page)

      // importar una carta problemática (set "CY" inexistente en XMage)
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill(`1 [CY:77] Rhystic Tutor\n20 [LEA:288] Island`)
      await page.locator('[data-testid="import-submit-btn"]').click()
      // ojo: el strip muestra el nombre LOCALIZADO ("Tutor Rístico"); el nombre
      // original va en el atributo title
      await expect(page.locator('.arena-card-strip[title*="Rhystic Tutor"]')).toBeVisible({ timeout: 5000 })

      // re-validación en vivo (debounce 1.2s tras la edición): badge ⚠️ en la carta
      const badStrip = page.locator('.arena-card-strip.has-issue[title*="Rhystic Tutor"]')
      await expect(badStrip).toBeVisible({ timeout: 8000 })

      // banner de nivel mazo con el detalle (visible sin mirar la carta)
      const banner = page.getByTestId('builder-server-issues')
      await expect(banner).toBeVisible()
      await expect(banner).toContainText(/Rhystic Tutor/)
      await expect(banner).toContainText(/PCY/)

      // drag-reparación: soltar sobre el panel la misma carta con impresión
      // válida (PCY, la que ofrece la colección) CONVIERTE la ficha marcada
      // en vez de duplicarla
      await page.evaluate(() => {
        const dt = new DataTransfer()
        dt.setData('application/json', JSON.stringify({ cardName: 'Rhystic Tutor', setCode: 'PCY', cardNumber: '77', amount: 1, source: 'search' }))
        document.querySelector('.deck-list-panel')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
      })
      await expect(banner).not.toBeVisible({ timeout: 8000 })
      await expect(page.locator('.arena-card-strip.has-issue')).toHaveCount(0)
      await expect(page.locator('.arena-card-strip[title*="Rhystic Tutor"]')).toHaveCount(1)

      // banner con botón Reparar: re-importamos la carta rota y aplicamos la
      // sugerencia con un clic
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill(`1 [CY:77] Rhystic Tutor`)
      await page.locator('[data-testid="import-submit-btn"]').click()
      await expect(banner).toBeVisible({ timeout: 8000 })
      await banner.getByTestId('builder-issue-repair').click()
      await expect(banner).not.toBeVisible({ timeout: 8000 })
      await expect(page.locator('.arena-card-strip.has-issue')).toHaveCount(0)

      // el mazo reparado no conserva ninguna entrada CY (el fake solo limpia
      // el informe cuando la CY ha desaparecido del mazo)
      await expect(banner).not.toBeVisible({ timeout: 8000 })
      await expect(page.locator('.arena-card-strip.has-issue')).toHaveCount(0)
    })
  })

  test('deck builder banner: accept a substitution warning, then auto-resolve the rest', async ({ page }) => {
    test.skip(!FAKE_MODE, 'the mismatch card is declared by the fake scenario')
    await withFakeServer(deckIssuesScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`dv_${Date.now()}`.slice(0, 13))
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })

      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await page.locator('.deck-box-create').click()
      await expect(page.locator('.deck-builder')).toBeVisible({ timeout: 8000 })
      await showDeckListView(page)

      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill(`1 [CY:77] Rhystic Tutor\n1 [C20:77] Banisher Priest\n20 [LEA:288] Island`)
      await page.locator('[data-testid="import-submit-btn"]').click()

      const banner = page.getByTestId('builder-server-issues')
      await expect(banner).toBeVisible({ timeout: 8000 })
      await expect(banner).toContainText(/Fiend Hunter/)
      await expect(banner.getByTestId('builder-issue-auto-resolve')).toBeVisible()

      await banner.getByTestId('builder-issue-accept').click()
      await expect(banner).not.toContainText(/Fiend Hunter/)
      await expect(banner).toContainText(/Rhystic Tutor/)

      await banner.getByTestId('builder-issue-auto-resolve').click()
      await expect(banner).not.toBeVisible({ timeout: 8000 })
      await expect(page.locator('.arena-card-strip[title*="Rhystic Tutor"]')).toHaveCount(1)
    })
  })

  test('deck builder banner repairs a promo printing the proxy normalized (PWOE #242s → WOE)', async ({ page }) => {
    test.skip(!FAKE_MODE, 'the normalized promo is declared by the fake scenario')
    await withFakeServer(deckIssuesScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`dv_${Date.now()}`.slice(0, 13))
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })

      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await page.locator('.deck-box-create').click()
      await expect(page.locator('.deck-builder')).toBeVisible({ timeout: 8000 })
      await showDeckListView(page)

      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill(`1 [PWOE:242s] Agatha's Soul Cauldron\n20 [LEA:288] Island`)
      await page.locator('[data-testid="import-submit-btn"]').click()

      const banner = page.getByTestId('builder-server-issues')
      await expect(banner).toBeVisible({ timeout: 8000 })
      await expect(banner).toContainText(/WOE #242s/)
      await expect(page.locator('.arena-card-strip.has-issue')).toHaveCount(1)
      await banner.getByTestId('builder-issue-repair').click()
      await expect(banner).not.toBeVisible({ timeout: 8000 })
      await expect(page.locator('.arena-card-strip.has-issue')).toHaveCount(0)
    })
  })
})

const SHARED_DECK = {
  name: 'Mismatch deck',
  cards: [
    { cardName: MISMATCH_CARD.cardName, setCode: MISMATCH_CARD.setCode, cardNumber: MISMATCH_CARD.cardNumber, amount: 1 },
    { cardName: 'Island', setCode: 'LEA', cardNumber: '288', amount: 39 },
  ],
  sideboard: [],
}

test.describe('Deck validation on create @deckvalidation', () => {
  test('LBY-32: a deck seated twice opens the dialog once and both seats join with it', async ({ page }) => {
    test.skip(!FAKE_MODE, 'requiere el informe declarativo del escenario fake')
    await withFakeServer(deckIssuesScenario, async () => {
      const buffers: CaptureBuffers = { frames: [], sent: [], pageErrors: [] }
      installCapture(page, buffers)
      await page.addInitScript((deck) => {
        localStorage.setItem('mage_custom_decks', JSON.stringify([deck]))
      }, SHARED_DECK)
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`dv_${Date.now()}`.slice(0, 13))
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })

      // mesa contra la IA con MI mazo también en la plaza del bot
      await openCreateDialog(page)
      await expect(page.getByRole('heading', { name: /Nueva mesa|Crear Mesa/i })).toBeVisible()
      await page.getByLabel(/Nombre/i).fill(`dv_${Date.now()}`.slice(0, 13))
      await pickFormatOption(page, 'format-deck-type', 'Constructed - Modern')
      await page.locator('button.wizard-step', { hasText: /Multijugador/i }).click()
      await page.getByRole('radiogroup', { name: /Mazo activo|Active deck/i }).getByRole('radio', { name: SHARED_DECK.name }).click()
      await page.getByTestId('seat-node-1').click()
      await page.getByRole('radio', { name: /Mad/ }).click()
      await page.getByRole('radiogroup', { name: /Mazo plaza 2|Seat 2 deck/i }).getByRole('radio', { name: SHARED_DECK.name }).click()
      await page.locator('.create-submit-btn').click()

      const dialog = page.getByTestId('deck-issues-dialog')
      await expect(dialog).toBeVisible({ timeout: 15_000 })
      await page.getByTestId('deck-issues-accept-and-play').click()

      // sin un segundo diálogo idéntico encima, la mesa se crea con ese clic
      await expect(async () => {
        expect(buffers.sent.filter((f) => f?.action === 'joinTable')).toHaveLength(2)
      }).toPass({ timeout: 15_000 })
      await expect(dialog).toBeHidden()
      expect(buffers.sent.filter((f) => f?.action === 'validateDeck')).toHaveLength(1)
    })
  })
})

import { test, expect } from './fixtures'
import { blockLocalizedEnrich } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { proxyPort } from './dual'
import { decksGalleryScenario } from '../fixtures/scenarios/decksGallery'
import { dismissSetupWizard } from './support/start-game'
import { createDeck, mainLines, openCatalogue, openDeckBox, showDeckTextView, sideLines } from './support/deck-editor'

test.describe('Decks Gallery', () => {
  test('renders Arena-like gallery with box art and can open builder @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `deck_${String(Date.now()).slice(-9)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await expect(page.locator('.decks-gallery .menu-title')).toBeVisible()
      await expect(page.getByTestId('decks-create')).toBeVisible()
      await expect(page.locator('.deck-box').first()).toBeVisible()
      // create new deck navigates to builder
      await createDeck(page)
      await expect(page.locator('.deck-hero-name')).toBeVisible({ timeout: 8000 })
      await showDeckTextView(page)
      await expect(page.locator('[data-testid="builder-done"]')).toBeVisible()
      // the sideboard band is always there, with a drop hint when empty
      const band = page.getByTestId('deck-editor-side-band')
      const sideCount = page.locator('.deck-editor-side-count')
      await expect(band.locator('.deck-editor-side-empty')).toBeVisible()
      // import modal adds a card without Scryfall
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill('4 [LEA:292] Mountain\nSB: 2 [4ED:218] Red Elemental Blast')
      await page.locator('[data-testid="import-submit-btn"]').click()
      const blast = { hasText: /Red Elemental Blast|Ráfaga elemental roja/ }
      const mountain = { hasText: /Mountain|Montaña/ }
      await expect(mainLines(page).filter(mountain)).toBeVisible({ timeout: 3000 })
      await expect(sideLines(page).filter(blast)).toBeVisible()
      await expect(sideCount).toHaveText(/^2(\/|$)/)

      // Shift+click moves one copy to the other zone, in both directions
      const hitOf = (line: ReturnType<typeof mainLines>) => line.locator('.deck-line-hit')
      await hitOf(sideLines(page).filter(blast)).click({ modifiers: ['Shift'] })
      await expect(sideCount).toHaveText(/^1(\/|$)/)
      await expect(sideLines(page).filter(blast)).toBeVisible()
      await hitOf(mainLines(page).filter(blast)).click({ modifiers: ['Shift'] })
      await expect(sideCount).toHaveText(/^2(\/|$)/)

      // Drag & drop: move one Mountain main → sideboard and back via HTML5 DnD
      const dt = await page.evaluateHandle(() => new DataTransfer())
      await mainLines(page).filter(mountain).dispatchEvent('dragstart', { dataTransfer: dt })
      await band.dispatchEvent('dragover', { dataTransfer: dt })
      await band.dispatchEvent('drop', { dataTransfer: dt })
      await expect(sideCount).toHaveText(/^3(\/|$)/)
      await expect(sideLines(page).filter(mountain)).toBeVisible()
      const main = page.getByTestId('deck-editor-piles')
      await sideLines(page).filter(mountain).dispatchEvent('dragstart', { dataTransfer: dt })
      await main.dispatchEvent('dragover', { dataTransfer: dt })
      await main.dispatchEvent('drop', { dataTransfer: dt })
      await expect(sideCount).toHaveText(/^2(\/|$)/)

      // Text in one column, from the Display menu
      await page.getByTestId('deck-display').click()
      const layout = page.locator('.deck-display-panel [data-control="layout"]').getByRole('tab')
      await layout.last().click()
      await expect(main.locator('.deck-cards--text')).toHaveClass(/is-one-column/)
      await layout.first().click()
      await expect(main.locator('.deck-cards--text')).not.toHaveClass(/is-one-column/)
      await page.keyboard.press('Escape')

      await openCatalogue(page)
      // Mana filter orbs in search bar
      await expect(page.locator('.mana-orb-btn')).toHaveCount(6)
      await page.locator('.mana-orb-btn.orb-r').click()
      await expect(page.locator('.mana-orb-btn.orb-r')).toHaveClass(/active/)
      
      // Done button saves and returns to gallery
      await page.locator('[data-testid="builder-done"]').click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
    })
  })
  test('DCK-17: a new deck left without cards is not kept @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`draft_${String(Date.now()).slice(-8)}`)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      const boxes = page.locator('.deck-box')
      await expect(page.getByTestId('decks-create')).toBeVisible({ timeout: 8000 })
      await expect(boxes.first()).toBeVisible()
      const before = await boxes.count()

      await createDeck(page)
      await expect(page.locator('.deck-hero-name')).toBeVisible({ timeout: 8000 })
      await page.locator('.builder-back').click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await expect(page.getByTestId('decks-create')).toBeVisible()
      await expect(boxes).toHaveCount(before)
    })
  })

  test('precon: Abrir clona el mazo y abre el editor (regresión "Cargando...") @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`precon_${String(Date.now()).slice(-7)}`)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })

      // Un precon solo existe en memoria: Editar debe clonarlo en storage y abrir
      // el builder; si no, DeckBuilder no encuentra el id y queda en "Cargando...".
      await openDeckBox(page.locator('.deck-box', { hasText: /Precon/ }).first())
      await expect(page.locator('.deck-builder-body')).toBeVisible({ timeout: 8000 })
      await expect(page.locator('[data-testid="builder-done"]')).toBeVisible()
      await expect(page.locator('.deck-builder.loading')).toHaveCount(0)
      await expect(page.locator('[data-testid="deck-editor-piles"] .arena-stack-card').first()).toBeVisible({ timeout: 8000 })
    })
  })

  test('commander: designación explícita desde el menú, sin caer a la primera carta @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`cmd_${String(Date.now()).slice(-10)}`)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await createDeck(page)
      await expect(page.locator('.deck-builder-body')).toBeVisible({ timeout: 8000 })
      await showDeckTextView(page)

      // Formato Commander sin comandante: slot vacío, no la primera carta
      await page.locator('.deck-editor-format').click()
      await page.getByRole('option', { name: 'Commander', exact: true }).click()
      await expect(page.getByText(/Designa una carta legendaria como comandante/)).toBeVisible()

      // Importar un mazo con una carta en main: NO debe aparecer como comandante
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill("1 [2XM:190] Atraxa, Praetors' Voice\n1 [C16:264] Sol Ring")
      await page.locator('[data-testid="import-submit-btn"]').click()
      const main = page.getByTestId('deck-editor-piles')
      const slot = page.getByTestId('commander-slot')
      const atraxa = mainLines(page).filter({ hasText: /Atraxa/ })
      await expect(atraxa).toBeVisible({ timeout: 3000 })
      await expect(slot).toContainText(/Designa una carta legendaria como comandante/)

      // the card's menu sets and unsets the explicit commander
      const commanderSection = main.locator('[data-column="commander"]')
      const pick = async (name: RegExp) => {
        await atraxa.locator('.deck-line-hit').click({ button: 'right' })
        await page.getByRole('menuitem', { name }).click()
      }
      await expect(async () => {
        await pick(/Designar como comandante/)
        await expect(commanderSection.locator('.deck-line', { hasText: /Atraxa/ })).toBeVisible({ timeout: 1500 })
      }).toPass({ timeout: 15000 })
      await expect(atraxa).toHaveCount(1)
      await expect(slot).toHaveCount(0)
      await pick(/Quitar comandante/)
      await expect(slot).toBeVisible()

      // Dropping on the commander slot sets the card, without adding a copy to the main deck
      const cmdDt = await page.evaluateHandle(() => new DataTransfer())
      await atraxa.dispatchEvent('dragstart', { dataTransfer: cmdDt })
      await slot.dispatchEvent('dragover', { dataTransfer: cmdDt })
      await expect(slot).toHaveClass(/is-over/)
      await slot.dispatchEvent('drop', { dataTransfer: cmdDt })
      await expect(commanderSection.locator('.deck-line', { hasText: /Atraxa/ })).toBeVisible()
      await expect(atraxa).toHaveCount(1)
      await expect(slot).toHaveCount(0)
    })
  })

  test('commander: pareja Partner ocupa las dos plazas sin duplicar en el mazo @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      const scryfall = (name: string, typeLine: string, colors: string[]) => ({
        name,
        type_line: typeLine,
        colors,
        keywords: ['Partner'],
        oracle_text: 'Partner (You can have two commanders if both have partner.)',
        mana_cost: '{1}{W}{R}',
        cmc: 3,
        image_uris: { normal: 'https://img.test/card.jpg', art_crop: 'https://img.test/card.jpg' },
      })
      await page.route('**/api.scryfall.com/cards/pc2/1**', (route) =>
        route.fulfill({ json: scryfall('Sidar Kondo of Jamuraa', 'Legendary Creature — Human', ['W']) }),
      )
      await page.route('**/api.scryfall.com/cards/c16/56**', (route) =>
        route.fulfill({ json: scryfall('Tana, the Bloodsower', 'Legendary Creature — Elf', ['R', 'G']) }),
      )

      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`cmd2_${String(Date.now()).slice(-9)}`)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await createDeck(page)
      await expect(page.locator('.deck-builder-body')).toBeVisible({ timeout: 8000 })
      await showDeckTextView(page)
      await page.locator('.deck-editor-format').click()
      await page.getByRole('option', { name: 'Commander', exact: true }).click()

      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill("1 [PC2:1] Sidar Kondo of Jamuraa\n1 [C16:56] Tana, the Bloodsower\n20 [M10:234] Mountain")
      await page.locator('[data-testid="import-submit-btn"]').click()

      const tana = mainLines(page).filter({ hasText: /Tana/ })
      const sidar = mainLines(page).filter({ hasText: /Sidar/ })
      await expect(tana).toBeVisible({ timeout: 5000 })
      const dt = await page.evaluateHandle(() => new DataTransfer())
      const slot = page.getByTestId('commander-slot')
      await tana.dispatchEvent('dragstart', { dataTransfer: dt })
      await slot.dispatchEvent('dragover', { dataTransfer: dt })
      await slot.dispatchEvent('drop', { dataTransfer: dt })

      // The legal pair (both Partner) takes the two places; the drop adds no copy to the main deck
      const commanders = page.locator('[data-testid="deck-editor-piles"] [data-column="commander"] .deck-line')
      await expect(commanders).toHaveCount(2)
      await expect(tana).toHaveCount(1)
      await expect(sidar).toHaveCount(1)

      // Unsetting the first commander promotes the second
      await tana.locator('.deck-line-hit').click({ button: 'right' })
      await page.getByRole('menuitem', { name: /Quitar comandante/ }).click()
      await expect(commanders).toHaveCount(1)
      await expect(commanders).toContainText(/Sidar/)
    })
  })

  test('import .dck text creates deck in gallery @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `deck2_${String(Date.now()).slice(-8)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await page.locator('[data-testid="decks-import-cta"]').click()
      await expect(page.locator('.deck-import-modal')).toBeVisible()
      await page.getByLabel(/Nombre del mazo|Deck name/i).fill('Mi Test DCK')
      await page.locator('.deck-import-textarea').fill('NAME:Mi Test DCK\n4 [M10:146] Lightning Bolt\n20 [LEA:292] Mountain\nSB: 2 [4ED:218] Red Elemental Blast')
      await page.locator('[data-testid="import-submit-btn"]').click()
      await expect(page.locator('.deck-box-name', { hasText: 'Mi Test DCK' })).toBeVisible({ timeout: 5000 })
      await expect(page.getByText('43/75').first().or(page.getByText(/1\/75/))).toBeVisible({ timeout: 3000 })
    })
  })

  test('explores online & meta decks catalog in Deck Browser @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `deck3_${String(Date.now()).slice(-8)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })

      // Switch to Deck Browser tab
      await page.getByRole('tab', { name: /Meta & Decks Populares/i }).click()
      await expect(page.locator('.deck-browser-container')).toBeVisible({ timeout: 5000 })
      const browserDecks = page.locator('.deck-browser-container .deck-box')
      await expect(browserDecks.first()).toBeVisible({ timeout: 5000 })
      await expect(browserDecks.filter({ hasText: 'Izzet Murktide' })).toBeVisible()

      // Inspect a deck modal
      await openDeckBox(browserDecks.filter({ hasText: 'Izzet Murktide' }))
      await expect(page.locator('.deck-inspector-modal')).toBeVisible({ timeout: 3000 })
      await expect(page.locator('.deck-inspector-modal .ui-chip', { hasText: 'Modern' })).toBeVisible()
      await expect(page.locator('[data-testid="inspector-copy-btn"]')).toBeVisible()

      // Close modal
      await page.locator('.inspector-close-btn').click()
      await expect(page.locator('.deck-inspector-modal')).not.toBeVisible()

      // Import por URL: entrada unificada del header (el sub-tab del browser
      // se retiró con ImportDeckDialog)
      await page.locator('[data-testid="decks-import-cta"]').click()
      await expect(page.locator('.deck-import-modal')).toBeVisible()
      await page.locator('.deck-import-textarea').fill('https://moxfield.com/decks/abc123')
      await expect(page.locator('.import-badge.success')).toBeVisible()
    })
  })

  test('U6: sort control, card-size slider, .cod import and .dek export @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await blockLocalizedEnrich(page)
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `deck_u6_${String(Date.now()).slice(-6)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await createDeck(page)
      await showDeckTextView(page)
      await openCatalogue(page)
      await expect(page.locator('.arena-search-panel')).toBeVisible({ timeout: 5000 })

      // U6-1: sort select with 6 orders + direction toggle
      const sortTrigger = page.locator('.arena-search-panel [data-testid="arena-sort"] .arena-filter-dd-trigger')
      await expect(sortTrigger).toBeVisible()
      await sortTrigger.click()
      await expect(page.getByTestId('arena-sort-panel').getByRole('option')).toHaveCount(6)
      await page.getByTestId('arena-sort-panel').getByRole('option', { name: /^(Nombre|Name)$/ }).click()
      await expect(page.getByTestId('arena-sort-dir-btn')).toBeVisible()
      await page.getByTestId('arena-sort-dir-btn').click()
      await expect(page.getByTestId('arena-sort-dir-btn')).toHaveText('↓')

      // U6 minor: card-size slider changes the grid min column width (max 150%)
      const slider = page.locator('.builder-left .arena-grid-size-slider')
      await expect(slider).toBeVisible()
      await expect(slider).toHaveAttribute('max', '150')
      await slider.fill('150')
      await expect(page.locator('.arena-card-grid-scroll')).toHaveAttribute('style', /minmax\(240px/)

      // U6-4: paste .cod XML into the import modal (local parse, no Scryfall needed)
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill(
        '<?xml version="1.0"?>\n<cockatrice_deck version="1">\n<deckname>Burn</deckname>\n<zone name="main">\n<card number="4" name="Lightning Bolt"/>\n</zone>\n<zone name="side">\n<card number="2" name="Pyroblast"/>\n</zone>\n</cockatrice_deck>',
      )
      await page.locator('[data-testid="import-submit-btn"]').click()
      await expect(mainLines(page).filter({ hasText: /Lightning Bolt/ })).toBeVisible({ timeout: 3000 })
      await expect(sideLines(page).filter({ hasText: /Pyroblast/ })).toBeVisible({ timeout: 3000 })

      // U6-5: .dek export entry present in the export menu
      await page.getByTestId('deck-editor-export').click()
      await expect(page.getByRole('menuitem', { name: /\.dek/i })).toBeVisible()
    })
  })

  test('U7: commander/maybeboard sections, draft log and paste button @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await blockLocalizedEnrich(page)
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `deck_u7_${String(Date.now()).slice(-6)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await createDeck(page)
      await showDeckTextView(page)

      // U7-5: paste button present in the import modal
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await expect(page.locator('[data-testid="import-paste-btn"]')).toBeVisible()

      // U7-6: Commander first in main, Maybeboard to sideboard
      await page.locator('.deck-import-textarea').fill(
        'Commander\n1 Atraxa, Praetors\' Voice\nDeck\n1 Sol Ring\nMaybeboard\n1 Doubling Season\n',
      )
      await expect(page.locator('.import-badge.success')).toBeVisible()
      await page.locator('[data-testid="import-submit-btn"]').click()
      await expect(mainLines(page).filter({ hasText: /Atraxa/ })).toBeVisible()
      await expect(sideLines(page).filter({ hasText: /Doubling Season/ })).toBeVisible({ timeout: 3000 })

      // U7-1: draft log recognized by the modal badge
      await page.getByRole('button', { name: /Importar Mazo/i }).click()
      await page.locator('.deck-import-textarea').fill(
        '------ NEO ------\n--> Light-Paws, Emperor\'s Voice\n--> Mountain\n',
      )
      await expect(page.locator('.import-badge.success')).toContainText('2')
    })
  })

  test('responsive layout on laptop viewports prevents deck box overlap @decks', async ({ page }) => {    await page.setViewportSize({ width: 1366, height: 768 })
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      const username = `deck_rsp_${String(Date.now()).slice(-5)}`
      await page.getByPlaceholder(/Usuario|Username/i).fill(username)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })

      // Wait for deck boxes to be laid out
      await expect(page.locator('.deck-box').first()).toBeVisible({ timeout: 5000 })

      // Verify that no deck boxes overlap each other vertically or horizontally
      const overlapFound = await page.evaluate(() => {
        const boxes = Array.from(document.querySelectorAll('.deck-box'))
        const rects = boxes.map((b) => b.getBoundingClientRect())
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i]
            const b = rects[j]
            // Two rectangles overlap if they intersect in both X and Y dimensions (excluding exact borders)
            const overlapX = a.left < b.right - 2 && a.right > b.left + 2
            const overlapY = a.top < b.bottom - 2 && a.bottom > b.top + 2
            if (overlapX && overlapY) {
              return { i, j, a: { top: a.top, bottom: a.bottom }, b: { top: b.top, bottom: b.bottom } }
            }
          }
        }
        return null
      })
      expect(overlapFound).toBeNull()

      // Open DeckBuilder and verify the floating chat panel can stay visible
      // alongside it (content reserves its space, buttons stay clickable)
      await createDeck(page)
      await page.getByTestId('open-chat').click()
      await expect(page.locator('.lobby-aside')).toBeVisible()

      // Verify done button works cleanly
      await page.locator('[data-testid="builder-done"]').click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
    })
  })

  test('DCK-23: a click opens a deck and its menu holds the rest, without covering its star @decks', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 })
    await withFakeServer(decksGalleryScenario, async () => {
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`deck_lbl_${String(Date.now()).slice(-5)}`)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      const precon = page.locator('.deck-box', { hasText: /Precon/ }).first()
      await expect(precon).toBeVisible({ timeout: 8000 })
      const items = page.getByRole('menuitem')

      await precon.locator('.deck-box-open').click({ button: 'right' })
      await expect(items).toHaveCount(3)
      await items.filter({ hasText: /^Duplicar$/ }).click()
      const copy = page.locator('.deck-box', { has: page.getByTestId('deckbox-quick-fav') }).first()
      await expect(copy).toBeVisible({ timeout: 8000 })

      for (const compact of ['true', 'false']) {
        await page.getByTestId('decks-density').click()
        await expect(page.getByTestId('decks-density')).toHaveAttribute('aria-pressed', compact)
        await copy.hover()
        const clash = await copy.evaluate((el) => {
          const [star, more] = ['deckbox-quick-fav', 'deckbox-menu'].map((id) => el.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect())
          return star.left < more.right && star.right > more.left && star.top < more.bottom && star.bottom > more.top
        })
        expect(clash).toBe(false)
      }

      await copy.getByTestId('deckbox-menu').click()
      await expect(items).toHaveCount(5)
      await page.keyboard.press('Escape')
      await openDeckBox(copy)
      await expect(page.locator('.deck-builder')).toBeVisible({ timeout: 8000 })
    })
  })

  test('U8: suggestions panel filters, sorts and shares the card size @decks', async ({ page }) => {
    await withFakeServer(decksGalleryScenario, async () => {
      await blockLocalizedEnrich(page)
      await page.route('**/api.scryfall.com/cards/collection', (route) => {
        const body = route.request().postDataJSON() as { identifiers: Array<{ name: string }> }
        const data = body.identifiers.map((identifier, index) => {
          const creature = /Elves/.test(identifier.name)
          return {
            id: `sg-${index}`,
            name: identifier.name,
            set: 'tst',
            collector_number: String(index),
            cmc: creature ? 1 : 2,
            type_line: creature ? 'Creature — Elf Druid' : 'Artifact',
            colors: [],
            color_identity: [],
            rarity: creature ? 'common' : 'uncommon',
            image_uris: { small: 'https://img/s.png', normal: 'https://img/n.png', art_crop: 'https://img/a.png' },
          }
        })
        return route.fulfill({ json: { object: 'list', data, not_found: [] } })
      })
      await page.goto(`/?proxyPort=${proxyPort()}`)
      await dismissSetupWizard(page)
      await page.getByPlaceholder(/Usuario|Username/i).fill(`deck_u8_${String(Date.now()).slice(-6)}`)
      await page.getByPlaceholder(/Contraseña|Password/i).fill('pass')
      await page.getByRole('button', { name: /Conectar/i }).click()
      await expect(page.getByRole('button', { name: /Mesas/ })).toBeVisible({ timeout: 15000 })
      await page.getByRole('button', { name: /Mis Mazos|Mazos/i }).click()
      await expect(page.locator('.decks-gallery')).toBeVisible({ timeout: 8000 })
      await createDeck(page)

      // Commander deck imported locally (no Scryfall) + format switched
      await page.getByRole('button', { name: /Importar Mazo|Import deck/i }).click()
      await page.locator('.deck-import-textarea').fill(
        'Commander\n1 Test Commander\nDeck\n1 Sol Ring\n1 Arcane Signet\n1 Llanowar Elves\n',
      )
      await page.locator('[data-testid="import-submit-btn"]').click()
      await page.locator('.deck-editor-format').click()
      await page.getByRole('option', { name: 'Commander', exact: true }).click()

      await openCatalogue(page)
      // El fake sirve la página de EDHREC y el stub resuelve las cartas por nombre
      await page.getByRole('tab', { name: /Sugerencias|Suggestions/ }).click()
      await expect(page.locator('.sg-panel .arena-filter-bar')).toBeVisible({ timeout: 8000 })
      await expect(page.locator('.sg-tile')).toHaveCount(3)

      // Type dropdown: creatures only
      await page.locator('.sg-panel [data-testid="filter-type"] .arena-filter-dd-trigger').click()
      await page.getByTestId('filter-type-panel').getByRole('option', { name: /(Criatura|Creature)$/ }).click()
      await page.keyboard.press('Escape')
      await expect(page.locator('.sg-tile')).toHaveCount(1)
      await expect(page.locator('.sg-tile img[alt="Llanowar Elves"]')).toBeVisible()
      await expect(page.locator('.sg-tile img[alt="Sol Ring"]')).toHaveCount(0)

      // El texto se combina con el chip (creature + artifact = vacío) y se limpia
      await page.locator('.sg-panel .arena-search-input').fill('t:artifact')
      await expect(page.getByTestId('sg-no-results')).toBeVisible()
      await page.getByRole('button', { name: /Limpiar filtros|Clear filters/ }).click()
      await expect(page.locator('.sg-tile')).toHaveCount(3)

      // Orden por nombre dentro de la sección
      await page.locator('.sg-panel [data-testid="arena-sort"] .arena-filter-dd-trigger').click()
      await page.getByTestId('arena-sort-panel').getByRole('option', { name: /^(Nombre|Name)$/ }).click()
      await expect(page.locator('.sg-section').first().locator('img').first()).toHaveAttribute('alt', 'Arcane Signet')

      // El tamaño de carta se comparte con la pestaña Buscar
      await page.locator('.sg-panel .arena-grid-size-slider').fill('150')
      expect(await page.locator('.sg-panel').evaluate((el) => getComputedStyle(el).getPropertyValue('--sg-card-min').trim())).toBe('240px')
      await page.getByRole('tab', { name: /Buscar|Search/ }).click()
      await expect(page.locator('.builder-left .arena-grid-size-value')).toHaveText('150%')
    })
  })
})


// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const shell = readFileSync(fileURLToPath(new URL('./DialogShell.css', import.meta.url)), 'utf8')
const styles = readFileSync(fileURLToPath(new URL('../styles.css', import.meta.url)), 'utf8')
const create = readFileSync(fileURLToPath(new URL('../lobby/CreateTableDialog.css', import.meta.url)), 'utf8')

// Popups (modal dialogs and board overlays). Full-screen flows are NOT popups
// and keep their height: draft, construct, sideboard, deck builder, tournament
// panel and the context menu.
const popups = [
  'styles.css',
  'lobby/JoinTableDialog.css',
  'setup/SetupWizard.css',
  'board/PileOverlay.css',
  'board/CardInspector.css',
]

function rule(css: string, selector: string): string {
  const m = css.match(new RegExp(`(^|[,}\\s])${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`))
  return m ? m[2] : ''
}

describe('dialog height is a share of the screen', () => {
  // Los popups toman el 70% del alto de la pantalla (issue #12). Si alguien
  // vuelve a un valor en px o sube el porcentaje, este caso lo dice.
  it('DLG-10: caps every dialog at 70% of the viewport height', () => {
    expect(styles).toContain('--dlg-max-h: 70vh')
  })

  it('DLG-10: leaves no popup taller than that share', () => {
    const taller: string[] = []
    for (const file of popups) {
      const css = readFileSync(fileURLToPath(new URL(`../${file}`, import.meta.url)), 'utf8')
      for (const m of css.matchAll(/max-height:\s*(?:min\(\s*)?([\d.]+)vh/g)) {
        if (Number.parseFloat(m[1]) > 70) taller.push(`${file}: ${m[0].trim()}`)
      }
    }
    expect(taller).toEqual([])
  })
})

describe('dialog scrollbar', () => {
  it('DLG-17: keeps the bar of the panel away from the rounded corners', () => {
    expect(rule(shell, '.dlg-panel::-webkit-scrollbar-track')).toContain('margin-block: var(--dlg-radius)')
    expect(rule(shell, '.dlg-panel .dlg-scroll-edge::-webkit-scrollbar-track')).toContain('margin-block-end: var(--dlg-radius)')
  })

  it('DLG-17: a dialog with its own scrolling body does not scroll the panel too', () => {
    expect(rule(shell, '.dlg-panel.dlg-scroll-body')).toContain('overflow: hidden')
    expect(rule(shell, '.dlg-panel.dlg-scroll-body > .dlg-scroll')).toContain('overflow-y: auto')
  })
})

describe('create-table dialog overflow', () => {
  it('caps the large dialog with the shared token, not a hardcoded 90vh', () => {
    expect(rule(shell, '.dlg-lg')).toContain('max-height: var(--dlg-max-h)')
  })

  it('scrolls the form and the room apart, not the whole panel', () => {
    expect(rule(create, '.create-table-body')).toContain('flex: 1 1 auto')
    expect(rule(create, '.create-table-body')).toContain('min-height: 0')
    expect(create).toMatch(/\.create-form,\n\.create-room \{[^}]*overflow-y: auto/)
  })

  it('lays the page out as a flex column so the chrome stays put', () => {
    expect(rule(create, '.create-table-dialog')).toContain('flex-direction: column')
  })
})

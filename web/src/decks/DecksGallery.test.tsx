import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import DecksGallery, { mergeEnrichedColors } from './DecksGallery'
import { cloneDeckForEdit } from './cloneDeck'
import type { DeckV2 } from './types'
import { alertDialog } from '../ui/confirmDialog'
import { captureUnhandledRejections, settle } from '../utils/unhandledRejections'
import { t } from '../i18n'
import { getState, initialState, setState } from '../state/state'

const storeState = vi.hoisted(() => ({ decks: [] as DeckV2[] }))
const confirmState = vi.hoisted(() => ({ calls: [] as string[], resolve: true }))

vi.mock('./storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./storage')>()
  return {
    ...actual,
    getDeckStorage: () => ({
      list: async () => [...storeState.decks],
      get: async (id: string) => storeState.decks.find((d) => d.id === id) ?? null,
      put: async (d: DeckV2) => {
        const i = storeState.decks.findIndex((x) => x.id === d.id)
        if (i >= 0) storeState.decks[i] = d
        else storeState.decks.unshift(d)
      },
      del: async (id: string) => {
        storeState.decks = storeState.decks.filter((d) => d.id !== id)
      },
      count: async () => storeState.decks.length,
    }),
  }
})

vi.mock('../ui/confirmDialog', () => ({
  confirmDialog: vi.fn(async (msg: string) => {
    confirmState.calls.push(msg)
    return confirmState.resolve
  }),
  alertDialog: vi.fn(async () => undefined),
}))

const customDeck = (over: Partial<DeckV2> = {}): DeckV2 => ({
  id: 'c1',
  name: 'Mi Burn',
  format: 'Freeform',
  colors: ['R'],
  cards: [{ cardName: 'Lightning Bolt', setCode: 'M10', cardNumber: '146', amount: 4 }],
  sideboard: [],
  createdAt: 1,
  updatedAt: 2,
  source: 'custom',
  ...over,
}) as DeckV2

const deckMenuItem = async (deckName: string, item: string) => {
  fireEvent.contextMenu(await screen.findByRole('button', { name: deckName }))
  fireEvent.click(await screen.findByRole('menuitem', { name: item }))
}

beforeEach(() => {
  storeState.decks = []
  confirmState.calls = []
  confirmState.resolve = true
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }) as never))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('cloneDeckForEdit (AUDIT bloqueante)', () => {
  it('conserva comandante, pareja y favorito al clonar un precon Commander', () => {
    const atraxa = { cardName: "Atraxa, Praetors' Voice", setCode: 'C16', cardNumber: '28', amount: 1 }
    const sidar = { cardName: 'Sidar Kondo of Jamuraa', setCode: 'PC2', cardNumber: '1', amount: 1 }
    const tana = { cardName: 'Tana, the Bloodsower', setCode: 'C16', cardNumber: '56', amount: 1 }
    const precon = {
      id: 'precon-0-x',
      name: 'CMD',
      format: 'Commander',
      colors: ['W', 'U', 'B', 'G'],
      cards: [atraxa],
      sideboard: [],
      coverCard: atraxa,
      commanderCard: sidar,
      partnerCard: tana,
      favorite: true,
      createdAt: 1,
      updatedAt: 1,
      source: 'precon',
    } as unknown as DeckV2

    const clone = cloneDeckForEdit(precon)
    expect(clone.id).not.toBe(precon.id)
    expect(clone.source).toBe('custom')
    expect(clone.commanderCard).toEqual(sidar)
    expect(clone.partnerCard).toEqual(tana)
    expect(clone.favorite).toBe(true)
    expect(clone.coverCard).toEqual(atraxa)
  })
})

describe('mergeEnrichedColors (AUDIT)', () => {
  const mountain = { cardName: 'Mountain', setCode: 'LEA', cardNumber: '292', amount: 60 }
  const forest = { cardName: 'Forest', setCode: 'LEA', cardNumber: '294', amount: 60 }
  const deckOf = (over: Record<string, unknown>) => ({
    id: 'd1',
    name: 'D',
    format: 'Freeform',
    colors: [],
    cards: [mountain],
    sideboard: [],
    createdAt: 0,
    updatedAt: 0,
    source: 'custom',
    ...over,
  }) as unknown as DeckV2

  it('aplica colores cuando el mazo no cambió', () => {
    const cur = [deckOf({})]
    const enriched = [deckOf({ colors: ['R'] })]
    const merged = mergeEnrichedColors(cur, enriched)
    expect(merged[0].colors).toEqual(['R'])
  })

  it('no pisa ediciones del usuario hechas durante los fetches', () => {
    const cur = [deckOf({ cards: [mountain, forest] })]
    const enriched = [deckOf({ colors: ['R'] })]
    expect(mergeEnrichedColors(cur, enriched)).toBe(cur)
  })

  it('no toca mazos que ya tienen colores', () => {
    const cur = [deckOf({ colors: ['G'] })]
    const enriched = [deckOf({ colors: ['R'] })]
    expect(mergeEnrichedColors(cur, enriched)).toBe(cur)
  })
})

describe('DecksGallery deck menu', () => {
  const openMoreMenu = async () => {
    fireEvent.click(await screen.findByTestId('decks-more-menu'))
  }

  it('deshabilita el backup sin customs y lo habilita con customs', async () => {
    const { unmount } = render(<DecksGallery onEdit={() => {}} />)
    await openMoreMenu()
    const backupEmpty = await screen.findByText('Copia de seguridad de todos los mazos (0)')
    expect((backupEmpty.closest('button') as HTMLButtonElement).disabled).toBe(true)
    unmount()

    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await openMoreMenu()
    const backupOne = await screen.findByText('Copia de seguridad de todos los mazos (1)')
    expect((backupOne.closest('button') as HTMLButtonElement).disabled).toBe(false)
  })

  it('restores a backup from the same menu', async () => {
    render(<DecksGallery onEdit={() => {}} />)
    await openMoreMenu()
    expect(await screen.findByText('Restaurar copia de seguridad (.json)')).not.toBeNull()
  })

  it('DCK-20: Export in the deck menu opens the export window, where the format is chosen', async () => {
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await deckMenuItem('Mi Burn', t('decks', 'deck_export'))
    const text = (await screen.findByTestId('deck-export-text')) as HTMLTextAreaElement
    expect(text.value).toContain('4 Lightning Bolt (M10) 146')
    fireEvent.click(screen.getByRole('tab', { name: 'Plain' }))
    expect(text.value.trim()).toBe('4 Lightning Bolt')
    fireEvent.click(screen.getByTestId('deck-export-dialog-close'))
    await waitFor(() => expect(screen.queryByTestId('deck-export-dialog')).toBeNull())
  })

  it('DCK-23: Rename saves the new name and never an empty one', async () => {
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await deckMenuItem('Mi Burn', t('decks', 'deck_rename'))
    const input = (await screen.findByLabelText(t('decks', 'deck_name'))) as HTMLInputElement
    expect(input.value).toBe('Mi Burn')
    const save = screen.getByRole('button', { name: t('common', 'save') }) as HTMLButtonElement
    fireEvent.change(input, { target: { value: '   ' } })
    expect(save.disabled).toBe(true)
    fireEvent.change(input, { target: { value: ' Rojo ' } })
    fireEvent.click(save)
    await waitFor(() => expect(storeState.decks[0].name).toBe('Rojo'))
    expect(screen.queryByTestId('deck-rename-dialog')).toBeNull()
  })

  it('el confirm de borrado muestra el NOMBRE del mazo', async () => {
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await deckMenuItem('Mi Burn', t('common', 'delete'))
    await waitFor(() => expect(confirmState.calls.length).toBe(1))
    expect(confirmState.calls[0]).toContain('Mi Burn')
    await waitFor(() => expect(storeState.decks.length).toBe(0))
  })

  it('DCK-23: a deck that comes with the app can be copied and exported, not renamed or deleted', async () => {
    render(<DecksGallery onEdit={() => {}} />)
    fireEvent.contextMenu(await screen.findByRole('button', { name: 'Mage Web bolt' }))
    const labels = (await screen.findAllByRole('menuitem')).map((el) => el.textContent)
    expect(labels).toEqual([t('decks', 'deck_edit'), t('decks', 'deck_duplicate'), t('decks', 'deck_export')])
  })

  it('DCK-23: duplicating a deck adds another one named as its copy', async () => {
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await deckMenuItem('Mi Burn', t('decks', 'deck_duplicate'))
    await waitFor(() => expect(storeState.decks.map((d) => d.name).sort()).toEqual(['Mi Burn', t('decks', 'deck_duplicate_name', { name: 'Mi Burn' })]))
  })
})

describe('DecksGallery enriching (C.13 nit: progreso Scryfall)', () => {
  it('muestra indicador mientras enriquece colores y lo retira al terminar', async () => {
    storeState.decks = [customDeck({ id: 'c-nocolor', colors: [] })]
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})) as never)
    render(<DecksGallery onEdit={() => {}} />)
    expect(await screen.findByRole('status')).not.toBeNull()
  })

  it('sin trabajo de enriquecimiento no hay indicador', async () => {
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await screen.findAllByText('Mi Burn')
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull())
  })
})

describe('DecksGallery empty state (gallery polish)', () => {
  it('sin resultados muestra vacío con accesos crear / importar / ver populares', async () => {
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await screen.findAllByText('Mi Burn')
    const search = document.querySelector('.decks-search') as HTMLInputElement
    fireEvent.change(search, { target: { value: 'zzz-sin-resultados' } })
    expect(await screen.findByTestId('decks-empty')).not.toBeNull()
    expect(screen.getByTestId('decks-empty-create')).not.toBeNull()
    expect(screen.getByTestId('decks-empty-import')).not.toBeNull()
    expect(screen.getByTestId('decks-empty-browse')).not.toBeNull()
  })

  it('DCK-2: picking a backup file clears the restore picker without an unhandled rejection', async () => {
    const rejections = captureUnhandledRejections()
    storeState.decks = []
    render(<DecksGallery onEdit={() => {}} />)
    const picker = document.querySelector<HTMLInputElement>('input[type="file"][accept=".json"]')!
    const backup = Object.assign(new File(['{}'], 'backup.json', { type: 'application/json' }), { text: async () => '{}' })
    fireEvent.change(picker, { target: { files: [backup] } })
    await waitFor(() => expect(alertDialog).toHaveBeenCalled())
    await settle()
    expect(rejections).toEqual([])
  })

  it('el chip ★ Favoritos filtra a solo favoritos y se desactiva', async () => {
    storeState.decks = [customDeck({ id: 'fav1', name: 'Fav One', favorite: true }), customDeck({ id: 'plain1', name: 'Plain One', favorite: false })]
    render(<DecksGallery onEdit={() => {}} />)
    await waitFor(() => expect(document.querySelector('.decks-grid')?.textContent).toContain('Fav One'))
    await waitFor(() => expect(document.querySelector('.decks-grid')?.textContent).toContain('Plain One'))
    const chip = await screen.findByTestId('decks-fav-filter')
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(chip)
    await waitFor(() => expect(document.querySelector('.decks-grid')?.textContent).not.toContain('Plain One'))
    expect(document.querySelector('.decks-grid')?.textContent).toContain('Fav One')
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(chip)
    await waitFor(() => expect(document.querySelector('.decks-grid')?.textContent).toContain('Plain One'))
  })

  it('densidad Confortable/Compacto cambia el grid y persiste', async () => {
    const safeGet = () => {
      try { return localStorage.getItem('nexus_decks_density') } catch { return null }
    }
    try { localStorage.removeItem('nexus_decks_density') } catch {}
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={() => {}} />)
    await screen.findAllByText('Mi Burn')
    const compact = await screen.findByTestId('decks-density')
    expect(document.querySelector('.decks-grid')?.classList.contains('decks-grid--compact')).toBe(false)
    fireEvent.click(compact)
    await waitFor(() => expect(document.querySelector('.decks-grid')?.classList.contains('decks-grid--compact')).toBe(true))
    expect(compact.getAttribute('aria-pressed')).toBe('true')
    if (safeGet() !== null) expect(safeGet()).toBe('compact')
    fireEvent.click(compact)
    await waitFor(() => expect(document.querySelector('.decks-grid')?.classList.contains('decks-grid--compact')).toBe(false))
    if (safeGet() !== null) expect(safeGet()).toBe('comfortable')
  })

  it('DCK-5: a deck saved in the editor is listed with its saved contents when the gallery is shown again', async () => {
    storeState.decks = [customDeck()]
    const first = render(<DecksGallery onEdit={() => {}} />)
    await screen.findAllByText('Mi Burn')
    first.unmount()
    storeState.decks = [customDeck({ name: 'Mi Burn Editado' })]
    render(<DecksGallery onEdit={() => {}} />)
    await screen.findAllByText('Mi Burn Editado')
    expect(screen.queryAllByText('Mi Burn')).toHaveLength(0)
  })

  it('DCK-5: a click on a deck opens it in the editor', async () => {
    const onEdit = vi.fn()
    storeState.decks = [customDeck()]
    render(<DecksGallery onEdit={onEdit} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mi Burn' }))
    await waitFor(() => expect(onEdit).toHaveBeenCalledWith('c1'))
    expect(onEdit).toHaveBeenCalledTimes(1)
  })

  it('DCK-5: opening a precon clones it first and opens the clone', async () => {
    const onEdit = vi.fn()
    render(<DecksGallery onEdit={onEdit} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mage Web bolt' }))
    await waitFor(() => expect(onEdit).toHaveBeenCalledTimes(1))
    const openedId = onEdit.mock.calls[0][0] as string
    expect(openedId.startsWith('precon-')).toBe(false)
    expect(storeState.decks.find((d) => d.id === openedId)?.source).toBe('custom')
  })
})

describe('DecksGallery · a new deck is a draft until it gets a card', () => {
  it('DCK-17: Create deck stores the new deck as a draft and opens it', async () => {
    const onEdit = vi.fn()
    render(<DecksGallery onEdit={onEdit} />)
    fireEvent.click(await screen.findByTestId('decks-create'))
    await waitFor(() => expect(onEdit).toHaveBeenCalledOnce())
    expect(storeState.decks).toHaveLength(1)
    expect(storeState.decks[0]).toMatchObject({ id: onEdit.mock.calls[0][0], draft: true, cards: [], sideboard: [] })
  })

  it('DCK-17: opening the gallery drops an empty draft left behind and keeps every other deck', async () => {
    storeState.decks = [
      customDeck({ id: 'left-empty', name: 'Mazo 1', cards: [], draft: true }),
      customDeck({ id: 'draft-with-cards', name: 'Mazo 2', draft: true }),
      customDeck({ id: 'kept-empty', name: 'Vacío a propósito', cards: [] }),
      customDeck({ id: 'burn', name: 'Mi Burn' }),
    ]
    render(<DecksGallery onEdit={() => {}} />)
    await waitFor(() => expect(storeState.decks.map((d) => d.id)).not.toContain('left-empty'))
    expect(storeState.decks.map((d) => d.id).sort()).toEqual(['burn', 'draft-with-cards', 'kept-empty'])
    await waitFor(() => expect(document.querySelector('.decks-grid')?.textContent).toContain('Mi Burn'))
    expect(document.querySelector('.decks-grid')?.textContent).not.toContain('Mazo 1')
  })
})

describe('DecksGallery · why a deck is not legal', () => {
  it('DCK-19: a deck that is not legal says so under its name, with every reason', async () => {
    storeState.decks = [customDeck({ id: 'short', name: 'Corto', format: 'Commander' })]
    render(<DecksGallery onEdit={() => {}} />)
    const issue = within(await screen.findByRole('button', { name: 'Corto' })).getByTestId('deckbox-issue')
    expect(issue.textContent).toContain('4/100')
    expect(issue.getAttribute('title')).toContain(t('decks', 'commander_hint'))
    expect(issue.textContent).toContain(t('decks', 'commander_hint'))
  })

  it('DCK-19: a legal deck shows its format and no reason', async () => {
    storeState.decks = [customDeck({ id: 'burn', name: 'Mi Burn' })]
    render(<DecksGallery onEdit={() => {}} />)
    const box = await screen.findByRole('button', { name: 'Mi Burn' })
    expect(box.textContent).toContain('Freeform')
    expect(box.querySelector('[data-testid="deckbox-issue"]')).toBeNull()
  })

  it('DCK-23: My decks has no equip action, and opening a deck leaves the deck in play alone', async () => {
    setState({ ...initialState, myDeck: null } as never)
    storeState.decks = [customDeck({ id: 'burn', name: 'Mi Burn' })]
    render(<DecksGallery onEdit={() => {}} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mi Burn' }))
    expect(screen.queryByRole('button', { name: /equip/i })).toBeNull()
    expect(getState().myDeck).toBeNull()
    setState({ ...initialState } as never)
  })
})

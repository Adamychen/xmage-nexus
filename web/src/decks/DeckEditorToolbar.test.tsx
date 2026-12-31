import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DeckEditorToolbar, type DeckEditorToolbarProps } from './DeckEditorToolbar'
import type { DeckStacksGroup } from '../state/persistence'
import { t } from '../i18n'

function props(overrides: Partial<DeckEditorToolbarProps> = {}): DeckEditorToolbarProps {
  return {
    drawerOpen: true,
    onToggleDrawer: vi.fn(),
    view: 'piles',
    onViewChange: vi.fn(),
    group: 'type',
    onGroupChange: vi.fn(),
    copies: 'separate',
    onCopiesChange: vi.fn(),
    sort: 'cmc',
    onSortChange: vi.fn(),
    separateCreatures: false,
    onSeparateCreaturesChange: vi.fn(),
    scale: 100,
    onScaleChange: vi.fn(),
    oneColumn: false,
    onOneColumnChange: vi.fn(),
    quickAdd: null,
    ...overrides,
  }
}

const openSelect = (testId: string) => fireEvent.click(screen.getByTestId(testId))
const optionNames = () => screen.getAllByRole('option').map((el) => el.textContent)
const openDisplay = () => fireEvent.click(screen.getByTestId('deck-display'))

describe('DeckEditorToolbar', () => {
  afterEach(() => {
    cleanup()
  })

  it('DCK-5: the five views are tabs, the current one is marked and picking another calls back', () => {
    const onViewChange = vi.fn()
    render(<DeckEditorToolbar {...props({ onViewChange })} />)
    expect(screen.getAllByRole('tab')).toHaveLength(5)
    expect(screen.getByTestId('deck-view-piles').getAttribute('aria-selected')).toBe('true')
    for (const view of ['text', 'table', 'grid', 'images'] as const) {
      fireEvent.click(screen.getByTestId(`deck-view-${view}`))
      expect(onViewChange).toHaveBeenLastCalledWith(view)
    }
  })

  it.each(['text', 'table'] as const)('DCK-5: %s has no copies nor card size', (view) => {
    const { container } = render(<DeckEditorToolbar {...props({ view })} />)
    openDisplay()
    expect(container.querySelector('[data-control="copies"]')).toBeNull()
    expect(screen.queryByRole('slider')).toBeNull()
  })

  it('DCK-25: every grouping is offered in Text as in Piles, and Images draws no groups', () => {
    const onGroupChange = vi.fn()
    const { rerender } = render(<DeckEditorToolbar {...props({ view: 'text', group: 'rarity', onGroupChange })} />)
    expect(screen.getByTestId('deck-group').textContent).toContain(t('decks', 'group_rarity'))
    openSelect('deck-group')
    expect(screen.getAllByRole('option')).toHaveLength(7)
    fireEvent.click(screen.getByRole('option', { name: t('decks', 'group_cmc') }))
    expect(onGroupChange).toHaveBeenCalledWith('cmc')

    rerender(<DeckEditorToolbar {...props({ view: 'images' })} />)
    expect((screen.getByTestId('deck-group') as HTMLButtonElement).disabled).toBe(true)
  })

  it('DCK-25: Text can be laid out in columns or in one column', () => {
    const onOneColumnChange = vi.fn()
    render(<DeckEditorToolbar {...props({ view: 'text', onOneColumnChange })} />)
    openDisplay()
    fireEvent.click(screen.getByRole('tab', { name: t('decks', 'layout_one') }))
    expect(onOneColumnChange).toHaveBeenCalledWith(true)
  })

  it('DCK-12: the Card search toggle shows whether the catalogue is open and calls back', () => {
    const onToggleDrawer = vi.fn()
    const { rerender } = render(<DeckEditorToolbar {...props({ onToggleDrawer })} />)
    const toggle = () => screen.getByRole('button', { name: t('decks', 'card_search') })
    expect(toggle().getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(toggle())
    expect(onToggleDrawer).toHaveBeenCalledTimes(1)
    rerender(<DeckEditorToolbar {...props({ drawerOpen: false, onToggleDrawer })} />)
    expect(toggle().getAttribute('aria-expanded')).toBe('false')
  })

  it('DCK-15: Group offers the basic groupings, then colour identity and EDH power, then free', () => {
    render(<DeckEditorToolbar {...props()} />)
    openSelect('deck-group')
    expect(optionNames()).toEqual([
      t('decks', 'group_type'), t('decks', 'group_cmc'), t('decks', 'group_color'), t('decks', 'group_rarity'),
      t('decks', 'group_identity'), t('decks', 'group_edh'), t('decks', 'group_free'),
    ])
  })

  it('DCK-6: Sort picks mana value or name order and calls back', () => {
    const onSortChange = vi.fn()
    render(<DeckEditorToolbar {...props({ onSortChange })} />)
    expect(screen.getByTestId('deck-sort').textContent).toContain(t('decks', 'sort_cmc'))
    openSelect('deck-sort')
    fireEvent.click(screen.getByRole('option', { name: t('decks', 'sort_name') }))
    expect(onSortChange).toHaveBeenCalledWith('name')
  })

  it('DCK-8: Copies picks separate or together and calls back', () => {
    const onCopiesChange = vi.fn()
    render(<DeckEditorToolbar {...props({ onCopiesChange })} />)
    openDisplay()
    expect(screen.getByRole('tab', { name: t('decks', 'copies_separate') }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('tab', { name: t('decks', 'copies_together') }))
    expect(onCopiesChange).toHaveBeenCalledWith('together')
  })

  it('DCK-1: the card size slider runs from 50% to 200% in steps of 10 and calls back with the value', () => {
    const onScaleChange = vi.fn()
    render(<DeckEditorToolbar {...props({ onScaleChange })} />)
    openDisplay()
    const slider = screen.getByRole('slider', { name: t('decks', 'grid_size') }) as HTMLInputElement
    expect(slider.min).toBe('50')
    expect(slider.max).toBe('200')
    expect(slider.step).toBe('10')
    expect(slider.getAttribute('aria-valuetext')).toBe('100%')

    fireEvent.change(slider, { target: { value: '150' } })
    expect(onScaleChange).toHaveBeenCalledWith(150)
  })

  it.each<DeckStacksGroup>(['cmc', 'color', 'rarity', 'identity', 'edh'])('DCK-16: separate creatures is offered for the %s grouping', (group) => {
    render(<DeckEditorToolbar {...props({ group })} />)
    openDisplay()
    expect(document.querySelector('[data-control="separate-creatures"]')).not.toBeNull()
  })

  it.each<DeckStacksGroup>(['type', 'free'])('DCK-16: separate creatures is hidden for the %s grouping', (group) => {
    render(<DeckEditorToolbar {...props({ group })} />)
    openDisplay()
    expect(document.querySelector('[data-control="separate-creatures"]')).toBeNull()
  })

  it('DCK-16: separate creatures is hidden outside Piles', () => {
    render(<DeckEditorToolbar {...props({ group: 'cmc', view: 'text' })} />)
    openDisplay()
    expect(document.querySelector('[data-control="separate-creatures"]')).toBeNull()
  })

  it.each([false, true])('DCK-16: separate creatures at %s calls back with the opposite', (separateCreatures) => {
    const onSeparateCreaturesChange = vi.fn()
    render(<DeckEditorToolbar {...props({ group: 'cmc', separateCreatures, onSeparateCreaturesChange })} />)
    openDisplay()
    fireEvent.click(screen.getByLabelText(t('decks', 'toggle_separate_creatures')))
    expect(onSeparateCreaturesChange).toHaveBeenCalledWith(!separateCreatures)
  })
})

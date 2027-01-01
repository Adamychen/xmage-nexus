import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import HelpWikiModal from './HelpWikiModal'

describe('HelpWikiModal', () => {
  afterEach(cleanup)
  it('renders with glossary tab active and lists keywords', () => {
    const onClose = vi.fn()
    render(<HelpWikiModal onClose={onClose} />)

    expect(screen.getByText('Wiki de Reglas y Glosario MTG')).toBeDefined()
    expect(screen.getByPlaceholderText(/Buscar palabra clave/i)).toBeDefined()
    expect(screen.getAllByText(/Flying/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Volar/i).length).toBeGreaterThan(0)
  })

  it('filters keywords based on search input', () => {
    const onClose = vi.fn()
    render(<HelpWikiModal onClose={onClose} />)

    const searchInput = screen.getByPlaceholderText(/Buscar palabra clave/i)
    fireEvent.change(searchInput, { target: { value: 'Trample' } })

    expect(screen.getAllByText(/Trample/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Arrollar/i).length).toBeGreaterThan(0)
    expect(screen.queryByText(/^Flying$/i)).toBeNull()
  })

  it('KEY-8: switches between tabs (Phases and Shortcuts)', () => {
    const onClose = vi.fn()
    render(<HelpWikiModal onClose={onClose} />)

    // Switch to Phases tab
    const phasesTabBtn = screen.getByRole('tab', { name: /Fases y Prioridad/i })
    fireEvent.click(phasesTabBtn)

    expect(screen.getAllByText(/Enderezar/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Combate — Ataca/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Pila — Último/i).length).toBeGreaterThan(0)

    // Switch to Shortcuts tab
    const shortcutsTabBtn = screen.getByRole('tab', { name: /Atajos y Controles/i })
    fireEvent.click(shortcutsTabBtn)

    expect(screen.getAllByText('Espacio').length).toBeGreaterThan(0)
    expect(screen.getByText('1–9')).toBeDefined()
    expect(screen.getByText(/elegir la respuesta numerada/i)).toBeDefined()
    expect(screen.getAllByText(/Pasar Prioridad/i).length).toBeGreaterThan(0)
  })

  it('renders each phases section under a heading and keeps the close control focusable', () => {
    render(<HelpWikiModal onClose={vi.fn()} />)

    fireEvent.click(screen.getByRole('tab', { name: /Fases y Prioridad/i }))

    const headings = screen.getAllByRole('heading', { level: 3 })
    expect(headings).toHaveLength(2)
    expect(headings[0].textContent).toMatch(/Fases y Prioridad/i)

    const closeBtn = screen.getByTitle(/Cerrar/i)
    expect(closeBtn.tagName).toBe('BUTTON')
    expect(closeBtn.tabIndex).toBeGreaterThanOrEqual(0)
  })

  it('calls onClose when clicking close button or Entendido', () => {
    const onClose = vi.fn()
    render(<HelpWikiModal onClose={onClose} />)

    const closeBtn = screen.getByTitle(/Cerrar/i)
    fireEvent.click(closeBtn)
    expect(onClose).toHaveBeenCalledTimes(1)

    const understoodBtn = screen.getByRole('button', { name: 'Listo' })
    fireEvent.click(understoodBtn)
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

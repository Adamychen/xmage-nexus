// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import LoginScreen, { contributorsByWork } from './LoginScreen'
import { doConnect } from '../state/gateway'
import { setState } from '../state/state'
import { saveConn, loadConn } from '../state/persistence'

vi.mock('../state/gateway', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../state/gateway')>()),
  doConnect: vi.fn(() => Promise.resolve()),
}))

function portInputs(container: HTMLElement) {
  const [proxy, server] = Array.from(container.querySelectorAll<HTMLInputElement>('.network-field-port input'))
  return { proxy, server }
}

function submit(container: HTMLElement) {
  fireEvent.submit(container.querySelector('form')!)
}

describe('LoginScreen ports', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setState({ phase: 'idle', error: null } as never)
  })

  afterEach(() => {
    cleanup()
  })

  it('LBY-1: an empty server port is not replaced by 17171: it warns and does not connect', () => {
    const { container } = render(<LoginScreen />)
    const { server } = portInputs(container)
    fireEvent.change(server, { target: { value: '' } })
    expect(server.value).toBe('')
    submit(container)
    expect(doConnect).not.toHaveBeenCalled()
    expect(container.querySelector('.error-box')?.textContent).toMatch(/65535/)
  })

  it('LBY-1: the proxy port can be cleared and retyped (does not snap back to 8787)', () => {
    const { container } = render(<LoginScreen />)
    const { proxy } = portInputs(container)
    fireEvent.change(proxy, { target: { value: '' } })
    expect(proxy.value).toBe('')
    fireEvent.change(proxy, { target: { value: '9000' } })
    expect(proxy.value).toBe('9000')
  })

  it('LBY-1: rejects ports outside 1-65535 without connecting', () => {
    const { container } = render(<LoginScreen />)
    const { proxy, server } = portInputs(container)
    fireEvent.change(server, { target: { value: '70000' } })
    submit(container)
    expect(doConnect).not.toHaveBeenCalled()

    fireEvent.change(server, { target: { value: '17172' } })
    fireEvent.change(proxy, { target: { value: '0' } })
    submit(container)
    expect(doConnect).not.toHaveBeenCalled()
    expect(container.querySelector('.error-box')?.textContent).toMatch(/65535/)
  })

  it('LBY-1: valid ports connect with those ports', () => {
    const { container } = render(<LoginScreen />)
    const { proxy, server } = portInputs(container)
    fireEvent.change(proxy, { target: { value: '8790' } })
    fireEvent.change(server, { target: { value: '17172' } })
    submit(container)
    expect(doConnect).toHaveBeenCalledWith(expect.any(String), 8790, expect.any(String), 17172, expect.any(String), expect.any(String), expect.anything(), expect.anything())
  })
})

describe('LoginScreen contributors', () => {
  afterEach(() => {
    cleanup()
  })

  it('LBY-16: lists every contributor in a box beside the card, without taking clicks', () => {
    const { getByTestId } = render(<LoginScreen />)
    const box = getByTestId('login-contributors')
    expect(box.querySelector('h2')?.textContent).toBeTruthy()
    const names = Array.from(box.querySelectorAll('li')).map((li) => li.textContent)
    expect(names).toEqual(['Adamychen', 'DarioBarrabinoDev', 'NovaGlow'])
  })

  it('LBY-16: the names are listed by how much each one has worked on the client', () => {
    expect(contributorsByWork([
      { name: 'Few', commits: 3 },
      { name: 'Most', commits: 300 },
      { name: 'Some', commits: 30 },
    ])).toEqual(['Most', 'Some', 'Few'])
    // A tie reads in alphabetical order, so the list never depends on where a name was typed.
    expect(contributorsByWork([
      { name: 'Zoe', commits: 10 },
      { name: 'Ada', commits: 10 },
    ])).toEqual(['Ada', 'Zoe'])
    // And the real list is already in that order on screen.
    // The real list, in the order the repository puts it: one person commits under several names
    // and emails, and reading them as separate people is what once credited a name with another
    // person's work.
    expect(contributorsByWork()).toEqual(['Adamychen', 'DarioBarrabinoDev', 'NovaGlow'])
  })
})

describe('LoginScreen saved connection', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('LBY-17: reopening with a saved connection leaves the password field empty', () => {
    vi.stubEnv('DEV', false)
    saveConn({ wsHost: 'localhost', proxyPort: 8787, serverHost: 'localhost', port: 17171, username: 'alice', password: 'secret' })
    const { getByTestId, unmount } = render(<LoginScreen />)
    expect((getByTestId('login-password') as HTMLInputElement).value).toBe('')
    expect(loadConn()?.password).toBe('')
    unmount()
  })

  it('LBY-17: a password typed before leaving is not restored on remount', () => {
    vi.stubEnv('DEV', false)
    saveConn({ wsHost: 'localhost', proxyPort: 8787, serverHost: 'localhost', port: 17171, username: 'alice', password: 'secret' })
    const first = render(<LoginScreen />)
    fireEvent.change(first.getByTestId('login-password'), { target: { value: 'typed-later' } })
    first.unmount()
    const { getByTestId } = render(<LoginScreen />)
    expect((getByTestId('login-password') as HTMLInputElement).value).toBe('')
  })
})

describe('LoginScreen flag picker', () => {
  afterEach(() => {
    cleanup()
  })

  it('CTL-3: the country picker opens with a search box and a typed country becomes the flag', () => {
    const { container, getByTestId } = render(<LoginScreen />)
    fireEvent.click(getByTestId('login-flag'))
    const search = screen.getByRole('combobox', { name: 'Buscar...' })
    expect(document.activeElement).toBe(search)
    fireEvent.change(search, { target: { value: 'japon' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(getByTestId('login-flag').textContent).toContain('Japón')
    expect(container.querySelector('.country-flag-icon')?.getAttribute('alt')).toBe('JP')
  })
})

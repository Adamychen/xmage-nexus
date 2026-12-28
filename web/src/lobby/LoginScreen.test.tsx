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

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() { return m.size },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => { m.set(k, String(v)) },
    removeItem: (k) => { m.delete(k) },
    key: (i) => [...m.keys()][i] ?? null,
  }
}

beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
afterEach(() => { vi.unstubAllGlobals() })

function customServer(address = 'mage.example.com') {
  fireEvent.click(screen.getByTestId('login-server-current'))
  fireEvent.click(screen.getByTestId('login-preset-custom'))
  fireEvent.change(field('login-server-host'), { target: { value: address } })
  return { proxy: field('login-proxy-port'), server: field('login-port') }
}

const field = (id: string) => screen.getByTestId(id) as HTMLInputElement

function choose(preset: string) {
  fireEvent.click(screen.getByTestId('login-server-current'))
  fireEvent.click(screen.getByTestId(`login-preset-${preset}`))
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
    const { server } = customServer()
    fireEvent.change(server, { target: { value: '' } })
    expect(server.value).toBe('')
    submit(container)
    expect(doConnect).not.toHaveBeenCalled()
    expect(container.querySelector('.error-box')?.textContent).toMatch(/65535/)
  })

  it('LBY-1: the proxy port can be cleared and retyped (does not snap back to 8787)', () => {
    render(<LoginScreen />)
    const { proxy } = customServer()
    fireEvent.change(proxy, { target: { value: '' } })
    expect(proxy.value).toBe('')
    fireEvent.change(proxy, { target: { value: '9000' } })
    expect(proxy.value).toBe('9000')
  })

  it('LBY-1: rejects ports outside 1-65535 without connecting', () => {
    const { container } = render(<LoginScreen />)
    const { proxy, server } = customServer()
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
    const { proxy, server } = customServer()
    fireEvent.change(proxy, { target: { value: '8790' } })
    fireEvent.change(server, { target: { value: '17172' } })
    submit(container)
    expect(doConnect).toHaveBeenCalledWith(expect.any(String), 8790, expect.any(String), 17172, expect.any(String), expect.any(String), expect.anything(), expect.anything())
  })
})

describe('LoginScreen server picker', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    setState({ phase: 'idle', error: null } as never)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
    window.history.replaceState(null, '', '/')
  })

  const target = () => vi.mocked(doConnect).mock.calls.at(-1)?.slice(0, 4)

  it('LBY-39: only the chosen server shows, and "Change" lists every one with a line that explains it', () => {
    render(<LoginScreen />)
    expect(screen.queryByTestId('login-preset-official')).toBeNull()
    fireEvent.click(screen.getByTestId('login-server-current'))
    for (const id of ['official', 'xdhs', 'custom', 'local']) {
      const option = screen.getByTestId(`login-preset-${id}`)
      expect(option.querySelector('.server-option-name')?.textContent).toBeTruthy()
      expect(option.querySelector('.server-option-desc')?.textContent).toBeTruthy()
    }
    fireEvent.click(screen.getByTestId('login-preset-official'))
    expect(screen.queryByTestId('login-preset-xdhs')).toBeNull()
    expect(screen.getByTestId('login-server-current').textContent).toContain('xmage.today')
    expect(document.activeElement).toBe(screen.getByTestId('login-server-current'))
  })

  it('LBY-39: Escape folds the list without changing the server', () => {
    render(<LoginScreen />)
    choose('official')
    fireEvent.click(screen.getByTestId('login-server-current'))
    fireEvent.keyDown(screen.getByTestId('login-preset-official'), { key: 'Escape' })
    expect(screen.getByTestId('login-server').dataset.preset).toBe('official')
    expect(screen.queryByTestId('login-preset-xdhs')).toBeNull()
  })

  it('LBY-39: another server opens its address in place and puts the cursor there', () => {
    render(<LoginScreen />)
    choose('custom')
    expect(document.activeElement).toBe(field('login-server-host'))
    expect(field('login-server-host').value).toBe('')
  })

  it('LBY-39: pasting host:port fills the address and the port', () => {
    const { container } = render(<LoginScreen />)
    choose('custom')
    fireEvent.paste(field('login-server-host'), { clipboardData: { getData: () => ' mage.example.com:13370 ' } })
    expect(field('login-server-host').value).toBe('mage.example.com')
    expect(field('login-port').value).toBe('13370')
    submit(container)
    expect(target()).toEqual(['localhost', 8787, 'mage.example.com', 13370])
  })

  it('LBY-39: host:port typed by hand is split when connecting with Enter', () => {
    const { container } = render(<LoginScreen />)
    customServer('mage.example.com:13370')
    submit(container)
    expect(target()).toEqual(['localhost', 8787, 'mage.example.com', 13370])
  })

  it('LBY-39: without an address it says so and does not connect to the proxy host instead', () => {
    const { container } = render(<LoginScreen />)
    choose('custom')
    submit(container)
    expect(doConnect).not.toHaveBeenCalled()
    expect(field('login-server-host').getAttribute('aria-invalid')).toBe('true')
    expect(container.querySelector('.error-box')?.textContent).toBeTruthy()
  })

  it('LBY-39: the last other server comes back after playing on another one', () => {
    const first = render(<LoginScreen />)
    customServer('mage.example.com:13370')
    submit(first.container)
    choose('official')
    submit(first.container)
    first.unmount()
    render(<LoginScreen />)
    choose('custom')
    expect(field('login-server-host').value).toBe('mage.example.com')
    expect(field('login-port').value).toBe('13370')
  })

  it('LBY-40: the proxy is out of sight unless the server is another one or the proxy is not the usual', () => {
    render(<LoginScreen />)
    choose('official')
    expect(screen.queryByTestId('login-proxy')).toBeNull()
    choose('custom')
    expect(screen.getByTestId('login-proxy')).toBeTruthy()
    cleanup()
    window.history.replaceState(null, '', '/?proxy=proxy.example.com:9000&server=beta.xmage.today:17171')
    render(<LoginScreen />)
    expect(screen.getByTestId('login-server').dataset.preset).toBe('official')
    expect(screen.getByTestId('login-proxy').textContent).toContain('proxy.example.com:9000')
  })

  it('LBY-40: a proxy named by the link stays when choosing another server', () => {
    window.history.replaceState(null, '', '/?proxyPort=8789')
    const { container } = render(<LoginScreen />)
    customServer()
    submit(container)
    expect(target()).toEqual(['localhost', 8789, 'mage.example.com', 17171])
  })

  it('LBY-40: the proxy fields stay while they are edited back to the usual ones', () => {
    window.history.replaceState(null, '', '/?proxyPort=8789&server=beta.xmage.today')
    render(<LoginScreen />)
    fireEvent.change(field('login-proxy-port'), { target: { value: '8787' } })
    expect(field('login-proxy-port').value).toBe('8787')
  })

  it('LBY-41: the public web does not offer this computer and reaches every server through its own proxies', () => {
    vi.stubEnv('VITE_DEFAULT_PROXY_HOST', 'wss://ws.example.com')
    vi.stubEnv('VITE_DEFAULT_PROXY_PORT', '443')
    vi.stubEnv('VITE_DEFAULT_XDHS_PROXY_HOST', 'wss://xdhs.example.com')
    vi.stubEnv('VITE_DEFAULT_XDHS_PROXY_PORT', '443')
    vi.stubEnv('VITE_DEFAULT_SERVER_HOST', 'beta.xmage.today')
    const { container } = render(<LoginScreen />)
    expect(screen.getByTestId('login-server').dataset.preset).toBe('official')
    fireEvent.click(screen.getByTestId('login-server-current'))
    expect(screen.queryByTestId('login-preset-local')).toBeNull()
    fireEvent.click(screen.getByTestId('login-preset-xdhs'))
    submit(container)
    expect(target()).toEqual(['wss://xdhs.example.com', 443, 'mage.xdhs.net', 17171])
    customServer()
    submit(container)
    expect(target()).toEqual(['wss://ws.example.com', 443, 'mage.example.com', 17171])
  })

  const sentPassword = () => vi.mocked(doConnect).mock.calls.at(-1)?.[5]
  const typePassword = () => fireEvent.change(field('login-password'), { target: { value: 'secret' } })

  it('LBY-3: the official server has no password field; leaving it brings an empty one back', () => {
    const { container } = render(<LoginScreen />)
    choose('xdhs')
    typePassword()
    choose('official')
    expect(screen.queryByTestId('login-password')).toBeNull()
    submit(container)
    expect(sentPassword()).toBe('')
    for (const preset of ['xdhs', 'custom', 'local']) {
      choose(preset)
      expect(field('login-password').value).toBe('')
      expect(field('login-password').disabled).toBe(false)
      typePassword()
      choose('official')
      expect(screen.queryByTestId('login-password')).toBeNull()
    }
    choose('xdhs')
    typePassword()
    submit(container)
    expect(sentPassword()).toBe('secret')
  })

  it.each(['beta.xmage.today', 'beta.xmage.today:', 'beta.xmage.today:17172', 'Beta.XMage.Today'])(
    'LBY-3: the official host typed as another server (%s) has no password field and gets no password', (address) => {
      const { container } = render(<LoginScreen />)
      choose('custom')
      typePassword()
      fireEvent.change(field('login-server-host'), { target: { value: address } })
      expect(screen.queryByTestId('login-password')).toBeNull()
      submit(container)
      expect(sentPassword()).toBe('')
    })

  it('LBY-3: a link to the official server opens the login without the password field', () => {
    window.history.replaceState(null, '', '/?server=beta.xmage.today:17172')
    render(<LoginScreen />)
    expect(screen.queryByTestId('login-password')).toBeNull()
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

import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import SetupWizard from './SetupWizard'
import { isSetupDone } from './setupFlag'
import { loadConn, type ConnectionInfo } from '../state/persistence'

const mockStorage: Record<string, string> = {}

beforeEach(() => {
  for (const k of Object.keys(mockStorage)) delete mockStorage[k]
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => mockStorage[key] ?? null,
    setItem: (key: string, value: string) => {
      mockStorage[key] = value
    },
    removeItem: (key: string) => {
      delete mockStorage[key]
    },
    clear: () => {
      for (const k of Object.keys(mockStorage)) delete mockStorage[k]
    },
  })
  try { localStorage.removeItem('mage-web-conn') } catch {}
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

function next(times = 1) {
  for (let i = 0; i < times; i++) fireEvent.click(screen.getByTestId('setup-next'))
}

describe('SetupWizard', () => {
  it('walks the six steps with back/next and a live counter', () => {
    render(<SetupWizard onClose={() => {}} />)
    expect(screen.getByTestId('setup-wizard')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('1')
    expect(screen.getByTestId('settings-ui-lang')).toBeTruthy()

    next()
    expect(screen.getByTestId('setup-username')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('2')

    next()
    expect(screen.getByTestId('setup-preset-official')).toBeTruthy()
    fireEvent.click(screen.getByTestId('setup-back'))
    expect(screen.getByTestId('setup-username')).toBeTruthy()
    next(2)
    expect(screen.getByTestId('option-switch-boardSpotlight')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('4')

    next()
    expect(screen.getByTestId('settings-sound-card')).toBeTruthy()

    next()
    expect(screen.getByTestId('setup-enter')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('6')
  })

  it('SET-13: every step opens at its top, not where the previous step was scrolled', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(3)
    const boardBody = screen.getByTestId('setup-body')
    boardBody.scrollTop = 900
    next()
    expect(screen.getByTestId('settings-sound-card')).toBeTruthy()
    const soundBody = screen.getByTestId('setup-body')
    expect(soundBody).not.toBe(boardBody)
    expect(soundBody.scrollTop).toBe(0)
  })

  it('skip marks setup done and leaves the login connection intact', () => {
    const onClose = vi.fn()
    const seen: Event[] = []
    const listener = (e: Event) => seen.push(e)
    window.addEventListener('nexus:setup-conn', listener)
    try {
      render(<SetupWizard onClose={onClose} />)
      fireEvent.click(screen.getByTestId('setup-skip'))
    } finally {
      window.removeEventListener('nexus:setup-conn', listener)
    }
    expect(isSetupDone()).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(loadConn()).toBeNull()
    expect(seen).toHaveLength(0)
  })

  it('finish saves identity+server, notifies login and closes', () => {
    const onClose = vi.fn()
    const seen: Event[] = []
    const listener = (e: Event) => seen.push(e)
    window.addEventListener('nexus:setup-conn', listener)
    try {
      render(<SetupWizard onClose={onClose} />)
      next()
      fireEvent.change(screen.getByTestId('setup-username'), { target: { value: 'nuevo' } })
      next()
      fireEvent.click(screen.getByTestId('setup-preset-official'))
      next(3)
      fireEvent.click(screen.getByTestId('setup-enter'))
    } finally {
      window.removeEventListener('nexus:setup-conn', listener)
    }
    expect(isSetupDone()).toBe(true)
    expect(onClose).toHaveBeenCalledTimes(1)
    const saved = loadConn()
    expect(saved?.username).toBe('nuevo')
    expect(saved?.serverHost).toBe('beta.xmage.today')
    expect(seen).toHaveLength(1)
  })

  it('LBY-1: custom server preset reveals network fields', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    expect(screen.queryByTestId('setup-server-host')).toBeNull()
    fireEvent.click(screen.getByTestId('setup-preset-custom'))
    expect(screen.getByTestId('setup-proxy-host')).toBeTruthy()
    expect(screen.getByTestId('setup-server-host')).toBeTruthy()
    expect(screen.getByTestId('setup-port')).toBeTruthy()
  })

  it('LBY-1: saves the proxy port typed for a custom server', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    fireEvent.click(screen.getByTestId('setup-preset-custom'))
    fireEvent.change(screen.getByTestId('setup-server-host'), { target: { value: 'mage.example.com' } })
    fireEvent.change(screen.getByTestId('setup-proxy-port'), { target: { value: '8800' } })
    next(3)
    fireEvent.click(screen.getByTestId('setup-enter'))
    expect(loadConn()?.proxyPort).toBe(8800)
  })

  it('LBY-1: refuses an out-of-range port on a custom server instead of replacing it', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    fireEvent.click(screen.getByTestId('setup-preset-custom'))
    fireEvent.change(screen.getByTestId('setup-server-host'), { target: { value: 'mage.example.com' } })
    fireEvent.change(screen.getByTestId('setup-port'), { target: { value: '99999' } })
    next()
    expect(screen.getByTestId('setup-preset-custom')).toBeTruthy()
    expect(screen.getByTestId('setup-server-port-error')).toBeTruthy()
    expect(screen.queryByTestId('setup-counter')?.textContent).toContain('3')
  })

  it('LBY-1: refuses a non-numeric proxy port', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    fireEvent.click(screen.getByTestId('setup-preset-custom'))
    fireEvent.change(screen.getByTestId('setup-server-host'), { target: { value: 'mage.example.com' } })
    fireEvent.change(screen.getByTestId('setup-proxy-port'), { target: { value: 'abc' } })
    next()
    expect(screen.getByTestId('setup-proxy-port-error')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('3')
  })

  it('LBY-39: another server without an address does not leave the step', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    fireEvent.click(screen.getByTestId('setup-preset-custom'))
    next()
    expect(screen.getByTestId('setup-server-host-error')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('3')
  })

  it('LBY-39: an address typed as host:port is saved as both and shown in the summary', () => {
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    fireEvent.click(screen.getByTestId('setup-preset-custom'))
    fireEvent.change(screen.getByTestId('setup-server-host'), { target: { value: 'mage.example.com:13370' } })
    next(3)
    expect(screen.getByTestId('setup-body').textContent).toContain('mage.example.com:13370')
    fireEvent.click(screen.getByTestId('setup-enter'))
    expect(loadConn()).toMatchObject({ serverHost: 'mage.example.com', port: 13370 })
  })

  it('LBY-41: on the public web the official server is reached through the web\'s proxy, not this computer', () => {
    vi.stubEnv('VITE_DEFAULT_PROXY_HOST', 'wss://ws.example.com')
    vi.stubEnv('VITE_DEFAULT_PROXY_PORT', '443')
    vi.stubEnv('VITE_DEFAULT_SERVER_HOST', 'beta.xmage.today')
    render(<SetupWizard onClose={() => {}} />)
    next(2)
    expect(screen.queryByTestId('setup-preset-local')).toBeNull()
    expect(screen.getByTestId('setup-preset-official').getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByTestId('setup-preset-official'))
    next(3)
    fireEvent.click(screen.getByTestId('setup-enter'))
    expect(loadConn()).toMatchObject({ wsHost: 'wss://ws.example.com', proxyPort: 443, serverHost: 'beta.xmage.today' })
  })

  it('✕ close button closes without saving or marking setup done', () => {
    const onClose = vi.fn()
    render(<SetupWizard onClose={onClose} />)
    next()
    fireEvent.change(screen.getByTestId('setup-username'), { target: { value: 'sin-guardar' } })
    fireEvent.click(screen.getByTestId('setup-wizard-close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(isSetupDone()).toBe(false)
    expect(loadConn()).toBeNull()
  })

  it('close button sits in the top-right corner, after the step counter', () => {
    render(<SetupWizard onClose={() => {}} />)
    const close = screen.getByTestId('setup-wizard-close')
    const counter = screen.getByTestId('setup-counter')
    const row = close.parentElement
    expect(row).toBe(counter.parentElement?.parentElement)
    expect(row?.lastElementChild).toBe(close)
    expect(counter.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('Escape closes without saving (topmost-modal aware)', () => {
    const onClose = vi.fn()
    render(<SetupWizard onClose={onClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(isSetupDone()).toBe(false)
  })

  it('LBY-3: the official server has no password field; leaving it brings an empty one back', () => {
    const sent: string[] = []
    const listener = (e: Event) => sent.push((e as CustomEvent<ConnectionInfo>).detail.password)
    const password = () => screen.getByTestId('setup-password') as HTMLInputElement
    window.addEventListener('nexus:setup-conn', listener)
    try {
      render(<SetupWizard onClose={() => {}} />)
      next()
      fireEvent.change(password(), { target: { value: 'secret' } })
      next()
      fireEvent.click(screen.getByTestId('setup-preset-official'))
      fireEvent.click(screen.getByTestId('setup-back'))
      expect(screen.queryByTestId('setup-password')).toBeNull()

      next()
      fireEvent.click(screen.getByTestId('setup-preset-xdhs'))
      fireEvent.click(screen.getByTestId('setup-back'))
      expect(password().value).toBe('')
      expect(password().disabled).toBe(false)

      fireEvent.change(password(), { target: { value: 'secret' } })
      next()
      fireEvent.click(screen.getByTestId('setup-preset-custom'))
      fireEvent.change(screen.getByTestId('setup-server-host'), { target: { value: 'Beta.XMage.Today:17172' } })
      next(3)
      fireEvent.click(screen.getByTestId('setup-enter'))
    } finally {
      window.removeEventListener('nexus:setup-conn', listener)
    }
    expect(sent).toEqual([''])
  })

  it('bloquea avanzar con el nombre vacío y lo exige al entrar (AUDIT)', () => {
    render(<SetupWizard onClose={() => {}} />)
    next()
    fireEvent.change(screen.getByTestId('setup-username'), { target: { value: '   ' } })
    fireEvent.click(screen.getByTestId('setup-next'))
    expect(screen.getByTestId('setup-username-error')).toBeTruthy()
    expect(screen.getByTestId('setup-counter').textContent).toContain('2')
    fireEvent.change(screen.getByTestId('setup-username'), { target: { value: 'audit' } })
    expect(screen.queryByTestId('setup-username-error')).toBeNull()
    fireEvent.click(screen.getByTestId('setup-next'))
    expect(screen.getByTestId('setup-counter').textContent).toContain('3')
  })
})

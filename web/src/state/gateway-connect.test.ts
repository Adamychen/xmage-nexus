import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALREADY_CONNECTED_RETRIES, doConnect, getGateway, reset } from './gateway'
import { loadResumeToken, saveResumeToken, type ConnectionInfo } from './persistence'
import { getState } from './state'
import * as cmds from '../net/commands'
import { gameEventOrder, noteGameEvent } from './gameUtils'
import { t } from '../i18n'

vi.mock('../net/commands', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../net/commands')>()
  return {
    ...actual,
    setGateway: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    getRoomChatId: vi.fn(),
    updatePreferences: vi.fn(),
  }
})

class FakeWebSocket {
  static CONNECTING = 0
  static OPEN = 1
  static CLOSING = 2
  static CLOSED = 3
  static instances: FakeWebSocket[] = []

  readonly url: string
  readyState = FakeWebSocket.CONNECTING
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: unknown }) => void) | null = null
  onclose: ((ev: { reason?: string; code?: number }) => void) | null = null
  onerror: (() => void) | null = null

  constructor(url: string) {
    this.url = url
    FakeWebSocket.instances.push(this)
  }

  send(data: string) {
    this.sent.push(data)
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED
  }

  triggerOpen() {
    this.readyState = FakeWebSocket.OPEN
    this.onopen?.()
  }

  triggerMessage(data: string) {
    this.onmessage?.({ data })
  }
}

describe('doConnect — intentos concurrentes', () => {
  beforeEach(() => {
    FakeWebSocket.instances = []
    vi.useFakeTimers()
    vi.stubGlobal('WebSocket', FakeWebSocket)
    reset()
    vi.mocked(cmds.connect).mockReset().mockResolvedValue({ ok: true } as never)
    vi.mocked(cmds.disconnect).mockReset().mockResolvedValue({ ok: true } as never)
    vi.mocked(cmds.getRoomChatId).mockReset().mockResolvedValue('room-1')
    vi.mocked(cmds.updatePreferences).mockReset().mockResolvedValue({ ok: true } as never)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('dedupe el doble montaje de StrictMode: un solo WS y un solo login, sin error tardío', async () => {
    const first = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    const second = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    expect(second).toBe(first)
    expect(FakeWebSocket.instances).toHaveLength(1)

    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await first
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeNull()
    expect(cmds.connect).toHaveBeenCalledTimes(1)

    // el timeout del intento descartado ya no puede volver al login
    await vi.advanceTimersByTimeAsync(6000)
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeNull()
  })

  it('usa la URL completa cuando el host del proxy trae esquema', async () => {
    const p = doConnect('wss://nexus.example.com', 443, 'beta.xmage.today', 17171, 'u', 'p')
    expect(FakeWebSocket.instances[0].url).toBe('wss://nexus.example.com')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await p
    expect(getState().phase).toBe('lobby')
  })

  it('un intento anterior que expira no pisa el estado del intento vigente', async () => {
    const slow = doConnect('slow-host', 8787, 'localhost', 17171, 'u', 'p')
    const fast = doConnect('fast-host', 8788, 'localhost', 17171, 'u', 'p')
    expect(FakeWebSocket.instances).toHaveLength(2)

    FakeWebSocket.instances[1].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await fast
    expect(getState().phase).toBe('lobby')

    await vi.advanceTimersByTimeAsync(6000)
    await slow
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeNull()
  })

  it('tras un fallo se puede reintentar (in-flight se limpia)', async () => {
    const failed = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    await vi.advanceTimersByTimeAsync(6000)
    await failed
    expect(getState().phase).toBe('idle')
    expect(getState().error).toMatch(/no se pudo conectar al proxy/)

    const retry = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    expect(FakeWebSocket.instances).toHaveLength(2)
    FakeWebSocket.instances[1].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await retry
    expect(getState().phase).toBe('lobby')
    expect(getState().error).toBeNull()
  })

  it('stops retrying "already connected" after a few attempts and explains the session is in use', async () => {
    const already = 'User u already connected or your IP address changed - try another user'
    vi.mocked(cmds.connect).mockResolvedValue({ ok: false, error: already } as never)
    const done = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    for (let i = 0; i < 40; i++) {
      for (const w of FakeWebSocket.instances) if (w.readyState === FakeWebSocket.CONNECTING) w.triggerOpen()
      await vi.advanceTimersByTimeAsync(1000)
    }
    await done
    expect(cmds.connect).toHaveBeenCalledTimes(ALREADY_CONNECTED_RETRIES + 1)
    expect(getState().phase).toBe('idle')
    expect(getState().loginRetry).toBeNull()
    expect(getState().error).toBe(t('errors', 'session_in_use'))
  })

  it('explains a server on another release once, without retrying', async () => {
    const detail = 'mage.remote.MageVersionException: Wrong client version.<br/>Your version: 1.4.61-V1<br/>Server version: 1.4.62-V1'
    vi.mocked(cmds.connect).mockResolvedValue({ ok: false, error: detail, errorCode: 'VERSION_MISMATCH' } as never)
    const done = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await done
    expect(cmds.connect).toHaveBeenCalledTimes(1)
    expect(getState().phase).toBe('idle')
    expect(getState().error).toBe(t('errors', 'server_version_mismatch', { server: '1.4.62-V1', proxy: '1.4.61-V1' }))
  })

  it('LBY-40: a server the proxy does not allow is explained by name, once', async () => {
    vi.mocked(cmds.connect).mockResolvedValue({ ok: false, error: 'This proxy does not connect to mage.example.com:13370', errorCode: 'SERVER_NOT_ALLOWED' } as never)
    const done = doConnect('localhost', 8787, 'mage.example.com', 13370, 'u', 'p')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await done
    expect(cmds.connect).toHaveBeenCalledTimes(1)
    expect(getState().error).toBe(t('errors', 'server_not_allowed', { server: 'mage.example.com:13370' }))
  })

  it('announces the wait before retrying a login the server refused as already connected', async () => {
    vi.mocked(cmds.connect)
      .mockResolvedValueOnce({ ok: false, error: 'User u already connected or your IP address changed' } as never)
      .mockResolvedValue({ ok: true } as never)
    const done = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    expect(getState().loginRetry).toMatchObject({ attempt: 1, max: ALREADY_CONNECTED_RETRIES })
    expect(getState().loginRetry!.until).toBeGreaterThan(Date.now())
    for (let i = 0; i < 20 && getState().phase !== 'lobby'; i++) {
      for (const w of FakeWebSocket.instances) if (w.readyState === FakeWebSocket.CONNECTING) w.triggerOpen()
      await vi.advanceTimersByTimeAsync(1000)
    }
    await done
    expect(getState().phase).toBe('lobby')
    expect(getState().loginRetry).toBeNull()
  })

  it('a login that opened a new XMage session resets the game event order', async () => {
    vi.mocked(cmds.connect).mockResolvedValue({ ok: true, data: { attached: false } } as never)
    noteGameEvent('g-1', 800)
    const done = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await done
    expect(gameEventOrder('g-1', 5)).toBe('unknown')
  })

  it('re-attaching to the live proxy session keeps the game event order', async () => {
    vi.mocked(cmds.connect).mockResolvedValue({ ok: true, data: { attached: true } } as never)
    noteGameEvent('g-1', 800)
    const done = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await done
    FakeWebSocket.instances[0].triggerMessage(JSON.stringify({ type: 'connected', message: 'Connected (attached to existing session)' }))
    expect(gameEventOrder('g-1', 5)).toBe('older')
  })

  it('a first connect the proxy never answered does not log in by itself when the socket comes back', async () => {
    const failed = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    await vi.advanceTimersByTimeAsync(6000)
    await failed
    expect(getState().phase).toBe('idle')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    expect(cmds.connect).not.toHaveBeenCalled()
    expect(getState().phase).toBe('idle')
  })

  it('a first connect that failed stops reconnecting', async () => {
    const failed = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    await vi.advanceTimersByTimeAsync(6000)
    await failed
    FakeWebSocket.instances[0].onclose?.({ code: 1006 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(FakeWebSocket.instances).toHaveLength(1)
    expect(cmds.connect).not.toHaveBeenCalled()
  })

  it('an automatic WS reconnect that lands on a new XMage session resets the game event order', async () => {
    vi.mocked(cmds.connect).mockResolvedValue({ ok: true, data: { attached: true } } as never)
    const done = doConnect('localhost', 8787, 'localhost', 17171, 'u', 'p')
    FakeWebSocket.instances[0].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    await done
    noteGameEvent('g-1', 800)

    vi.mocked(cmds.connect).mockResolvedValue({ ok: true, data: { attached: false } } as never)
    FakeWebSocket.instances[0].onclose?.({ code: 1006 })
    await vi.advanceTimersByTimeAsync(1100)
    expect(FakeWebSocket.instances).toHaveLength(2)
    FakeWebSocket.instances[1].triggerOpen()
    await vi.advanceTimersByTimeAsync(100)
    expect(cmds.connect).toHaveBeenCalledTimes(2)
    expect(gameEventOrder('g-1', 5)).toBe('unknown')
  })

  describe('resume token across a page reload', () => {
    const conn: ConnectionInfo = { wsHost: 'localhost', proxyPort: 8787, serverHost: 'localhost', port: 17171, username: 'u', password: 'p' }

    beforeEach(() => window.sessionStorage.clear())

    const login = async (username = 'u') => {
      const done = doConnect('localhost', 8787, 'localhost', 17171, username, 'p')
      FakeWebSocket.instances[FakeWebSocket.instances.length - 1].triggerOpen()
      await vi.advanceTimersByTimeAsync(100)
      await done
    }

    it('the page going away saves the stream position', async () => {
      await login()
      getGateway()!.seedResume({ streamId: 's1', seq: 42 })
      window.dispatchEvent(new Event('pagehide'))
      expect(loadResumeToken(conn)).toEqual({ streamId: 's1', seq: 42 })
    })

    it('the login after a reload presents the saved token once', async () => {
      saveResumeToken({ streamId: 's1', seq: 42 }, conn)
      vi.mocked(cmds.connect).mockResolvedValue({ ok: true, data: { attached: true, resumed: true, streamId: 's1' } } as never)
      await login()
      expect(vi.mocked(cmds.connect).mock.calls[0][6]).toEqual({ streamId: 's1', seq: 42 })
      expect(getGateway()!.resumeToken()).toEqual({ streamId: 's1', seq: 42 })
      expect(loadResumeToken(conn)).toBeNull()
    })

    it('another account does not present the saved token', async () => {
      saveResumeToken({ streamId: 's1', seq: 42 }, conn)
      await login('someone-else')
      expect(vi.mocked(cmds.connect).mock.calls[0][6]).toBeNull()
    })

    it('logging out forgets the token', () => {
      saveResumeToken({ streamId: 's1', seq: 42 }, conn)
      reset()
      expect(loadResumeToken(conn)).toBeNull()
    })
  })
})

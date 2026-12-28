// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { draftOf, hasOwnProxy, parseServerAddress, presetOf, selectPreset, withLink } from './serverPresets'
import type { ConnectionInfo } from '../state/persistence'

const conn = (part: Partial<ConnectionInfo>): ConnectionInfo => ({
  wsHost: 'localhost', proxyPort: 8787, serverHost: 'localhost', port: 17171, username: 'alice', password: '', ...part,
})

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

function publicWeb() {
  vi.stubEnv('VITE_DEFAULT_PROXY_HOST', 'wss://ws.example.com')
  vi.stubEnv('VITE_DEFAULT_PROXY_PORT', '443')
  vi.stubEnv('VITE_DEFAULT_XDHS_PROXY_HOST', 'wss://xdhs.example.com')
  vi.stubEnv('VITE_DEFAULT_XDHS_PROXY_PORT', '443')
  vi.stubEnv('VITE_DEFAULT_SERVER_HOST', 'beta.xmage.today')
}

describe('server presets', () => {
  beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it.each([
    ['mage.example.com', { host: 'mage.example.com' }],
    [' mage.example.com:13370\n', { host: 'mage.example.com', port: '13370' }],
    ['mage.example.com 13370', { host: 'mage.example.com', port: '13370' }],
    ['mage.example.com: 13370', { host: 'mage.example.com', port: '13370' }],
    ['http://mage.example.com:13370/lobby', { host: 'mage.example.com', port: '13370' }],
    ['10.0.0.5:99999', { host: '10.0.0.5', port: '99999' }],
    ['::1', { host: '::1' }],
    ['[::1]:17171', { host: '[::1]', port: '17171' }],
    ['', { host: '' }],
  ])('LBY-39: reads the address %j', (raw, expected) => {
    expect(parseServerAddress(raw)).toEqual(expected)
  })

  it('LBY-39: a known host on another port is another server, so its port is never hidden', () => {
    expect(presetOf('beta.xmage.today', 17171)).toBe('official')
    expect(presetOf('beta.xmage.today', 17172)).toBe('custom')
    expect(presetOf('localhost', '17171')).toBe('local')
  })

  it('LBY-40: 127.0.0.1 and localhost are the same proxy, another port is not', () => {
    expect(hasOwnProxy(draftOf(conn({ wsHost: '127.0.0.1' })))).toBe(false)
    expect(hasOwnProxy(draftOf(conn({ proxyPort: 9000 })))).toBe(true)
    expect(hasOwnProxy(selectPreset(draftOf(null), 'xdhs'))).toBe(false)
  })

  it('LBY-1: a link that names only the server is reached through the proxy that serves it', () => {
    publicWeb()
    const xdhs = draftOf(conn({ wsHost: 'wss://xdhs.example.com', proxyPort: 443, serverHost: 'mage.xdhs.net' }))
    expect(withLink(xdhs, { serverHost: 'beta.xmage.today' })).toMatchObject({ preset: 'official', proxyHost: 'wss://ws.example.com' })
    const own = draftOf(conn({ wsHost: 'proxy.example.com', proxyPort: 9000, serverHost: 'mage.xdhs.net' }))
    expect(withLink(own, { serverHost: 'beta.xmage.today' })).toMatchObject({ proxyHost: 'proxy.example.com', proxyPort: '9000' })
  })

  it('LBY-41: the public web drops a leftover connection to a proxy on this computer', () => {
    publicWeb()
    expect(draftOf(conn({}))).toMatchObject({ preset: 'official', proxyHost: 'wss://ws.example.com', serverHost: 'beta.xmage.today' })
  })
})

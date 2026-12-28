import type { ConnectionInfo } from '../state/persistence'
import type { AutoConnectParams } from './autoConnect'

export type ServerPreset = 'local' | 'official' | 'xdhs' | 'custom'

const OFFICIAL_HOST = 'beta.xmage.today'
export const XDHS_HOST = 'mage.xdhs.net'
const DEFAULT_SERVER_PORT = '17171'
const CUSTOM_KEY = 'mage-web-custom-server'

/** What the player is filling in: ports stay text so a mistyped one is reported, never replaced (LBY-1). */
export interface ServerDraft {
  preset: ServerPreset
  proxyHost: string
  proxyPort: string
  serverHost: string
  port: string
}

export type ServerProblem = 'address' | 'port' | 'proxy'

export const isLoopbackHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '::1'

const env = (value: unknown): string => (typeof value === 'string' ? value : '')
const bakedProxyHost = () => env(import.meta.env.VITE_DEFAULT_PROXY_HOST)
const bakedProxyPort = () => String(Number(import.meta.env.VITE_DEFAULT_PROXY_PORT) || 8787)

/** The public web bakes a remote proxy; the desktop app and dev talk to one on this computer. */
export const usesRemoteProxy = () => !!bakedProxyHost() && !isLoopbackHost(bakedProxyHost())

/** "This computer" needs a proxy running here, which a visitor of the public web does not have. */
export const serverPresets = (): ServerPreset[] =>
  usesRemoteProxy() ? ['official', 'xdhs', 'custom'] : ['official', 'xdhs', 'custom', 'local']

export function parsePort(raw: string): number | null {
  const value = raw.trim()
  if (!/^\d+$/.test(value)) return null
  const port = Number(value)
  return port >= 1 && port <= 65535 ? port : null
}

/** Reads an address the way people share it: `host`, `host:port`, `host port` or a URL. */
export function parseServerAddress(raw: string): { host: string; port?: string } {
  const text = raw.trim().replace(/^[a-z][\w+.-]*:\/\//i, '').replace(/[/?#].*$/, '')
  const withPort = /^(\[[^\]]+\]|[^\s:]+)(?::\s*|\s+)(\d+)$/.exec(text)
  return withPort ? { host: withPort[1], port: withPort[2] } : { host: text }
}

/** LBY-3: goes by the host as it is typed, so the port, a trailing colon and capitals do not matter. */
export const isOfficialHost = (raw: string) =>
  parseServerAddress(raw.trim().replace(/:$/, '')).host.toLowerCase() === OFFICIAL_HOST

export function presetOf(host: string, port: string | number): ServerPreset {
  if (String(port).trim() !== DEFAULT_SERVER_PORT) return 'custom'
  const name = host.trim().toLowerCase()
  if (name === OFFICIAL_HOST) return 'official'
  if (name === XDHS_HOST) return 'xdhs'
  return isLoopbackHost(name) && !usesRemoteProxy() ? 'local' : 'custom'
}

function proxyFor(preset: ServerPreset): Pick<ServerDraft, 'proxyHost' | 'proxyPort'> {
  if (preset === 'xdhs') {
    const port = usesRemoteProxy() ? Number(import.meta.env.VITE_DEFAULT_XDHS_PROXY_PORT) || 8797 : 8797
    const host = usesRemoteProxy() ? env(import.meta.env.VITE_DEFAULT_XDHS_PROXY_HOST) || bakedProxyHost() : 'localhost'
    return { proxyHost: host, proxyPort: String(port) }
  }
  return { proxyHost: bakedProxyHost() || 'localhost', proxyPort: bakedProxyPort() }
}

const isUrl = (host: string) => host.includes('://')

export function hasOwnProxy(draft: ServerDraft): boolean {
  const usual = proxyFor(draft.preset)
  const host = draft.proxyHost.trim()
  const sameHost = host === usual.proxyHost || (isLoopbackHost(host) && isLoopbackHost(usual.proxyHost))
  if (!sameHost) return true
  return !isUrl(host) && draft.proxyPort.trim() !== usual.proxyPort
}

export function proxyLabel(draft: ServerDraft): string {
  return isUrl(draft.proxyHost) ? draft.proxyHost : `${draft.proxyHost}:${draft.proxyPort}`
}

export function defaultDraft(): ServerDraft {
  const serverHost = env(import.meta.env.VITE_DEFAULT_SERVER_HOST) || (usesRemoteProxy() ? OFFICIAL_HOST : 'localhost')
  const port = env(import.meta.env.VITE_DEFAULT_SERVER_PORT) || DEFAULT_SERVER_PORT
  const preset = presetOf(serverHost, port)
  return { preset, serverHost, port, ...proxyFor(preset) }
}

/** The form for a stored connection. On the public web a leftover connection to a proxy on this computer is dropped. */
export function draftOf(conn: ConnectionInfo | null): ServerDraft {
  if (!conn || (usesRemoteProxy() && isLoopbackHost(conn.wsHost))) return defaultDraft()
  return {
    preset: presetOf(conn.serverHost, conn.port),
    proxyHost: conn.wsHost,
    proxyPort: String(conn.proxyPort),
    serverHost: conn.serverHost,
    port: String(conn.port),
  }
}

/** The link wins over the form, field by field (LBY-1). One that names only a server gets the proxy that serves it. */
export function withLink(draft: ServerDraft, link: AutoConnectParams): ServerDraft {
  const next = {
    ...draft,
    proxyHost: link.proxyHost ?? draft.proxyHost,
    proxyPort: link.proxyPort == null ? draft.proxyPort : String(link.proxyPort),
    serverHost: link.serverHost ?? draft.serverHost,
    port: link.serverPort == null ? draft.port : String(link.serverPort),
  }
  const preset = presetOf(next.serverHost, next.port)
  const serverOnly = link.serverHost != null && link.proxyHost == null && link.proxyPort == null
  return { ...next, preset, ...(serverOnly && !hasOwnProxy(draft) ? proxyFor(preset) : null) }
}

export function selectPreset(draft: ServerDraft, preset: ServerPreset): ServerDraft {
  if (draft.preset === 'custom') rememberCustomServer(draft)
  if (preset === 'custom') {
    if (draft.preset === 'custom') return draft
    const proxy = hasOwnProxy(draft) ? { proxyHost: draft.proxyHost, proxyPort: draft.proxyPort } : proxyFor('custom')
    return { preset, serverHost: '', port: DEFAULT_SERVER_PORT, ...loadCustomServer(), ...proxy }
  }
  const serverHost = preset === 'official' ? OFFICIAL_HOST : preset === 'xdhs' ? XDHS_HOST : 'localhost'
  return { preset, serverHost, port: DEFAULT_SERVER_PORT, ...proxyFor(preset) }
}

export function withAddress(draft: ServerDraft, raw: string): ServerDraft {
  const { host, port } = parseServerAddress(raw)
  return { ...draft, serverHost: host, port: port ?? draft.port }
}

export function problemOf(draft: ServerDraft): ServerProblem | null {
  if (!draft.serverHost.trim()) return 'address'
  if (parsePort(draft.port) === null) return 'port'
  return parsePort(draft.proxyPort) === null ? 'proxy' : null
}

function loadCustomServer(): Pick<ServerDraft, 'serverHost' | 'port'> | null {
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? 'null') as { host?: unknown; port?: unknown } | null
    if (typeof saved?.host !== 'string' || typeof saved.port !== 'string') return null
    return { serverHost: saved.host, port: saved.port }
  } catch {
    return null
  }
}

export function rememberCustomServer(draft: ServerDraft): void {
  const { serverHost, port } = withAddress(draft, draft.serverHost)
  if (draft.preset !== 'custom' || !serverHost || parsePort(port) === null) return
  try {
    localStorage.setItem(CUSTOM_KEY, JSON.stringify({ host: serverHost, port: port.trim() }))
  } catch {}
}

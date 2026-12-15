#!/usr/bin/env node
// Minimal headless client for Mage.Proxy: connect, log in, list the lobby tables, print events.
// Needs Node 22+ (global WebSocket) and a running proxy; no dependencies.
//   node Mage.Proxy/examples/headless-client.mjs [username] [proxyUrl] [xmageHost] [xmagePort]

const username = (process.argv[2] ?? `hc${Date.now() % 1e9}`).slice(0, 14)
const proxyUrl = process.argv[3] ?? 'ws://127.0.0.1:8787'
const host = process.argv[4] ?? 'localhost'
const port = Number(process.argv[5] ?? 17171)

const ws = new WebSocket(proxyUrl)
const pending = new Map()
let nextId = 0

function call(action, args = {}) {
  const requestId = String(++nextId)
  return new Promise((resolve) => {
    pending.set(requestId, resolve)
    ws.send(JSON.stringify({ requestId, action, args }))
  })
}

ws.onmessage = (raw) => {
  const m = JSON.parse(String(raw.data))
  if (m.requestId && pending.has(m.requestId)) {
    pending.get(m.requestId)(m)
    pending.delete(m.requestId)
  } else if (m.type === 'event') {
    console.log('event', m.method)
  } else if (m.type === 'lobby') {
    console.log('lobby update')
  }
}

ws.onerror = () => {
  console.error(`could not reach the proxy at ${proxyUrl}`)
  process.exit(1)
}

ws.onopen = async () => {
  let res
  do {
    res = await call('connect', { host, port, username, password: '' })
    if (res.errorCode === 'WARMING_UP') await new Promise((r) => setTimeout(r, 3000))
  } while (res.errorCode === 'WARMING_UP')
  if (!res.ok) {
    console.error('connect failed:', res.errorCode, res.error)
    process.exit(1)
  }
  console.log('logged in as', username, 'streamId', res.data.streamId)

  const info = await call('getServerInfo')
  console.log('server info', JSON.stringify(info.data))

  const tables = await call('getTables')
  console.log('tables', JSON.stringify(tables.data).slice(0, 300))

  await new Promise((r) => setTimeout(r, 5000))
  await call('disconnect')
  ws.close()
}

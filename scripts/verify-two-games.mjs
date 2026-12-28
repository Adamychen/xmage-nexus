#!/usr/bin/env node
// Two games in progress on one account, on the real server: the web switches between them with
// joinGame and never concedes (GME-3). Checks that joining one game leaves the other alive, that
// coming back replays its board and its unanswered prompt, and that START_GAME names the table.
//
// Usage: node scripts/verify-two-games.mjs
// Requires: local server (testMode) + proxy with --sim on (node scripts/ctl.mjs status).

import { wsConn } from './lib.mjs'

const WS_URL = 'ws://127.0.0.1:8787'
const STAMP = Date.now() % 100000
const ATTEMPTS = 3
const RETRY_WAIT_MS = 15000
const PROMPT = /^GAME_(SELECT|ASK|TARGET|CHOOSE_|PLAY_|GET_)/

const LANDS = (cardName, cardNumber) => ({
  name: `Mage two games ${cardName}`,
  cards: [{ cardName, setCode: 'iko', cardNumber, amount: 60 }],
  sideboard: [],
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function until(pred, ms) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (pred()) return true
    await sleep(200)
  }
  return !!pred()
}

async function attempt(n) {
  const checks = []
  const check = (name, ok, detail = '') => {
    checks.push(!!ok)
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
    return !!ok
  }
  const user = `two${STAMP}${n}`.slice(0, 14)
  const games = new Map()
  const answering = new Set()
  const tables = []
  let conn = null

  const answer = (g) => {
    const m = g.prompt
    if (!m) return
    g.prompt = null
    const d = m.data ?? {}
    const send = (action, value) => void conn.call(action, { gameId: g.id, value })
    if (m.method === 'GAME_TARGET' && /discard/i.test(String(d.message ?? ''))) {
      const targets = d.options?.possibleTargets ?? d.targets ?? []
      const first = Array.isArray(targets) ? (targets[0]?.id ?? targets[0]) : Object.keys(targets)[0]
      if (first) return send('sendPlayerUUID', first)
    }
    send('sendPlayerBoolean', false)
  }

  try {
    conn = await wsConn(WS_URL, {
      name: user,
      onMessage(_, m) {
        const id = String(m.objectId ?? '')
        if (m.method === 'START_GAME' && !games.has(id)) {
          games.set(id, { id, tableId: m.data?.currentTableId ?? null, turn: 0, view: null, prompt: null, seen: [] })
        }
        const g = games.get(id)
        if (!g) return
        g.seen.push(m.method)
        const view = m.data?.gameView
        if (view) {
          g.view = view
          g.turn = Math.max(g.turn, Number(view.turn ?? 0))
        }
        if (PROMPT.test(m.method ?? '')) {
          g.prompt = m
          if (answering.has(id)) answer(g)
        }
      },
    })
    let res = await conn.call('connect', { host: 'localhost', port: 17171, username: user, password: 'x' })
    if (!check('login', res.ok, res.error ?? '')) return false

    for (const label of ['A', 'B']) {
      res = await conn.call('createTable', {
        name: `two-${STAMP}-${n}-${label}`,
        gameType: 'Two Player Duel',
        deckType: 'Constructed - Pioneer',
        winsNeeded: 1,
        playerTypes: ['HUMAN', 'SIM'],
        simDecks: [LANDS('Forest', '272')],
        skipInitShuffling: true,
        skipStartingPlayerChoice: true,
      })
      const tableId = res.data?.tableId ?? res.data?.table?.tableId ?? null
      if (!check(`table ${label}`, res.ok && tableId, res.error ?? '')) return false
      tables.push(tableId)
      res = await conn.call('joinTable', { tableId, playerName: user, playerType: 'HUMAN', skill: 1, deck: LANDS('Island', '263') })
      if (!check(`seat in ${label}`, res.ok, res.error ?? '')) return false
    }

    for (const [i, tableId] of tables.entries()) {
      res = await conn.call('startMatch', { tableId })
      if (!check(`start ${'AB'[i]}`, res.ok, res.error ?? '')) return false
      if (!check(`START_GAME ${'AB'[i]}`, await until(() => games.size === i + 1, 30000))) return false
      const g = [...games.values()][i]
      res = await conn.call('joinGame', { gameId: g.id })
      check(`joinGame ${'AB'[i]}`, res.ok, res.error ?? '')
    }
    const [a, b] = [...games.values()]
    check('START_GAME names the table of each game', a.tableId === tables[0] && b.tableId === tables[1], `${a.tableId} / ${b.tableId}`)
    if (!check('both games ask for an answer', await until(() => a.prompt && b.prompt, 40000), `A=[${a.seen}] B=[${b.seen}]`)) return false

    const pending = a.prompt.method
    const turnA = a.turn
    answering.add(b.id)
    answer(b)
    check('B goes on while A waits', await until(() => b.turn >= 2, 60000), `B turn ${b.turn}`)
    check('A did not move', a.turn === turnA && a.prompt?.method === pending, `A turn ${a.turn}, prompt ${a.prompt?.method}`)
    answering.delete(b.id)

    a.view = null
    a.prompt = null
    res = await conn.call('joinGame', { gameId: a.id })
    check('coming back to A is accepted', res.ok, res.error ?? '')
    check('coming back replays the board and the prompt', await until(() => a.view && a.prompt, 5000), `view=${!!a.view} prompt=${a.prompt?.method} (was ${pending})`)

    answering.add(a.id)
    answer(a)
    check('A goes on after coming back', await until(() => a.turn >= Math.max(2, turnA + 1), 60000), `A turn ${a.turn}`)
    for (const [label, g] of [['A', a], ['B', b]]) {
      const me = g.view?.players?.find((p) => p.controlled)
      check(`still a player in ${label}`, me && me.hasLeft !== true, `hasLeft=${me?.hasLeft}`)
    }

    // The client tells a game that is over from a live one by its chat: joinGame answers ok for both.
    const chatOf = async (g) => (await conn.call('getGameChatId', { gameId: g.id })).data
    check('a live game has a chat', !!(await chatOf(a)))
    answering.delete(b.id)
    await conn.call('quitMatch', { gameId: b.id })
    let gone = false
    for (let i = 0; i < 40 && !gone; i++) {
      gone = !(await chatOf(b))
      if (!gone) await sleep(500)
    }
    check('a finished game has none', gone)
    b.view = null
    res = await conn.call('joinGame', { gameId: b.id })
    await sleep(500)
    check('joinGame answers ok for a finished game', res.ok, `view=${!!b.view}`)
    return checks.every(Boolean)
  } finally {
    answering.clear()
    for (const g of games.values()) await conn?.call('quitMatch', { gameId: g.id }, 3000)
    for (const tableId of tables) await conn?.call('removeTable', { tableId }, 3000)
    await conn?.call('disconnect', {}, 3000)
    conn?.close()
  }
}

let ok = false
for (let n = 1; n <= ATTEMPTS && !ok; n++) {
  if (n > 1) await sleep(RETRY_WAIT_MS)
  console.log(`[two-games] attempt ${n}/${ATTEMPTS}`)
  try {
    ok = await attempt(n)
  } catch (e) {
    console.log(`  FAIL  ${e.message}`)
  }
}
console.log(`[two-games] RESULT: ${ok ? 'ALL PASS' : 'FAILED'}`)
process.exit(ok ? 0 : 1)

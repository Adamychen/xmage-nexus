import * as fs from 'node:fs'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIR = path.join(__dirname, 'recorded-callbacks')

const PROMPT_METHODS = new Set([
  'GAME_SELECT',
  'GAME_ASK',
  'GAME_TARGET',
  'GAME_TARGET_PLAYER',
  'GAME_TARGET_AMOUNT',
  'GAME_PLAY_MANA',
  'GAME_PLAY_XMANA',
  'GAME_GET_AMOUNT',
  'GAME_GET_MULTI_AMOUNT',
  'GAME_SELECT_AMOUNT',
  'GAME_CHOOSE_ABILITY',
  'GAME_CHOOSE_ONE',
  'GAME_CHOOSE_MODE',
  'GAME_CHOOSE_COLOR',
  'GAME_CHOOSE_NUMBER',
  'GAME_CHOOSE_STRING',
  'GAME_CHOOSE_BETWEEN',
  'GAME_CHOOSE_PILE',
  'GAME_CHOOSE_CARDS',
  'GAME_CHOOSE_CARDS_ORDER',
  'GAME_SELECT_CARDS',
  'GAME_SELECT_TARGETS',
  'GAME_SELECT_PLAYER',
  'GAME_CHOOSE_CHOICE',
])

interface ManifestEntry {
  name: string
  driver: string
  file: string
  mustContain: string[]
  messageMatches?: string
}

interface CallbackEvent {
  seq: number
  method: string
  objectId: string | null
  data: Record<string, unknown>
}

interface CallbackResponse {
  afterSeq: number
  action: string
  args: Record<string, unknown>
}

interface CallbackFixture {
  recordedAt: string
  xmageRelease: string
  opening: CallbackEvent[]
  events: CallbackEvent[]
  responses: CallbackResponse[]
}

const manifest: ManifestEntry[] = JSON.parse(fs.readFileSync(path.join(DIR, 'manifest.json'), 'utf8'))

const REQUIRED = ['priority', 'ask-mulligan', 'target', 'mana-payment', 'choose-number', 'choose-mode', 'attackers', 'blockers']

describe('recorded callback sequences', () => {
  it('the manifest names every fixture the XMage adapter tests import', () => {
    expect(manifest.map((m) => m.name).sort()).toEqual([...REQUIRED].sort())
  })

  for (const entry of manifest) {
    describe(entry.name, () => {
      const file = path.join(DIR, entry.file)

      it('exists and parses', () => {
        expect(fs.existsSync(file)).toBe(true)
      })

      const fx: CallbackFixture | null = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null

      it('has prompt callbacks and at least one response', () => {
        expect(fx).not.toBeNull()
        const all = [...(fx?.opening ?? []), ...(fx?.events ?? [])]
        expect(all.some((e) => PROMPT_METHODS.has(e.method))).toBe(true)
        expect(fx?.responses.length).toBeGreaterThan(0)
      })

      it('only names callbacks documented in Mage.Proxy/README.md', () => {
        const all = [...(fx?.opening ?? []), ...(fx?.events ?? [])]
        for (const e of all) expect(PROMPT_METHODS.has(e.method), e.method).toBe(true)
      })

      it('contains the callbacks it was recorded for', () => {
        const all = [...(fx?.opening ?? []), ...(fx?.events ?? [])]
        for (const method of entry.mustContain) expect(all.some((e) => e.method === method), method).toBe(true)
        if (entry.messageMatches) {
          const re = new RegExp(entry.messageMatches, 'i')
          expect(all.some((e) => re.test(String(e.data.message ?? e.data.question ?? '')))).toBe(true)
        }
      })

      it('pairs every response with a seq that exists in the recording', () => {
        const seqs = new Set([...(fx?.opening ?? []), ...(fx?.events ?? [])].map((e) => e.seq))
        const min = Math.min(...seqs)
        for (const r of fx?.responses ?? []) expect(r.afterSeq >= min).toBe(true)
      })
    })
  }
})

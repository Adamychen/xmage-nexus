#!/usr/bin/env node
// Generates web/src/data/tokenImages.generated.json: which Scryfall card draws each token the
// engine names. XMage sends a token as set + image name + image number, and only its own desktop
// table says which printing that is (CRD-15).
//
// Usage: node scripts/gen-token-images.mjs [--ref <fork git ref>] [--validate]
//   --ref       reads the fork at a git ref instead of its working tree.
//               The engine's entries win; tokens only the committed table has are kept, because a
//               player can be on a server of another release.
//   --validate  writes nothing and fails when the engine has tokens the table lacks (CI).

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { forkDir, forkPath } from './lib.mjs'

const TOKENS = 'Mage.Client/src/main/java/org/mage/plugins/card/dl/sources/ScryfallImageSupportTokens.java'
const REPOSITORY = 'Mage/src/main/java/mage/cards/repository/TokenRepository.java'
const OUTPUT = path.resolve(import.meta.dirname, '..', 'web/src/data/tokenImages.generated.json')

const SCRYFALL = /^https:\/\/api\.scryfall\.com\/cards\/([a-z0-9_]+)\/([^/?]+)(?:\/[a-z-]*)?\?format=image(?:&&?face=(front|back))?$/

function addEntry(table, key, url) {
  const m = SCRYFALL.exec(url)
  if (!m) throw new Error(`token image address not understood: ${key} -> ${url}`)
  const [, set, number, face] = m
  table[face === 'back' ? `${key}#back` : key] = `${set}/${decodeURIComponent(number)}`
}

/** The table of one engine, from the sources of its token images and of its own helper cards. */
export function parseTokenTable(tokensSource, repositorySource) {
  const table = {}
  const puts = tokensSource.match(/^\s*(?:supportedSets\.)?put\(".*$/gm) ?? []
  for (const line of puts) {
    const m = /put\("([^"]+)",\s*"([^"]+)"\)/.exec(line)
    if (!m) throw new Error(`token line not understood: ${line.trim()}`)
    addEntry(table, m[1], m[2])
  }
  // The engine's own set, XMAGE: face-down cards, Copy, Day and Night, The Monarch...
  const names = Object.fromEntries(
    [...repositorySource.matchAll(/(XMAGE_IMAGE_NAME_[A-Z_]+)\s*=\s*"([^"]+)"/g)].map(([, constant, value]) => [constant, value]),
  )
  for (const [, constant, number, url] of repositorySource.matchAll(/createXmageToken\((XMAGE_IMAGE_NAME_[A-Z_]+),\s*(\d+),\s*"([^"]+)"/g)) {
    if (!names[constant]) throw new Error(`token name not found: ${constant}`)
    if (!url.startsWith('https://api.scryfall.com/')) continue
    addEntry(table, `XMAGE/${names[constant]}/${number}`, url)
  }
  return table
}

/** The engine's table, plus the tokens only the committed one has. */
export function mergeTables(committed, engine) {
  return Object.fromEntries(Object.entries({ ...committed, ...engine }).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

/**
 * What the committed table lacks of the engine's. Extra keys are fine (an engine never asks for a
 * token it does not know), and so is another printing: the table may come from a newer engine.
 */
export function compareTables(committed, engine) {
  const keys = Object.keys(engine)
  return {
    missing: keys.filter((k) => !(k in committed)),
    different: keys.filter((k) => k in committed && committed[k] !== engine[k]),
  }
}

function readFork(file, ref) {
  if (!ref) return fs.readFileSync(forkPath(file), 'utf8')
  return execFileSync('git', ['show', `${ref}:${file}`], { cwd: forkDir(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

function main() {
  const args = process.argv.slice(2)
  const ref = args.includes('--ref') ? args[args.indexOf('--ref') + 1] : null
  if (ref === undefined || ref?.startsWith('--')) throw new Error('--ref needs a git ref of the fork')
  const engine = parseTokenTable(readFork(TOKENS, ref), readFork(REPOSITORY, ref))
  const committed = JSON.parse(fs.readFileSync(OUTPUT, 'utf8'))
  const total = Object.keys(engine).length

  if (!args.includes('--validate')) {
    const table = mergeTables(committed, engine)
    fs.writeFileSync(OUTPUT, JSON.stringify(table) + '\n')
    console.log(`tokenImages: ${total} tokens of the engine, ${Object.keys(table).length} in the table`)
    return
  }
  const { missing, different } = compareTables(committed, engine)
  if (different.length) console.log(`::warning::tokenImages: ${different.length} tokens with another printing than the engine's: ${different.join(', ')}`)
  if (missing.length) {
    console.error(`::error::tokenImages is stale, ${missing.length} tokens of the engine are not in it: ${missing.slice(0, 20).join(', ')}${missing.length > 20 ? '...' : ''}`)
    console.error('Regenerate it: npm --prefix web run gen-token-images')
    process.exit(1)
  }
  console.log(`tokenImages: the ${total} tokens of the engine are in the table`)
}

if (import.meta.main) main()

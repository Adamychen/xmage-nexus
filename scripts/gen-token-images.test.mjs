import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { compareTables, mergeTables, parseTokenTable } from './gen-token-images.mjs'

const REPOSITORY = `
    public static final String XMAGE_IMAGE_NAME_FACE_DOWN_MANUAL = "Face Down";
    public static final String XMAGE_IMAGE_NAME_NIGHT = "Night";
        res.add(createXmageToken(XMAGE_IMAGE_NAME_FACE_DOWN_MANUAL, 1, "https://upload.wikimedia.org/card_back.jpg"));
        res.add(createXmageToken(XMAGE_IMAGE_NAME_NIGHT, 1, "https://api.scryfall.com/cards/tvow/21/en?format=image&face=back"));
`

test('every way the engine writes a token address is read', () => {
  const table = parseTokenTable(`
            // put("RIX/Old", "https://api.scryfall.com/cards/trix/6/en?format=image");
            put("RIX/Elemental/1", "https://api.scryfall.com/cards/trix/1/en?format=image");
            put("TLA/Clue/1", "https://api.scryfall.com/cards/ttla/14/?format=image");
            put("GK1/Goblin", "https://api.scryfall.com/cards/tgk1/3?format=image&face=back");
            put("PHEL/Demon", "https://api.scryfall.com/cards/phel/1%E2%98%85/en?format=image&face=back");
  `, REPOSITORY)
  assert.deepEqual(table, {
    'RIX/Elemental/1': 'trix/1',
    'TLA/Clue/1': 'ttla/14',
    'GK1/Goblin#back': 'tgk1/3',
    'PHEL/Demon#back': 'phel/1★',
    'XMAGE/Night/1#back': 'tvow/21',
  })
})

test('a line it cannot read stops the generator instead of losing the token', () => {
  assert.throws(() => parseTokenTable('  put("TLA/Clue", "https://api.scryfall.com/cards/ttla?x=1");', ''), /TLA\/Clue/)
  assert.throws(() => parseTokenTable('  put("TLA/Clue", CLUE_URL);', ''), /not understood/)
})

test('the engine decides, and the tokens only the table has are kept', () => {
  assert.deepEqual(mergeTables({ 'B/Old': 't/1', 'A/Ooze': 't/2' }, { 'A/Ooze': 't/3', 'A/New': 't/4' }), {
    'A/New': 't/4',
    'A/Ooze': 't/3',
    'B/Old': 't/1',
  })
})

test('the check reports the tokens the table lacks, not the ones it has to spare', () => {
  const engine = { 'A/Ooze': 't/3', 'A/New': 't/4' }
  assert.deepEqual(compareTables({ 'B/Old': 't/1', 'A/Ooze': 't/2' }, engine), { missing: ['A/New'], different: ['A/Ooze'] })
  assert.deepEqual(compareTables({ ...engine, 'B/Old': 't/1' }, engine), { missing: [], different: [] })
})

test('CI checks the table against the engine it builds with', () => {
  const root = path.resolve(import.meta.dirname, '..')
  const scripts = JSON.parse(fs.readFileSync(path.join(root, 'web/package.json'), 'utf8')).scripts
  assert.match(scripts['gen-token-images:validate'], /gen-token-images\.mjs --validate$/)
  assert.match(fs.readFileSync(path.join(root, '.github/workflows/web-ci.yml'), 'utf8'), /run: npm run gen-token-images:validate/)
})

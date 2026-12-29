import { describe, expect, it } from 'vitest'
import type { CardView } from '../net/types'
import { cardKey } from './cardImages'
import './tokenTable'
import tokenImages from '../data/tokenImages.generated.json'

const table = tokenImages as Record<string, string>

describe('tokenImages.generated.json', () => {
  it('covers the desktop XMage token table', () => {
    expect(Object.keys(table).length).toBeGreaterThan(2000)
  })

  it('maps SET/Name[/N][#back] to a Scryfall set/collector-number', () => {
    for (const [key, value] of Object.entries(table)) {
      expect(key, key).toMatch(/^[A-Z0-9_]+\/.+/)
      expect(value, key).toMatch(/^[a-z0-9_]+\/[^/\s]+$/)
    }
  })

  it('CRD-15: writes a number with a symbol as it is, because the address is encoded when it is asked for', () => {
    expect(table['PHEL/Demon#back']).toBe('phel/1★')
    expect(Object.values(table).filter((value) => value.includes('%'))).toEqual([])
  })

  it('keeps the variants the engine numbers within one set', () => {
    expect(table['XLN/Treasure/1']).toBe('txln/7')
    expect(table['XLN/Treasure/4']).toBe('txln/10')
    expect(table['LCI/Treasure']).toBe('tlci/18')
    expect(table['LCI/Dinosaur/1']).toBe('tlci/10')
  })

  it('CRD-15: knows the tokens of the sets the engine added since September', () => {
    expect(table['FDC/Treasure']).toBe('tfdc/16')
    expect(table['TLA/Clue/1']).toBe('ttla/14')
    expect(table['ECL/Elf']).toBe('tecl/4')
    for (const set of ['FRA', 'FRC', 'TRK', 'TRC', 'MDD']) {
      expect(Object.keys(table).some((key) => key.startsWith(`${set}/`)), set).toBe(true)
    }
  })

  it('CRD-15: numbers the two Oozes of Magic 2011 the way they are printed', () => {
    expect(table['M11/Ooze/1']).toBe('tm11/5')
    expect(table['M11/Ooze/2']).toBe('tm11/6')
  })

  it('CRD-15: a token whose numbering changed between engines is found under both', () => {
    const wurm = (imageNumber: number) =>
      ({ name: 'Wurm Token', imageFileName: 'Wurm', expansionSetCode: 'SLD', cardNumber: '0', imageNumber, isToken: true }) as unknown as CardView
    expect(cardKey(wurm(0))).toBe(table['SLD/Wurm'])
    expect(cardKey(wurm(1))).toBe(table['SLD/Wurm/1'])
    expect(cardKey(wurm(2))).toBe(table['SLD/Wurm/2'])
  })
})

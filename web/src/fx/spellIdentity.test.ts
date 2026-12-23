import { describe, expect, it } from 'vitest'
import { ALL_IDENTITIES, spellIdentity } from './spellIdentity'

describe('spellIdentity', () => {
  it('FX-18: names a spell by its colours in WUBRG order', () => {
    expect(spellIdentity(['g', 'w'])).toBe('WG')
    expect(spellIdentity(['r', 'r'])).toBe('R')
    expect(spellIdentity(['g', 'r', 'b', 'u', 'w'])).toBe('WUBRG')
    expect(spellIdentity([])).toBe('C')
    expect(spellIdentity(['c'])).toBe('C')
  })

  it('FX-18: there are 32 colour identities', () => {
    expect(new Set(ALL_IDENTITIES).size).toBe(32)
    expect(ALL_IDENTITIES).toContain('C')
    expect(ALL_IDENTITIES.every((id) => id === 'C' || spellIdentity([...id]) === id)).toBe(true)
  })
})

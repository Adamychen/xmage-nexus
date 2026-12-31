import { describe, expect, it } from 'vitest'
import { tableArtCard } from './tableArt'

describe('tableArtCard', () => {
  it('returns null when there is no deck type or no rule matches', () => {
    expect(tableArtCard(undefined)).toBeNull()
    expect(tableArtCard('')).toBeNull()
    expect(tableArtCard('Freeform')).toBeNull()
    expect(tableArtCard('Constructed Swiss')).toBeNull()
  })

  it('maps commander variants to the commander card before the generic formats', () => {
    expect(tableArtCard('Freeform Commander Free For All')).toMatchObject({ cardName: 'Command Tower' })
    expect(tableArtCard('Constructed - Commander')).toMatchObject({ cardName: 'Command Tower' })
    expect(tableArtCard('Variant Magic - Duel Commander')).toMatchObject({ cardName: 'Command Tower' })
  })

  it('fixes the printing, so a reprint does not change the art of a format', () => {
    expect(tableArtCard('Constructed - Modern')).toEqual({ cardName: 'Snapcaster Mage', setCode: 'ISD', cardNumber: '78' })
  })

  it('maps constructed and limited formats to a representative card', () => {
    expect(tableArtCard('Constructed - Modern')).toMatchObject({ cardName: 'Snapcaster Mage' })
    expect(tableArtCard('Constructed - Pauper')).toMatchObject({ cardName: 'Lightning Bolt' })
    expect(tableArtCard('Constructed - Vintage')).toMatchObject({ cardName: 'Black Lotus' })
    expect(tableArtCard('Limited')).toMatchObject({ cardName: 'Serra Angel' })
  })
})

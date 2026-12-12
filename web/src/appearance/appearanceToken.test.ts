import { describe, expect, it } from 'vitest'
import { APPEARANCE_TOKEN_MAX, buildAppearanceToken, parseAppearanceToken } from './appearanceToken'
import { declaredSleeveOf, resolveSleeveFor } from './useSleeve'
import { declaredPlaymatOf, resolvePlaymatFor } from './usePlaymat'

const gameWith = (userIdStr: unknown) => ({
  myPlayerId: 'me',
  players: [
    { playerId: 'me', controlled: true },
    { playerId: 'rival', userData: { userIdStr } },
  ],
})

describe('the appearance a player declares to the table', () => {
  it('APR-6: a catalogue sleeve makes a token and comes back out of it', () => {
    expect(buildAppearanceToken({ sleeveId: 'nebula', playmatId: null })).toBe('nxs1;slv=nebula')
    expect(parseAppearanceToken('nxs1;slv=nebula')).toEqual({ sleeveId: 'nebula', playmatId: null })
  })

  it('APR-6: a sleeve only its owner can draw declares nothing', () => {
    expect(buildAppearanceToken({ sleeveId: 'custom', playmatId: null })).toBe('')
    expect(buildAppearanceToken({ sleeveId: null, playmatId: null })).toBe('')
    expect(parseAppearanceToken('nxs1;slv=custom').sleeveId).toBeNull()
  })

  it('APR-6: anything the client did not write reads as no declaration', () => {
    for (const raw of [
      undefined,
      null,
      42,
      '',
      'user:Windows 11:mage-proxy',
      'nxs1',
      'nxs1;slv=',
      'nxs1;slv=from-a-newer-catalogue',
      'nxs2;slv=nebula',
      `nxs1;slv=${'n'.repeat(APPEARANCE_TOKEN_MAX)}`,
    ]) {
      expect(parseAppearanceToken(raw).sleeveId, String(raw)).toBeNull()
    }
  })

  it('APR-6: a declaration is read off the player view, by player', () => {
    expect(declaredSleeveOf(gameWith('nxs1;slv=wood'), 'rival')).toBe('wood')
    expect(declaredSleeveOf(gameWith('nxs1;slv=wood'), 'me')).toBe('')
    expect(declaredSleeveOf(gameWith('nxs1;slv=wood'), 'someone-who-left')).toBe('')
    expect(declaredSleeveOf(null, 'rival')).toBe('')
  })

  it('APR-6: my own choice is mine, and a table that declares nothing stays classic', () => {
    expect(resolveSleeveFor('me', 'me', 'midnight', null, '').id).toBe('midnight')
    // my custom image is mine alone: it never follows my id onto anyone else's screen
    expect(resolveSleeveFor('me', 'me', 'custom', 'data:image/jpeg;base64,xx').imageUrl).toBe(
      'data:image/jpeg;base64,xx',
    )
    expect(resolveSleeveFor('rival', 'me', 'midnight', null, '').id).toBe('classic')
    expect(resolveSleeveFor('rival', 'me', 'midnight', null, 'nebula').id).toBe('nebula')
  })
})

describe('the mat a player declares to the table', () => {
  it('BRD-72: a catalogue mat rides in the same token as the sleeve', () => {
    expect(buildAppearanceToken({ sleeveId: 'nebula', playmatId: 'ember' })).toBe('nxs1;slv=nebula;mat=ember')
    expect(parseAppearanceToken('nxs1;slv=nebula;mat=ember')).toEqual({ sleeveId: 'nebula', playmatId: 'ember' })
    // either half stands on its own: a player who changed only the mat still declares it
    expect(buildAppearanceToken({ sleeveId: null, playmatId: 'tides' })).toBe('nxs1;mat=tides')
    expect(parseAppearanceToken('nxs1;mat=tides')).toEqual({ sleeveId: null, playmatId: 'tides' })
  })

  it('BRD-72: a mat only its owner can draw declares nothing', () => {
    expect(buildAppearanceToken({ sleeveId: null, playmatId: 'custom' })).toBe('')
    expect(parseAppearanceToken('nxs1;mat=custom').playmatId).toBeNull()
  })

  it('BRD-72: a mat this build never shipped reads as no declaration, never as a gap', () => {
    for (const raw of [
      undefined,
      '',
      'nxs1',
      'nxs1;mat=',
      'nxs1;mat=from-a-newer-catalogue',
      'nxs2;mat=ember',
      `nxs1;mat=${'e'.repeat(APPEARANCE_TOKEN_MAX)}`,
    ]) {
      expect(parseAppearanceToken(raw).playmatId, String(raw)).toBeNull()
    }
    // and the sleeve beside it survives a mat this client cannot draw
    expect(parseAppearanceToken('nxs1;slv=wood;mat=from-a-newer-catalogue')).toEqual({
      sleeveId: 'wood',
      playmatId: null,
    })
  })

  it('BRD-72: a declaration is read off the player view, by seat', () => {
    expect(declaredPlaymatOf(gameWith('nxs1;mat=abyss'), 'rival')).toBe('abyss')
    expect(declaredPlaymatOf(gameWith('nxs1;mat=abyss'), 'me')).toBe('')
    expect(declaredPlaymatOf(gameWith('nxs1;mat=abyss'), 'someone-who-left')).toBe('')
    expect(declaredPlaymatOf(null, 'rival')).toBe('')
  })

  it('BRD-72: my own mat is mine, and a seat that declares nothing has none to draw', () => {
    expect(resolvePlaymatFor('me', 'me', 'ember', null)).toBe('ember')
    // my custom image is mine alone: it never follows my id onto anyone else's screen
    expect(resolvePlaymatFor('me', 'me', 'custom', 'data:image/jpeg;base64,xx')).toBe('custom')
    expect(resolvePlaymatFor('me', 'me', 'custom', null)).toBe('classic')
    expect(resolvePlaymatFor('rival', 'me', 'ember', null, '')).toBeNull()
    expect(resolvePlaymatFor('rival', 'me', 'ember', null, 'abyss')).toBe('abyss')
  })
})

import { describe, expect, it } from 'vitest'
import {
  buildWizardSteps,
  aiSeatTypes,
  DEFAULT_DRAFT_TOURNAMENT_TYPE,
  DEFAULT_GAME_TYPES,
  DEFAULT_PLAYER_TYPES,
  defaultTournamentType,
  formatStartLife,
  isDraftBotSeatType,
  isHumanSeatType,
  isNativeAiSeatType,
  isSimSeatType,
  normalizeSeatType,
  normalizeTournamentType,
  recommendedFreeMulligans,
  seatTypeLabel,
  tournamentTypeNameOf,
} from './constants'

describe('seat types (U3 plazas HUMAN)', () => {
  it('normalizes enum names, descriptions and legacy aliases', () => {
    expect(normalizeSeatType('HUMAN')).toBe('HUMAN')
    expect(normalizeSeatType('Human')).toBe('HUMAN')
    expect(normalizeSeatType('SIM')).toBe('SIM')
    expect(normalizeSeatType('sim')).toBe('SIM')
    expect(normalizeSeatType('COMPUTER_MAD')).toBe('COMPUTER_MAD')
    expect(normalizeSeatType('Computer - mad')).toBe('COMPUTER_MAD')
    expect(normalizeSeatType('COMPUTER_MONTE_CARLO')).toBe('COMPUTER_MONTE_CARLO')
    expect(normalizeSeatType('Computer - monte carlo')).toBe('COMPUTER_MONTE_CARLO')
    expect(normalizeSeatType('COMPUTER_DRAFT')).toBe('COMPUTER_DRAFT_BOT')
    expect(normalizeSeatType('Computer - draftbot')).toBe('COMPUTER_DRAFT_BOT')
  })

  it('classifies HUMAN, SIM and native AI seats', () => {
    expect(isHumanSeatType('HUMAN')).toBe(true)
    expect(isHumanSeatType('Human')).toBe(true)
    expect(isHumanSeatType('SIM')).toBe(false)
    expect(isSimSeatType('SIM')).toBe(true)
    expect(isSimSeatType('HUMAN')).toBe(false)
    expect(isSimSeatType('COMPUTER_MAD')).toBe(false)
    expect(isNativeAiSeatType('COMPUTER_MAD')).toBe(true)
    expect(isNativeAiSeatType('Computer - mad')).toBe(true)
    expect(isNativeAiSeatType('COMPUTER_MONTE_CARLO')).toBe(true)
    expect(isNativeAiSeatType('HUMAN')).toBe(false)
    expect(isNativeAiSeatType('SIM')).toBe(false)
  })

  it('LBY-5: aiSeatTypes excludes HUMAN and SIM without duplicates', () => {
    expect(aiSeatTypes(['HUMAN', 'SIM', 'COMPUTER_MAD', 'Human', 'COMPUTER_MONTE_CARLO'])).toEqual([
      'COMPUTER_MAD',
      'COMPUTER_MONTE_CARLO',
    ])
  })

  it('LBY-30: the draft bot is not a seat, whatever name the server gives it', () => {
    expect(isDraftBotSeatType('COMPUTER_DRAFT_BOT')).toBe(true)
    expect(isDraftBotSeatType('Computer - draftbot')).toBe(true)
    expect(isDraftBotSeatType('COMPUTER_MAD')).toBe(false)
    expect(aiSeatTypes(['HUMAN', 'COMPUTER_DRAFT_BOT', 'COMPUTER_MAD'])).toEqual(['COMPUTER_MAD'])
    expect(aiSeatTypes(['Human', 'Computer - draftbot'])).toEqual([])
    expect(DEFAULT_PLAYER_TYPES).not.toContain('COMPUTER_DRAFT_BOT')
  })

  it('labels seats for the dropdown', () => {
    expect(seatTypeLabel('HUMAN')).toMatch(/espera/i)
    expect(seatTypeLabel('SIM')).toBe('SIM')
    expect(seatTypeLabel('COMPUTER_DRAFT_BOT')).toMatch(/draftbot/i)
  })
})

describe('tournament types (draft NPE)', () => {
  const serverNames = [
    'Constructed Elimination',
    'Constructed Swiss',
    'Booster Draft Elimination',
    'Booster Draft Swiss',
    'Sealed Elimination',
  ]

  it('default draft type is a real server type', () => {
    expect(serverNames).toContain(DEFAULT_DRAFT_TOURNAMENT_TYPE)
    expect(DEFAULT_DRAFT_TOURNAMENT_TYPE).not.toBe('Booster Draft')
  })

  it('tournamentTypeNameOf unwraps TournamentTypeView objects', () => {
    expect(tournamentTypeNameOf('Booster Draft Elimination')).toBe('Booster Draft Elimination')
    expect(tournamentTypeNameOf({ name: 'Sealed Swiss' })).toBe('Sealed Swiss')
    expect(tournamentTypeNameOf(null)).toBe('')
  })

  it('normalizeTournamentType maps the legacy bare Booster Draft to a valid name', () => {
    expect(normalizeTournamentType('Booster Draft Elimination', serverNames)).toBe('Booster Draft Elimination')
    expect(normalizeTournamentType('Booster Draft', serverNames)).toBe('Booster Draft Elimination')
    expect(normalizeTournamentType('Constructed Swiss', serverNames)).toBe('Constructed Swiss')
    expect(normalizeTournamentType('No Existe', serverNames)).toBe('No Existe')
  })

  it('defaultTournamentType prefers a draft type over names[0]', () => {
    expect(defaultTournamentType(serverNames)).toBe('Booster Draft Elimination')
    expect(defaultTournamentType(['Constructed Elimination', 'Constructed Swiss'])).toBe('Constructed Elimination')
    expect(defaultTournamentType([])).toBe(DEFAULT_DRAFT_TOURNAMENT_TYPE)
  })
})

describe('recommendedFreeMulligans (CR 103.5c)', () => {
  it('recommends 1 for any multiplayer table', () => {
    expect(recommendedFreeMulligans('Free For All', 4)).toBe(1)
    expect(recommendedFreeMulligans('Commander Free For All', 4)).toBe(1)
    expect(recommendedFreeMulligans('Penny Dreadful Commander Free For All', 3)).toBe(1)
    expect(recommendedFreeMulligans('Momir Basic Free For All', 3)).toBe(1)
    expect(recommendedFreeMulligans('Oathbreaker Free For All', 3)).toBe(1)
  })

  it('recommends 1 for Brawl at any player count', () => {
    expect(recommendedFreeMulligans('Brawl Two Player Duel', 2)).toBe(1)
    expect(recommendedFreeMulligans('Brawl Free For All', 4)).toBe(1)
  })

  it('depends on the player count for commander variants without FFA in the name', () => {
    expect(recommendedFreeMulligans('Freeform Unlimited Commander', 2)).toBe(0)
    expect(recommendedFreeMulligans('Freeform Unlimited Commander', 3)).toBe(1)
  })

  it('recommends 0 for 1v1 duel formats', () => {
    expect(recommendedFreeMulligans('Two Player Duel', 2)).toBe(0)
    expect(recommendedFreeMulligans('Commander Two Player Duel', 2)).toBe(0)
    expect(recommendedFreeMulligans('Tiny Leaders Two Player Duel', 2)).toBe(0)
    expect(recommendedFreeMulligans('Freeform Commander Two Player Duel', 3)).toBe(0)
    expect(recommendedFreeMulligans('', 2)).toBe(0)
  })
})

describe('buildWizardSteps', () => {
  const ids = (steps: ReturnType<typeof buildWizardSteps>) => steps.map((s) => s.id)

  it('LBY-42: a match has the general, timing, security and seats sections, with no review', () => {
    expect(ids(buildWizardSteps({ dev: false }))).toEqual(['general', 'timing', 'security', 'seats'])
    expect(ids(buildWizardSteps({ kind: 'match', dev: false }))).toEqual(['general', 'timing', 'security', 'seats'])
  })

  it('the dev section closes the list in dev builds', () => {
    const steps = ids(buildWizardSteps({ dev: true }))
    expect(steps.slice(-2)).toEqual(['seats', 'dev'])
  })

  it('TRN-1: a tournament has exactly three steps: format, rules and seats, with no review and no dev step', () => {
    expect(ids(buildWizardSteps({ kind: 'tourney', dev: false }))).toEqual(['format', 'rules', 'seats'])
    expect(ids(buildWizardSteps({ kind: 'tourney', dev: true }))).toEqual(['format', 'rules', 'seats'])
  })
})

describe('formatStartLife', () => {
  it('LBY-15: matches the starting life each XMage match type applies', () => {
    expect(formatStartLife('Commander Free For All', 'Variant Magic - Commander')).toBe(40)
    expect(formatStartLife('Commander Two Player Duel', 'Variant Magic - Commander')).toBe(40)
    expect(formatStartLife('Free For All', 'Constructed - Modern')).toBe(20)
    expect(formatStartLife('Two Player Duel', 'Limited')).toBe(20)
    expect(formatStartLife('Brawl Free For All', 'Variant Magic - Brawl')).toBe(30)
    expect(formatStartLife('Brawl Two Player Duel', 'Variant Magic - Brawl')).toBe(25)
    expect(formatStartLife('Momir Basic Free For All', 'Variant Magic - Momir Basic')).toBe(24)
  })

  it('LBY-15: applies the deck-type overrides the server makes', () => {
    expect(formatStartLife('Commander Free For All', 'Variant Magic - Duel Commander')).toBe(30)
    expect(formatStartLife('Commander Two Player Duel', 'Variant Magic - Duel Commander')).toBe(20)
    expect(formatStartLife('Commander Two Player Duel', 'Variant Magic - MTGO 1v1 Commander')).toBe(30)
    expect(formatStartLife('Commander Two Player Duel', 'Variant Magic - Centurion Commander')).toBe(25)
    expect(formatStartLife('Penny Dreadful Commander Free For All', 'Variant Magic - Duel Penny Dreadful Commander')).toBe(30)
  })

  it('LBY-15: knows every default game type and nothing else', () => {
    for (const g of DEFAULT_GAME_TYPES) expect(formatStartLife(g.name, '')).not.toBeNull()
    expect(formatStartLife('Some Future Variant', '')).toBeNull()
  })
})

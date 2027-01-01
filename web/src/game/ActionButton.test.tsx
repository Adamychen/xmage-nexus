// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import ActionButton from './ActionButton'
import type { GameView, PlayerView } from '../net/types'
import { makeCard, makeGameView, makePlayer } from '../__fixtures__/gameViews'
import { setLanguage } from '../i18n'

const ATTACK = [{ attackers: { c1: { id: 'c1', name: 'Grizzly Bears' } }, blockers: {} }] as unknown as GameView['combat']

function game(active: 'me' | 'mira', extra: Partial<GameView> = {}, me: Partial<PlayerView> = {}): GameView {
  return makeGameView({
    turn: 4,
    players: [
      makePlayer({ playerId: 'p1', name: 'Alice', controlled: true, hasPriority: true, isActive: active === 'me', ...me }),
      makePlayer({ playerId: 'p2', name: 'Mira', isActive: active === 'mira' }),
    ],
    activePlayerId: active === 'me' ? 'p1' : 'p2',
    activePlayerName: active === 'me' ? 'Alice' : 'Mira',
    priorityPlayerName: 'Alice',
    ...extra,
  })
}

function button(view: GameView, props: { inAdditionalPhase?: boolean; busy?: boolean } = {}) {
  cleanup()
  const { container } = render(
    <ActionButton game={view} feedback={null} gameId="g-1" canPass onPass={vi.fn()} onSkip={vi.fn()} {...props} />,
  )
  const btn = container.querySelector<HTMLButtonElement>('.big-action-btn')!
  return {
    btn,
    label: btn.querySelector('.action-btn-label')!.textContent,
    sublabel: btn.querySelector('.action-btn-sublabel')?.textContent ?? null,
    glyph: btn.querySelector('.action-btn-icon .phase-glyph') != null,
  }
}

describe('PRM-25: the priority button says what pressing it does', () => {
  beforeEach(() => setLanguage('en'))
  afterEach(() => cleanup())

  it.each([
    ['UPKEEP', 'To draw'],
    ['DRAW', 'To main 1'],
    ['PRECOMBAT_MAIN', 'To combat'],
    ['BEGIN_COMBAT', 'To attackers'],
    ['DECLARE_ATTACKERS', 'To blockers'],
    ['DECLARE_BLOCKERS', 'To damage'],
    ['FIRST_COMBAT_DAMAGE', 'Regular damage'],
    ['COMBAT_DAMAGE', 'End combat'],
    ['END_COMBAT', 'To main 2'],
    ['POSTCOMBAT_MAIN', 'End turn'],
  ])('PRM-25: on my turn with an empty stack, %s reads "%s"', (step, text) => {
    const { btn, label, sublabel, glyph } = button(game('me', { step, combat: ATTACK }))
    expect(label).toBe(text)
    expect(sublabel).toBe('Your Turn')
    expect(glyph).toBe(true)
    expect(btn.className).toContain('action-priority')
    expect(btn.title).toContain('if every player passes')
  })

  it('PRM-25: on my turn it names the step too while nobody holds priority yet', () => {
    expect(button(game('me', { priorityPlayerName: '' }, { hasPriority: false })).label).toBe('To combat')
  })

  it('PRM-25: a next step the view cannot tell is "Next phase", with no phase drawn on it', () => {
    expect(button(game('me', { step: 'UPKEEP', turn: 1 }))).toMatchObject({ label: 'Next phase', glyph: false })
    expect(button(game('me', { step: 'END_COMBAT' }), { inAdditionalPhase: true }).label).toBe('Next phase')
  })

  it('PRM-25: with something on the stack it resolves the top object, by name, and no phase is promised', () => {
    const stack = { s2: makeCard({ name: 'Counterspell' }), s1: makeCard({ name: 'Lightning Bolt' }) }
    for (const active of ['me', 'mira'] as const) {
      const { btn, label, sublabel, glyph } = button(game(active, { stack }))
      expect(label).toBe('Resolve')
      expect(sublabel).toBe('Counterspell \u00b7 Stack (2)')
      expect(glyph).toBe(false)
      expect(btn.className).toContain('action-resolve')
      expect(btn.className).not.toContain('action-priority')
      expect(btn.title).toContain('The phase does not change')
    }
  })

  it('PRM-25: an ability on the stack goes by its source, and by its kind when it has no name', () => {
    const ability = makeCard({ name: 'Ability', abilityType: 'Triggered', sourceCard: makeCard({ name: 'Soul Warden' }) })
    expect(button(game('me', { stack: { a: ability } })).sublabel).toBe('Soul Warden \u00b7 Stack (1)')
    const nameless = makeCard({ name: '', abilityType: 'Triggered', cardTypes: ['ABILITY'] })
    expect(button(game('me', { stack: { a: nameless } })).sublabel).toMatch(/^\S.* \u00b7 Stack \(1\)$/)
  })

  it("PRM-25: on an opponent's turn it passes, and says whose turn and which step it is", () => {
    const { btn, label, sublabel, glyph } = button(game('mira', { step: 'DECLARE_BLOCKERS', combat: ATTACK }))
    expect(label).toBe('Pass')
    expect(sublabel).toBe("Mira's turn \u00b7 Blockers")
    expect(glyph).toBe(false)
    expect(btn.title).toContain('Lets their turn go on')
  })

  it('PRM-25: an active skip and a press on its way read as before', () => {
    const skipping = button(game('me', {}, { passedUntilEndOfTurn: true }))
    expect(skipping.label).toBe('Pass Priority')
    expect(skipping.sublabel).toMatch(/^Skipping to/)
    expect(button(game('me'), { busy: true })).toMatchObject({ label: 'Sending\u2026', sublabel: null, glyph: false })
  })
})

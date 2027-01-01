import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import CommandZone from './CommandZone'
import type { PlayerView } from '../net/types'
import { commanderInfoRule } from '../__fixtures__/gameViews'

describe('CommandZone', () => {
  it('renders nothing when there are no commanders or emblems', () => {
    const fakePlayer: Partial<PlayerView> = {
      name: 'Player1',
      commandList: [],
      helperCards: {},
    }

    const { container } = render(
      <CommandZone player={fakePlayer as PlayerView} side="my" />
    )
    expect(container.firstChild).toBeNull()
  })

  it('BRD-45: renders 1 commander with the Commander symbol and the tax badge, and handles click to cast', () => {
    const onCardClick = vi.fn()
    const fakePlayer: Partial<PlayerView> = {
      name: 'Player1',
      commandList: [
        {
          id: 'cmd-atrata',
          name: 'Etrata, Deadly Fugitive',
          manaValue: 3,
          rules: [commanderInfoRule(2)],
          mageObjectType: 'COMMANDER',
        } as any,
      ],
    }

    const { container } = render(
      <CommandZone
        player={fakePlayer as PlayerView}
        side="my"
        playableIds={new Set(['cmd-atrata'])}
        onCardClick={onCardClick}
      />
    )

    expect(container.querySelector('.command-zone')).not.toBeNull()
    expect(container.querySelector('.commander-badge')).not.toBeNull()
    // BRD-45: the symbol itself, not a generic crown glyph.
    expect(container.querySelector('.commander-badge .commander-mark path')).not.toBeNull()
    expect(container.querySelector('.commander-badge .lucide')).toBeNull()
    expect(container.querySelector('[data-testid="commander-tax"]')?.getAttribute('data-tax')).toBe('4') // 2 casts * 2 tax = +4

    const slot = container.querySelector('[data-card-id="cmd-atrata"]')
    expect(slot).not.toBeNull()
    if (slot) {
      fireEvent.click(slot)
      expect(onCardClick).toHaveBeenCalledWith('cmd-atrata')
    }
  })

  it('renders commanders as compact tiles with the compact card style', () => {
    const fakePlayer: Partial<PlayerView> = {
      name: 'Player1',
      commandList: [
        { id: 'cmd-1', name: 'Krenko, Mob Boss', manaValue: 4, mageObjectType: 'COMMANDER' } as any,
      ],
    }

    const { container, rerender } = render(<CommandZone player={fakePlayer as PlayerView} side="my" compactCards />)
    expect(container.querySelector('.command-zone.art-tiles')).not.toBeNull()
    expect(container.querySelector('[data-card-id="cmd-1"]')?.classList.contains('is-compact')).toBe(true)

    rerender(<CommandZone player={fakePlayer as PlayerView} side="my" />)
    expect(container.querySelector('.command-zone.art-tiles')).toBeNull()
    expect(container.querySelector('.is-compact')).toBeNull()
  })

  it('renders 2 partner commanders with independent tax badges and click triggers', () => {
    const onCardClick = vi.fn()
    const fakePlayer: Partial<PlayerView> = {
      name: 'PartnerPlayer',
      commandList: [
        {
          id: 'cmd-kraum',
          name: "Kraum, Ludevic's Opus",
          manaValue: 5,
          rules: [commanderInfoRule(1)],
          mageObjectType: 'COMMANDER',
        } as any,
        {
          id: 'cmd-tymna',
          name: 'Tymna the Weaver',
          manaValue: 3,
          rules: [commanderInfoRule(3)],
          mageObjectType: 'COMMANDER',
        } as any,
      ],
    }

    const { container } = render(
      <CommandZone
        player={fakePlayer as PlayerView}
        side="my"
        playableIds={new Set(['cmd-kraum', 'cmd-tymna'])}
        onCardClick={onCardClick}
      />
    )

    const commanderBadges = container.querySelectorAll('.commander-badge')
    expect(commanderBadges.length).toBe(2) // 2 crowns

    const taxes = [...container.querySelectorAll('[data-testid="commander-tax"]')].map((b) => b.getAttribute('data-tax'))
    expect(taxes).toEqual(['2', '6'])

    const kraumSlot = container.querySelector('[data-card-id="cmd-kraum"]')
    const tymnaSlot = container.querySelector('[data-card-id="cmd-tymna"]')
    expect(kraumSlot).not.toBeNull()
    expect(tymnaSlot).not.toBeNull()

    if (kraumSlot) {
      fireEvent.click(kraumSlot)
      expect(onCardClick).toHaveBeenCalledWith('cmd-kraum')
    }
    if (tymnaSlot) {
      fireEvent.click(tymnaSlot)
      expect(onCardClick).toHaveBeenCalledWith('cmd-tymna')
    }
  })

  it('renders 2 partner commanders and 1 companion simultaneously', () => {
    const fakePlayer: Partial<PlayerView> = {
      name: 'PartnerCompanionPlayer',
      commandList: [
        {
          id: 'cmd-thrasios',
          name: 'Thrasios, Triton Hero',
          manaValue: 2,
          mageObjectType: 'COMMANDER',
        } as any,
        {
          id: 'cmd-vialsmasher',
          name: 'Vial Smasher the Fierce',
          manaValue: 3,
          mageObjectType: 'COMMANDER',
        } as any,
        {
          id: 'companion-lurrus',
          name: 'Lurrus of the Dream-Den',
          manaValue: 3,
          mageObjectType: 'COMPANION',
          rules: ['Companion — Each permanent card in your starting deck has mana value 2 or less.'],
        } as any,
      ],
    }

    const { container } = render(
      <CommandZone player={fakePlayer as PlayerView} side="my" />
    )

    const marks = container.querySelectorAll('.commander-badge')
    const companions = container.querySelectorAll('.companion-badge')

    expect(marks.length).toBe(2) // 2 Partner commanders
    expect(companions.length).toBe(1) // 1 Companion, which keeps its star (BRD-45)
    expect(container.querySelectorAll('.commander-badge .commander-mark').length).toBe(2)
  })

  it('BRD-78: draws the commander and leaves emblems and planes to the plaques', () => {
    const player = {
      name: 'Player1',
      commandList: [
        { id: 'cmd', name: 'Krenko, Mob Boss', mageObjectType: 'COMMANDER' },
        { id: 'em', name: 'Emblem - Teferi, Hero of Dominaria', mageObjectType: 'EMBLEM' },
        { id: 'pl', name: 'Plane - Akoum', expansionSetCode: 'PCA', rules: [] },
      ],
    } as unknown as PlayerView
    const { container } = render(<CommandZone player={player} side="my" />)
    expect([...container.querySelectorAll('[data-card-id]')].map((el) => el.getAttribute('data-card-id'))).toEqual(['cmd'])
    const { container: noCommander } = render(<CommandZone player={{ ...player, commandList: (player.commandList as unknown[]).slice(1) } as PlayerView} side="my" />)
    expect(noCommander.firstChild).toBeNull()
  })

  it('filters out XMage internal system helper emblems like Day/Night trackers', () => {
    const fakePlayer: Partial<PlayerView> = {
      name: 'Player1',
      commandList: [],
      helperCards: {
        'helper-day-night': {
          id: 'helper-day-night',
          name: 'Helper Emblem',
          displayName: 'Helper Emblem',
          rules: ["Day or night.\n<br/><hintstart/>It's neither day nor night."],
          manaValue: 0,
        },
      },
    }

    const { container } = render(
      <CommandZone player={fakePlayer as PlayerView} side="my" />
    )

    expect(container.firstChild).toBeNull() // Correctly ignored
  })

  it('filters out reminder tokens like Radiation, Poison, Monarch, Energy in commandList', () => {
    const fakePlayer: Partial<PlayerView> = {
      name: 'Player1',
      commandList: [
        {
          id: 'rad-reminder',
          name: 'Radiation',
          displayName: 'Radiation',
          rules: ['At the beginning of your precombat main phase...'],
          manaValue: 0,
        } as any,
        {
          id: 'monarch-reminder',
          name: 'The Monarch',
          displayName: 'The Monarch',
          manaValue: 0,
        } as any,
      ],
    }

    const { container } = render(
      <CommandZone player={fakePlayer as PlayerView} side="my" />
    )

    expect(container.firstChild).toBeNull() // Correctly ignored
  })
})

describe('CommandZone commander tax pip (real server shape)', () => {
  it('shows the tax pip from the rules line when the view has no castCount field', () => {
    const player = {
      name: 'Player1',
      commandList: [
        {
          id: 'cmd-krenko',
          name: 'Krenko, Mob Boss',
          mageObjectType: 'COMMANDER',
          expansionSetCode: 'M13',
          cardNumber: '138',
          rules: ['{T}: Create X 1/1 red Goblin creature tokens.', '<b>Commander</b> 2 times played from the command zone.'],
        },
      ],
      helperCards: {},
    } as unknown as PlayerView
    const { container } = render(<CommandZone player={player} side="opp" />)
    const badge = container.querySelector('[data-testid="commander-tax"]')
    expect(badge?.getAttribute('data-tax')).toBe('4')
    // BRD-45: the tax lives in the commander chip, beside the symbol.
    expect(badge?.querySelector('.commander-tax')?.textContent).toBe('+4')
    expect(badge?.querySelector('.commander-mark')).not.toBeNull()
  })

  it('shows no pip before the first cast', () => {
    const player = {
      name: 'Player1',
      commandList: [{ id: 'cmd-krenko', name: 'Krenko, Mob Boss', mageObjectType: 'COMMANDER', rules: ['<b>Commander</b>'] }],
      helperCards: {},
    } as unknown as PlayerView
    const { container } = render(<CommandZone player={player} side="opp" />)
    expect(container.querySelector('.commander-badge')).not.toBeNull()
    expect(container.querySelector('[data-testid="commander-tax"]')).toBeNull()
  })
})

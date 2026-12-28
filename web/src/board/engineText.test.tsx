import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CardIcons from './CardIcons'
import CardInspector from './CardInspector'
import FloatingCardPreview from './FloatingCardPreview'
import StackBubble from './StackBubble'
import RenderedCard from '../cards/rendered/RenderedCard'
import FormattedText from '../game/FormattedText'
import TriggerOrderDialog from '../game/TriggerOrderDialog'
import type { FeedbackPrompt } from '../game/feedback'
import { parseFeedback } from '../game/feedback/parse'
import { infoWindowTitle } from '../game/infoWindowState'
import { t } from '../i18n'
import { setState } from '../state/store'
import type { CardView, PermanentView } from '../net/types'

vi.mock('../cards/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/cardImages')>()),
  awaitImageUrl: vi.fn().mockResolvedValue(null),
}))

const RAW_MARKUP = /ICON_[A-Z]|\[[0-9a-f]{3}\]|hintstart|<\/?(?:br|font)\b/i

/** Every string the player can read or a screen reader can say, joined. */
function readable(root: ParentNode = document.body): string {
  const parts = [root.textContent ?? '']
  for (const el of root.querySelectorAll('[title], [aria-label], [alt]')) {
    for (const name of ['title', 'aria-label', 'alt']) parts.push(el.getAttribute(name) ?? '')
  }
  return parts.join('\n')
}

const STOMPER_ID = '5b2e0000-0000-4000-8000-000000000001'
const OTHER_ID = 'a1c30000-0000-4000-8000-000000000002'

const HINTS = [
  '<br/><hintstart/>',
  'Lands you control: 4',
  "ICON_BADIt's your turn",
  "ICON_GOODA creature died this turn",
  "ICON_RESTRICTCan't attack (Topiary Stomper [5b2])",
  "ICON_RESTRICTCan't block (Pacifism [a1c])",
  `ICON_REQUIREMust block attacker <font color='#90EE90' object_id='${OTHER_ID}'>Runeclaw Bear</font> [a1c] (Lure [4d1])`,
]

const stomper = {
  id: STOMPER_ID,
  name: 'Topiary Stomper',
  displayName: 'Topiary Stomper',
  cardTypes: ['CREATURE'],
  power: '4',
  toughness: '4',
  manaValue: 3,
  expansionSetCode: 'SNC',
  cardNumber: '160',
  rules: ['Vigilance', "{this} can't attack or block unless you control seven or more lands.", ...HINTS],
  cardIcons: [
    {
      cardIconType: 'OTHER_HAS_RESTRICTIONS',
      text: '',
      hint: "Can't attack (Topiary Stomper [5b2])<br>Can't block (Pacifism [a1c])",
    },
  ],
} as unknown as PermanentView

const dungeon = {
  id: 'd0000000-0000-4000-8000-000000000003',
  name: 'Lost Mine of Phandelver',
  cardTypes: [],
  manaValue: 0,
  rules: [
    'ICON_DUNGEON_ROOM_CURRENTGoblin Lair &mdash; When you enter this room, create a 1/1 red Goblin creature token.',
    'ICON_DUNGEON_ROOM_NEXTDark Pool &mdash; When you enter this room, each opponent loses 1 life.',
  ],
} as unknown as CardView

const rect = { left: 100, top: 100, right: 200, bottom: 240, width: 100, height: 140 } as DOMRect
const board = { left: 0, top: 0, right: 1200, bottom: 800, width: 1200, height: 800 } as DOMRect

afterEach(() => {
  cleanup()
  act(() => setState({ inspectedCard: null, game: null }))
})

describe('the server\'s own notation never reaches the player', () => {
  it('CRD-20: the tooltip of a restriction names the card behind it, and not the card itself', () => {
    const { container } = render(<CardIcons icons={stomper.cardIcons as never} cardId={STOMPER_ID} />)
    const icon = container.querySelector('.card-icon.restriction')!
    expect(icon.getAttribute('aria-label')).toBe("Can't attack: Can't block (Pacifism)")
    fireEvent.pointerEnter(icon)
    expect(document.querySelector('.badge-tip-title')?.textContent).toBe("Can't attack")
    expect(document.querySelector('.badge-tip-body')?.textContent).toBe("Can't block (Pacifism)")
    expect(readable()).not.toMatch(RAW_MARKUP)
  })

  it('CRD-20: a second copy of the same card is another card, so it is named', () => {
    const { container } = render(<CardIcons icons={stomper.cardIcons as never} cardId={OTHER_ID} />)
    expect(container.querySelector('.card-icon.restriction')?.getAttribute('aria-label'))
      .toBe("Can't attack (Topiary Stomper): Can't block")
  })

  it('CRD-20: a source with no name to say, a face down card, leaves no empty brackets', () => {
    const icons = [{ cardIconType: 'OTHER_HAS_RESTRICTIONS', text: '', hint: "Can't block ( [a1c])" }]
    const { container } = render(<CardIcons icons={icons as never} cardId={STOMPER_ID} />)
    expect(container.querySelector('.card-icon.restriction')?.getAttribute('aria-label')).toBe("Can't block")
  })

  it('CRD-20: the inspector writes the hints as text', () => {
    act(() => setState({ inspectedCard: stomper }))
    render(<CardInspector />)
    const rules = [...document.querySelectorAll('.card-inspector-rule')].map((p) => p.textContent)
    expect(rules).toContain('Lands you control: 4')
    expect(rules).toContain("⊘ Can't attack")
    expect(rules).toContain("⊘ Can't block (Pacifism)")
    expect(rules).toContain('⚠ Must block attacker Runeclaw Bear (Lure)')
    expect(readable()).not.toMatch(RAW_MARKUP)
  })

  it.each([
    ['a creature', stomper as CardView],
    ['a dungeon', dungeon],
  ])('CRD-20: the inspector, the preview, the rendered card and the stack bubble are clean for %s', (_, card) => {
    const surfaces = [
      <CardInspector key="inspector" />,
      <FloatingCardPreview key="preview" card={card} anchorRect={rect} boardRect={board} />,
      <RenderedCard key="rendered" card={card} />,
      <StackBubble
        key="bubble"
        card={{ ...card, rules: (card.rules ?? []).filter((r) => !/hintstart/.test(r)) }}
        ctrl={{ name: 'Alice', isMe: true, isOpponent: false, avatarIcon: 'user' }}
        depth={0}
        open
        placement={'below' as never}
        onToggle={() => {}}
        onEnter={() => {}}
        onLeave={() => {}}
      />,
      <FormattedText key="log" text={(card.rules ?? []).join('<br>')} />,
    ]
    for (const surface of surfaces) {
      act(() => setState({ inspectedCard: surface.key === 'inspector' ? card : null }))
      const { unmount } = render(surface)
      expect(readable().length, String(surface.key)).toBeGreaterThan(20)
      expect(readable(), String(surface.key)).not.toMatch(RAW_MARKUP)
      unmount()
    }
  })

  it('CRD-20: the trigger order dialog names the related objects without their ids', () => {
    const id = '11111111-1111-1111-1111-111111111111'
    const prompt: FeedbackPrompt = {
      method: 'GAME_TARGET',
      gameId: 'g1',
      title: 'Trigger order',
      message: 'Pick triggered ability (goes to the stack first)',
      mode: 'uuid',
      options: [{ id, label: 'Soul Warden', value: id }],
      min: 1,
      max: 1,
      cards: [{
        id,
        name: 'Soul Warden',
        rules: ['Whenever another creature enters, you gain 1 life.', "<i>Related objects: <font color='#90EE90'>Elvish Mystic</font> [2a4]</i>"],
      }],
      isTriggerOrder: true,
    }
    render(<TriggerOrderDialog prompt={prompt} sendNow={vi.fn() as never} busy={false} />)
    expect(document.querySelector('.trigger-related')?.textContent).toBe('Related objects: Elvish Mystic')
    expect(readable()).not.toMatch(RAW_MARKUP)
  })

  it('CRD-20: a prompt keeps neither the id of the card that asks nor those in its question', () => {
    const prompt = parseFeedback('GAME_ASK', 'g1', {
      message: `Destroy <font color='#90EE90' object_id='${OTHER_ID}'>Runeclaw Bear</font> [a1c] with {this}?`,
      options: { secondMessage: `<font color='#90EE90' object_id='${STOMPER_ID}'>Topiary Stomper</font> [5b2]` },
    })
    expect(prompt?.message).toBe('Destroy Runeclaw Bear with Topiary Stomper?')
    expect(prompt?.sourceName).toBe('Topiary Stomper')
    expect(prompt?.sourceId).toBe(STOMPER_ID)
  })

  it('CRD-20: a window of revealed cards is titled with the name the server recorded, without the id', () => {
    const frame = JSON.parse(readFileSync(resolve(__dirname, '../../fixtures/recorded/energy.json'), 'utf8'))
    const name = frame.gameView.revealed[0].name as string
    expect(name).toMatch(RAW_MARKUP)
    expect(infoWindowTitle(t as never, 'revealed', name)).toContain('Attune with Aether')
    expect(infoWindowTitle(t as never, 'revealed', name)).not.toMatch(RAW_MARKUP)
  })
})

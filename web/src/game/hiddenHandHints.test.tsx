import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CardInspector from '../board/CardInspector'
import FloatingCardPreview from '../board/FloatingCardPreview'
import { cardHintValues } from '../board/hintValues'
import RenderedCard from '../cards/rendered/RenderedCard'
import { makeCard, makeGameView, makePermanent, makePlayer } from '../__fixtures__/gameViews'
import type { CardView, GameView } from '../net/types'
import { handleMessage } from '../state/eventHandler'
import { upsertMatch } from '../state/matches'
import { getState, setState } from '../state/store'

vi.mock('../cards/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/cardImages')>()),
  awaitImageUrl: vi.fn().mockResolvedValue(null),
}))

const PRINTED = 'Reveal a land card in your hand: 1 damage to any target.'
const LANDS = 'Land cards in your hand: 2'
const SIDEBOARD = 'Cards in your sideboard: 7'
const SIZE = 'cards in your hand: 5'
const TABLE = 'Lands you control: 4'
const RULES = [PRINTED, '<br/><hintstart/>', LANDS, SIDEBOARD, SIZE, TABLE]
const GAME_ID = 'hidden-hints'

const card = (id: string, over: Partial<CardView> = {}) => makeCard({ name: 'Scorched Earth', id, rules: [...RULES], ...over })

/** Ana and Luis have the same card in every zone; `viewer` is who the server built the view for. */
function table(viewer: 'ana' | 'luis' | 'nobody'): GameView {
  const player = (id: 'ana' | 'luis') =>
    makePlayer({
      playerId: id,
      name: id,
      controlled: viewer === id,
      battlefield: { [`${id}-perm`]: makePermanent({ name: 'Scorched Earth', id: `${id}-perm`, rules: [...RULES], controllerId: id }) },
      graveyard: { [`${id}-grave`]: card(`${id}-grave`) },
      exile: { [`${id}-exile`]: card(`${id}-exile`) },
      topCard: card(`${id}-top`),
      commandList: [card(`${id}-command`)],
    })
  return makeGameView({
    players: [player('ana'), player('luis')],
    myHand: viewer === 'nobody' ? {} : { [`${viewer}-hand`]: card(`${viewer}-hand`) },
    stack: {
      'ana-spell': card('ana-spell', { controllerId: 'ana' }),
      'ana-ability': makeCard({ name: 'Ability', id: 'ana-ability', controllerId: 'ana', rules: [...RULES], sourceCard: card('ana-source') }),
      'ana-split': card('ana-split', { controllerId: 'ana', leftSplitRules: [...RULES], rightSplitRules: [...RULES], secondCardFace: card('ana-back') }),
    },
    exiles: [{ id: 'zone', name: 'Exile', cards: { 'ana-exile': card('ana-exile') } }] as never,
    revealed: [{ name: 'Revealed', cards: { 'ana-library': card('ana-library') } }] as never,
  })
}

const receive = (game: GameView, method = 'GAME_UPDATE', extra?: Record<string, unknown>) =>
  handleMessage({ type: 'event', method, objectId: GAME_ID, data: extra ? { gameView: game, ...extra } : game } as never)

/** The cards of one player in the state, by id, wherever a card is nested. */
function cardsOf(owner: 'ana' | 'luis', root: unknown = getState().game): Map<string, string> {
  const found = new Map<string, string>()
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const { id, rules } = node as CardView
    if (rules && id?.startsWith(owner)) {
      const { leftSplitRules, rightSplitRules } = node as CardView
      found.set(id, (found.get(id) ?? '') + [...rules, ...(leftSplitRules ?? []), ...(rightSplitRules ?? [])].join('\n'))
    }
    Object.values(node).forEach(visit)
  }
  visit(root)
  return found
}

/** What each place that prints the text of a card says of it. */
function printed(shown: CardView): string[] {
  const rect = { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 } as DOMRect
  setState({ inspectedCard: shown })
  return [
    <FloatingCardPreview key="preview" card={shown} anchorRect={rect} inModal />,
    <RenderedCard key="drawn" card={shown} />,
    <CardInspector key="inspector" />,
  ].map((place) => {
    render(place)
    const text = document.body.textContent ?? ''
    cleanup()
    return text
  })
}

beforeEach(() => setState({ game: null, gameId: GAME_ID, phase: 'game', matches: {}, feedback: null }))
afterEach(() => {
  cleanup()
  setState({ game: null, gameId: null, feedback: null, inspectedCard: null })
})

describe("CRD-22: what a card counts in a player's hand", () => {
  for (const viewer of ['luis', 'nobody'] as const) {
    it(`CRD-22: is in no card of hers that ${viewer === 'nobody' ? 'a spectator' : 'a rival'} receives`, () => {
      receive(table(viewer))
      const cards = cardsOf('ana')
      expect(cards.size).toBeGreaterThanOrEqual(10)
      for (const [id, text] of cards) {
        expect(text, id).not.toContain(LANDS)
        expect(text, id).not.toContain(SIDEBOARD)
        expect(text, id).toContain(PRINTED)
        expect(text, id).toContain(SIZE)
        expect(text, id).toContain(TABLE)
      }
    })
  }

  it('CRD-22: stays on every card of the player who controls it', () => {
    receive(table('ana'))
    const cards = cardsOf('ana')
    expect(cards.delete('ana-library')).toBe(true)
    for (const [id, text] of cards) expect(text, id).toContain(LANDS)
    for (const [id, text] of cardsOf('luis')) expect(text, id).not.toContain(LANDS)
  })

  it('CRD-22: is not printed by the preview, the drawn card or the inspector of a rival', () => {
    receive(table('luis'))
    for (const text of printed(getState().game!.players![0].battlefield['ana-perm'])) {
      expect(text).toContain(TABLE)
      expect(text).not.toContain(LANDS)
    }
    receive(table('ana'))
    for (const text of printed(getState().game!.players![0].battlefield['ana-perm'])) expect(text).toContain(LANDS)
  })

  it("BRD-82: the numbers on the card are the same for the whole table", () => {
    const numbers = (viewer: 'ana' | 'luis' | 'nobody') => {
      receive(table(viewer))
      return cardHintValues(getState().game!.players![0].battlefield['ana-perm'].rules).map((v) => v.value)
    }
    for (const viewer of ['ana', 'luis', 'nobody'] as const) expect(numbers(viewer), viewer).toEqual([5, 4])
  })

  it('CRD-22: is taken out of a game that is not on screen and of a replay', () => {
    setState({ gameId: null, phase: 'lobby' })
    upsertMatch(GAME_ID, {})
    receive(table('luis'))
    const off = cardsOf('ana', getState().matches[GAME_ID].view)
    receive(table('nobody'), 'REPLAY_UPDATE')
    const replayed = cardsOf('ana')
    for (const cards of [off, replayed]) {
      expect(cards.size).toBeGreaterThan(0)
      for (const [id, text] of cards) expect(text, id).not.toContain(LANDS)
    }
  })

  it('CRD-22: is not in the cards a prompt shows, unless they are his own', () => {
    receive(table('luis'), 'GAME_TARGET', {
      message: 'Choose a card',
      cardsView1: { 'ana-grave': card('ana-grave'), 'luis-grave': card('luis-grave') },
    })
    const rules = new Map(getState().feedback?.cards?.map((c) => [c.id, c.rules?.join('\n')]))
    expect(rules.get('ana-grave')).toContain(TABLE)
    expect(rules.get('ana-grave')).not.toContain(LANDS)
    expect(rules.get('luis-grave')).toContain(LANDS)
  })

  it('CRD-22: leaves no empty hint section behind', () => {
    const game = table('luis')
    game.players![0].battlefield['ana-perm'].rules = [PRINTED, '<br/><hintstart/>', LANDS]
    receive(game)
    expect(getState().game!.players![0].battlefield['ana-perm'].rules).toEqual([PRINTED])
  })
})

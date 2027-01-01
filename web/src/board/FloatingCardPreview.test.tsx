import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import FloatingCardPreview from './FloatingCardPreview'
import { setLanguage } from '../i18n'
import { setSetting } from '../state/store'
import { RECORDED_SHAPES, cardShapesGameView } from '../__fixtures__/cardShapes'
import { tokenCopiesGameView } from '../__fixtures__/tokenCopies'
import clonesFrame from '../../fixtures/recorded/clones.json' with { type: 'json' }
import type { CardView, PermanentView, GameView } from '../net/types'

vi.mock('../cards/cardImages', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../cards/cardImages')>()),
  awaitImageUrl: vi.fn().mockResolvedValue('https://img.test/card.jpg'),
  cardName: vi.fn().mockImplementation((c: CardView) => c.name || '?'),
  getSourceCardName: vi.fn().mockImplementation((c: CardView) => c.name || '?'),
  isAbilityCard: vi.fn().mockReturnValue(false),
}))

describe('FloatingCardPreview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  const dummyBoardRect = {
    left: 0,
    top: 0,
    right: 1200,
    bottom: 800,
    width: 1200,
    height: 800,
  } as DOMRect

  it('renders null when card is null or face down', () => {
    const { container } = render(
      <FloatingCardPreview card={null} anchorRect={null} boardRect={null} />,
    )
    expect(container.firstChild).toBeNull()

    const faceDownCard: CardView = {
      name: 'Secret',
      manaValue: 0,
      faceDown: true,
    }
    const { container: container2 } = render(
      <FloatingCardPreview
        card={faceDownCard}
        anchorRect={{ left: 100, top: 100, right: 200, bottom: 240, width: 100, height: 140 } as DOMRect}
        boardRect={dummyBoardRect}
      />,
    )
    expect(container2.firstChild).toBeNull()
  })

  it('BRD-81: a battle lies down in the preview, with its image turned, and a rendered one stands', async () => {
    const battle = { name: 'Invasion of Zendikar', manaValue: 4, cardTypes: ['BATTLE'], defense: '3' } as PermanentView
    const anchor = { left: 100, top: 100, right: 200, bottom: 240, width: 100, height: 140 } as DOMRect
    const { container, findByAltText } = render(<FloatingCardPreview card={battle} anchorRect={anchor} boardRect={dummyBoardRect} />)
    expect((await findByAltText('Invasion of Zendikar')).classList.contains('sideways-art')).toBe(true)
    const preview = container.querySelector<HTMLElement>('.floating-card-preview')!
    expect(preview.classList.contains('is-sideways')).toBe(true)
    expect(preview.style.height).toBe('320px')
    act(() => setSetting('cardRender', 'rendered'))
    expect(preview.classList.contains('is-sideways')).toBe(false)
    expect(preview.style.height).toBe('448px')
    act(() => setSetting('cardRender', 'image'))
  })

  it('positions battlefield card preview to the right when space allows', () => {
    const card: PermanentView = {
      name: 'Raging Goblin',
      manaValue: 1,
      cardTypes: ['CREATURE'],
      power: '1',
      toughness: '1',
    }

    const anchorRect = {
      left: 300,
      top: 300,
      right: 390,
      bottom: 426,
      width: 90,
      height: 126,
    } as DOMRect

    const { container } = render(
      <FloatingCardPreview
        card={card}
        anchorRect={anchorRect}
        boardRect={dummyBoardRect}
      />,
    )

    const preview = container.querySelector('.floating-card-preview') as HTMLElement
    expect(preview).toBeTruthy()
    // relRight = 390 -> left should be 390 + 16 = 406px
    expect(preview.style.left).toBe('406px')
    expect(preview.textContent).toContain('1/1')
  })

  it('positions hand card preview upwards above the hand', () => {
    const card: CardView = {
      name: 'Mountain',
      manaValue: 0,
      cardTypes: ['LAND'],
    }

    // Card in the bottom hand row (e.g. bottom: 780, near board height 800)
    const anchorRect = {
      left: 500,
      top: 680,
      right: 590,
      bottom: 790,
      width: 90,
      height: 110,
    } as DOMRect

    const { container } = render(
      <FloatingCardPreview
        card={card}
        anchorRect={anchorRect}
        boardRect={dummyBoardRect}
      />,
    )

    const preview = container.querySelector('.floating-card-preview') as HTMLElement
    expect(preview).toBeTruthy()
    expect(preview.style.bottom).toBeTruthy()
  })

  it('renders token and counter badges correctly', () => {
    const tokenCard: PermanentView = {
      name: 'Goblin',
      manaValue: 0,
      isToken: true,
      counters: [{ name: '+1/+1', count: 2 }],
    }

    const anchorRect = {
      left: 200,
      top: 200,
      right: 290,
      bottom: 326,
      width: 90,
      height: 126,
    } as DOMRect

    const { container } = render(
      <FloatingCardPreview
        card={tokenCard}
        anchorRect={anchorRect}
        boardRect={dummyBoardRect}
      />,
    )

    expect(container.textContent).toContain('TOKEN')
    // BRD-46: a +1/+1 counter is its own chip here too, not a line of text.
    const chip = container.querySelector('.floating-card-plusminus .counter-badge.p1p1')!
    expect(chip.querySelector('.counter-text-val')?.textContent).toBe('2')
    expect(chip.querySelector('.counter-mark.is-plus')).not.toBeNull()
    expect(container.querySelector('.floating-card-counters')).toBeNull()
  })

  it('BRD-51: shows only the keywords the card has, each on its own ficha', () => {
    const anchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    setLanguage('en')
    const lord: CardView = { name: 'Lord of Wings', manaValue: 3, rules: ['Creatures you control have flying.'] }
    const lordRender = render(<FloatingCardPreview card={lord} anchorRect={anchor} boardRect={dummyBoardRect} />)
    expect(lordRender.container.querySelector('.floating-card-keywords')).toBeNull()
    lordRender.unmount()

    const blitzer: CardView = {
      name: 'Blitzer',
      manaValue: 4,
      rules: ['Blitz {2}{R}{R} (You may cast this spell for its blitz cost. If you do, it gains haste and "When this creature dies, draw a card," and it\'s sacrificed at the beginning of the next end step.)'],
    }
    const blitzRender = render(<FloatingCardPreview card={blitzer} anchorRect={anchor} boardRect={dummyBoardRect} />)
    const names = [...blitzRender.container.querySelectorAll('.ability-card-name')].map((el) => el.textContent)
    expect(names).toEqual(['Blitz'])
    blitzRender.unmount()
    setLanguage('es')
  })

  it('renders keyword boxes for Flying/Deathtouch and loyalty for planeswalkers', () => {
    const kwCard: CardView = {
      name: 'Atraxa',
      manaValue: 4,
      rules: ['Flying, vigilance, deathtouch, lifelink, trample'],
    }
    const kwAnchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    setLanguage('es')
    const { container: kwContainer, unmount } = render(
      <FloatingCardPreview card={kwCard} anchorRect={kwAnchor} boardRect={dummyBoardRect} />,
    )
    expect(kwContainer.querySelector('.floating-card-keywords')).not.toBeNull()
    expect(kwContainer.textContent).toContain('Volar')
    expect(kwContainer.textContent).toContain('Toque mortal')
    unmount()

    setLanguage('en')
    const { container: enContainer, unmount: unmountEn } = render(
      <FloatingCardPreview card={kwCard} anchorRect={kwAnchor} boardRect={dummyBoardRect} />,
    )
    expect(enContainer.textContent).toContain('Flying')
    expect(enContainer.textContent).toContain('Deathtouch')
    expect(enContainer.textContent).not.toContain('Volar')
    unmountEn()
    setLanguage('es')

    const pwCard: PermanentView = {
      name: 'Jace, the Mind Sculptor',
      manaValue: 4,
      cardTypes: ['Planeswalker'],
      loyalty: '3',
    }
    const { container: pwContainer } = render(
      <FloatingCardPreview card={pwCard} anchorRect={kwAnchor} boardRect={dummyBoardRect} />,
    )
    // BRD-43: the preview draws the loyalty on the same plate the board does.
    expect(pwContainer.querySelector('.loyalty-badge .loyalty-plate path')).not.toBeNull()
    expect(pwContainer.querySelector('.loyalty-val')?.textContent).toBe('3')
  })

  it('BRD-43: the loyalty and the defense stand over the power and toughness, in one column', () => {
    const anchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    const stats = (card: Partial<PermanentView>) => {
      const { container, unmount } = render(
        <FloatingCardPreview card={{ name: 'Both', manaValue: 3, power: '5', toughness: '5', ...card } as PermanentView} anchorRect={anchor} boardRect={dummyBoardRect} />,
      )
      const column = [...container.querySelectorAll('.floating-card-stats > *')].map((el) => [el.className, el.textContent])
      unmount()
      return column
    }
    expect(stats({ cardTypes: ['PLANESWALKER', 'CREATURE'], loyalty: '3' })).toEqual([['loyalty-badge', '3'], ['floating-card-pt', '5/5']])
    expect(stats({ cardTypes: ['BATTLE', 'CREATURE'], defense: '4' })).toEqual([['defense-badge', '4'], ['floating-card-pt', '5/5']])
  })

  it('BRD-43, BRD-44: the preview draws the defense and the chapters on their plates, and leaves them out of the counter count', () => {
    const anchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    const battle: PermanentView = {
      name: 'Invasion of Zendikar',
      manaValue: 4,
      cardTypes: ['Battle'],
      subTypes: ['Siege'],
      defense: '3',
      counters: [{ name: 'defense', count: 3 }],
    } as unknown as PermanentView
    const { container: battleBox, unmount } = render(
      <FloatingCardPreview card={battle} anchorRect={anchor} boardRect={dummyBoardRect} />,
    )
    expect(battleBox.querySelector('.defense-badge .defense-plate path')).not.toBeNull()
    expect(battleBox.querySelector('.defense-val')?.textContent).toBe('3')
    expect(battleBox.querySelector('.floating-card-counters')).toBeNull()
    unmount()

    const saga: PermanentView = {
      name: 'History of Benalia',
      manaValue: 3,
      cardTypes: ['Enchantment'],
      subTypes: ['Saga'],
      rules: ['I, II — Create a 2/2 white Knight creature token with vigilance.', 'III — Knights you control get +2/+1 until end of turn.'],
      counters: [{ name: 'lore', count: 2 }, { name: 'charge', count: 1 }],
    } as unknown as PermanentView
    const { container: sagaBox } = render(
      <FloatingCardPreview card={saga} anchorRect={anchor} boardRect={dummyBoardRect} />,
    )
    const track = sagaBox.querySelector('.saga-badge .saga-track')!
    expect(track.getAttribute('data-chapters')).toBe('3')
    expect(track.getAttribute('data-current')).toBe('2')
    expect(sagaBox.querySelector('.floating-card-counters')?.textContent).toContain('1')
  })

  it('KEY-9: renders flip badge for double-faced cards and toggles face on Shift key', async () => {
    const tdfcCard: CardView = {
      name: 'Delver of Secrets',
      manaValue: 1,
      transformable: true,
      secondCardFace: {
        name: 'Insectile Aberration',
        manaValue: 1,
        power: '3',
        toughness: '2',
      },
    }

    const anchorRect = {
      left: 200,
      top: 200,
      right: 290,
      bottom: 326,
      width: 90,
      height: 126,
    } as DOMRect

    const { container } = render(
      <FloatingCardPreview
        card={tdfcCard}
        anchorRect={anchorRect}
        boardRect={dummyBoardRect}
      />,
    )

    const flipBadge = container.querySelector('.floating-card-flip-badge')
    expect(flipBadge).toBeTruthy()
    expect(flipBadge?.textContent).toContain('Anverso')

    // Simulate pressing Shift key to toggle to back face
    fireEvent.keyDown(window, { key: 'Shift' })

    expect(container.querySelector('.floating-card-flip-badge')?.textContent).toContain('Reverso')
    const { awaitImageUrl } = vi.mocked(await import('../cards/cardImages'))
    expect(awaitImageUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Insectile Aberration',
        isSecondCardFace: true,
      })
    )
  })

  it("CRD-24: the preview of a flipped card draws its picture turned to the half in play, with that half's name on the switch", async () => {
    const anchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    const kenzo = Object.values(cardShapesGameView().players!.find((p) => p.controlled)!.battlefield!).find((p) => p.name === 'Kenzo the Hardhearted')!
    const { container } = render(<FloatingCardPreview card={kenzo} anchorRect={anchor} boardRect={dummyBoardRect} />)
    const label = () => container.querySelector('.flip-label')?.textContent
    await vi.waitFor(() => expect(container.querySelector('.floating-card-img')?.classList.contains('flipped-art')).toBe(true))
    expect(label()).toBe('Kenzo the Hardhearted (Shift / F)')
    expect(container.querySelector('.floating-card-pt')?.textContent).toBe('3/4')
    fireEvent.keyDown(window, { key: 'Shift' })
    expect(label()).toBe('Bushi Tenderfoot (Shift / F)')
    await vi.waitFor(() => expect(container.querySelector('.floating-card-img')?.classList.contains('flipped-art')).toBe(false))
    expect(container.querySelector('.floating-card-pt')?.textContent).toBe('1/1')
  })

  it('CRD-23: the preview of a transformed permanent reads as the face in play, and Shift gives its front', () => {
    const anchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    const { container } = render(
      <FloatingCardPreview card={RECORDED_SHAPES.transformed()} anchorRect={anchor} boardRect={dummyBoardRect} />,
    )
    const read = () => [
      container.querySelector('.floating-card-name')?.textContent,
      container.querySelector('.floating-card-pt')?.textContent,
      container.querySelector('.flip-label')?.textContent,
    ]
    expect(read()).toEqual(['Insectile Aberration', '3/2', 'Reverso (Shift / F)'])
    fireEvent.keyDown(window, { key: 'Shift' })
    expect(read()).toEqual(['Delver of Secrets', '1/1', 'Anverso (Shift / F)'])
  })

  it('CRD-26: Shift over a copy shows the whole card it was before, and says so', () => {
    const anchor = { left: 200, top: 200, right: 290, bottom: 326, width: 90, height: 126 } as DOMRect
    const copy = (clonesFrame.gameView as unknown as GameView).players!.flatMap((p) => Object.values(p.battlefield ?? {})).find((p) => p.copy)!
    const { container } = render(<FloatingCardPreview card={copy} anchorRect={anchor} boardRect={dummyBoardRect} />)
    const read = () => ['.floating-card-name', '.floating-card-pt', '.flip-label'].map((s) => container.querySelector(s)?.textContent)
    expect(read()).toEqual(['Elvish Mystic', '1/1', 'Copia (Shift / F)'])
    fireEvent.keyDown(window, { key: 'Shift' })
    expect(read()).toEqual(['Phantasmal Image', '0/0', 'Carta original (Shift / F)'])
  })

  it('BRD-64: the preview tags a token that copies a card, and not a real card that is a copy', () => {
    const anchor = { left: 100, top: 100, right: 200, bottom: 240, width: 100, height: 140 } as DOMRect
    const battlefield = tokenCopiesGameView().players![0].battlefield!
    const tag = (id: string) => {
      const { container, unmount } = render(<FloatingCardPreview card={battlefield[id]} anchorRect={anchor} boardRect={dummyBoardRect} />)
      const text = container.querySelector('.floating-card-token-badge')?.textContent ?? null
      unmount()
      return text
    }
    expect(['hare-real', 'hare-copy', 'rabbit', 'hare-clone'].map(tag)).toEqual([null, 'TOKEN', 'TOKEN', null])
  })

  it('suppresses preview when modal is open and inModal is false', async () => {    const card: PermanentView = {
      name: 'Raging Goblin',
      manaValue: 1,
      cardTypes: ['CREATURE'],
      power: '1',
      toughness: '1',
    }
    const anchorRect = { left: 100, top: 100, right: 190, bottom: 226, width: 90, height: 126 } as DOMRect

    const { setState, clearFeedback } = await import('../state/store')
    setState({
      feedback: { method: 'GAME_ASK', title: 'Confirm', message: 'Pay?', min: 0, max: 0, gameId: 'g' } as never,
    })

    const { container: suppressed } = render(
      <FloatingCardPreview card={card} anchorRect={anchorRect} boardRect={dummyBoardRect} />,
    )
    expect(suppressed.firstChild).toBeNull()

    const { container: allowed } = render(
      <FloatingCardPreview card={card} anchorRect={anchorRect} boardRect={dummyBoardRect} inModal />,
    )
    expect(allowed.querySelector('.floating-card-preview')).toBeTruthy()

    clearFeedback()
  })

  const handAnchor = {
    left: 500,
    top: 680,
    right: 590,
    bottom: 790,
    width: 90,
    height: 110,
  } as DOMRect

  it('positions a hand-anchored preview above the card without transforms', () => {
    const card: CardView = {
      name: 'Mountain',
      manaValue: 0,
      cardTypes: ['LAND'],
    }
    const { container } = render(
      <FloatingCardPreview card={card} anchorRect={handAnchor} boardRect={dummyBoardRect} />,
    )
    const preview = container.querySelector('.floating-card-preview') as HTMLElement
    expect(preview.style.transform).toBe('')
    expect(preview.style.bottom).toBeTruthy()
  })

  it('fades out while leaving', () => {
    const card: CardView = {
      name: 'Mountain',
      manaValue: 0,
      cardTypes: ['LAND'],
    }
    const { container, rerender } = render(
      <FloatingCardPreview card={card} anchorRect={handAnchor} boardRect={dummyBoardRect} />,
    )
    expect(
      (container.querySelector('.floating-card-preview') as HTMLElement).classList.contains('is-leaving'),
    ).toBe(false)
    rerender(<FloatingCardPreview card={card} anchorRect={handAnchor} boardRect={dummyBoardRect} leaving />)
    expect(
      (container.querySelector('.floating-card-preview') as HTMLElement).classList.contains('is-leaving'),
    ).toBe(true)
  })

  it('recarga la imagen al pasar entre habilidades que solo se distinguen por su carta origen', async () => {
    const { awaitImageUrl } = await import('../cards/cardImages')
    vi.mocked(awaitImageUrl).mockImplementation(async (c: CardView) => `https://img.test/${c.sourceCard?.name ?? c.name}.jpg`)
    const ability = (id: string, source: string): CardView => ({
      id,
      name: 'Ability',
      mageObjectType: 'ABILITY',
      manaValue: 0,
      expansionSetCode: '',
      cardNumber: '0',
      sourceCard: { name: source, manaValue: 0 } as CardView,
    })
    const anchor = { left: 900, top: 300, right: 1100, bottom: 360, width: 200, height: 60 } as DOMRect
    const { container, rerender } = render(
      <FloatingCardPreview card={ability('a1', 'Teferi')} anchorRect={anchor} boardRect={null} fixedSide="left" />,
    )
    await act(async () => {})
    expect(container.querySelector('img.floating-card-img')?.getAttribute('src')).toBe('https://img.test/Teferi.jpg')
    rerender(<FloatingCardPreview card={ability('a2', 'Jace')} anchorRect={anchor} boardRect={null} fixedSide="left" />)
    await act(async () => {})
    expect(container.querySelector('img.floating-card-img')?.getAttribute('src')).toBe('https://img.test/Jace.jpg')
  })
  describe('card preview size', () => {
    afterEach(() => setSetting('cardPreviewScale', 1))

    const goblin: PermanentView = { name: 'Raging Goblin', manaValue: 1, cardTypes: ['CREATURE'], power: '1', toughness: '1' }
    const flyer: CardView = { name: 'Serra Angel', manaValue: 5, rules: ['Flying, vigilance'] }
    const midAnchor = { left: 300, top: 300, right: 390, bottom: 426, width: 90, height: 126 } as DOMRect
    const edgeAnchor = { left: 1080, top: 300, right: 1170, bottom: 426, width: 90, height: 126 } as DOMRect

    const renderPreview = (card: CardView, anchor: DOMRect, board: DOMRect | null = dummyBoardRect) => {
      const { container } = render(<FloatingCardPreview card={card} anchorRect={anchor} boardRect={board} />)
      return container.querySelector('.floating-card-preview') as HTMLElement
    }
    const px = (v: string) => parseFloat(v)
    const zoomOf = (el: HTMLElement) => Number(el.style.getPropertyValue('--card-preview-zoom'))

    it('SET-1: the preview size follows the cardPreviewScale setting', () => {
      const base = renderPreview(goblin, midAnchor)
      expect(zoomOf(base)).toBe(1)
      expect(px(base.style.height)).toBe(448)
      cleanup()

      setSetting('cardPreviewScale', 1.5)
      const big = renderPreview(goblin, midAnchor)
      expect(zoomOf(big)).toBe(1.5)
      expect(px(big.style.height)).toBe(448 * 1.5)
      cleanup()

      setSetting('cardPreviewScale', 0.75)
      const small = renderPreview(goblin, midAnchor)
      expect(zoomOf(small)).toBe(0.75)
      expect(px(small.style.height)).toBe(448 * 0.75)
    })

    it('SET-1: a size that does not fit shrinks to the largest size that fits the board', () => {
      setSetting('cardPreviewScale', 2)
      const preview = renderPreview(flyer, midAnchor)
      const zoom = zoomOf(preview)
      expect(zoom).toBeLessThan(2)
      expect(zoom).toBeGreaterThan(1.7)
      const top = px(preview.style.top)
      const height = px(preview.style.height)
      expect(top).toBeGreaterThanOrEqual(12)
      expect(top + height).toBeLessThanOrEqual(dummyBoardRect.height - 12)
      const left = px(preview.style.left)
      expect(left + (320 + 240) * zoom + 10).toBeLessThanOrEqual(dummyBoardRect.width)
      cleanup()

      const smallBoard = { left: 0, top: 0, right: 700, bottom: 420, width: 700, height: 420 } as DOMRect
      const tight = renderPreview(goblin, { left: 100, top: 100, right: 190, bottom: 226, width: 90, height: 126 } as DOMRect, smallBoard)
      expect(px(tight.style.top)).toBeGreaterThanOrEqual(12)
      expect(px(tight.style.top) + px(tight.style.height)).toBeLessThanOrEqual(smallBoard.height - 12)
      expect(zoomOf(tight)).toBeCloseTo((smallBoard.height - 24) / 448, 2)
    })

    it('SET-1: a hand preview at a large size stays above the hand and inside the board', () => {
      setSetting('cardPreviewScale', 2)
      const handCardAnchor = { left: 500, top: 680, right: 590, bottom: 790, width: 90, height: 110 } as DOMRect
      const preview = renderPreview(goblin, handCardAnchor)
      const bottom = px(preview.style.bottom)
      const height = px(preview.style.height)
      expect(bottom).toBeGreaterThanOrEqual(dummyBoardRect.height - handCardAnchor.top + 12)
      expect(dummyBoardRect.height - bottom - height).toBeGreaterThanOrEqual(12)
    })

    it.each([0.75, 1, 1.5, 2])('SET-1: placement still flips at the board edge at %s', (scale) => {
      setSetting('cardPreviewScale', scale)
      const right = renderPreview(goblin, midAnchor)
      expect(px(right.style.left)).toBe(midAnchor.right + 16)
      cleanup()

      const flipped = renderPreview(goblin, edgeAnchor)
      const zoom = zoomOf(flipped)
      const left = px(flipped.style.left)
      expect(left).toBeGreaterThanOrEqual(12)
      expect(left + 320 * zoom).toBeLessThanOrEqual(edgeAnchor.left - 16 + 0.001)
    })
  })
})

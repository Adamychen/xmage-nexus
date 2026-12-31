import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import type { DeckCard } from '../lobby/decks'
import type { CardStripMeta } from './ArenaCardStrip'
import Button from '../ui/Button'
import Chip from '../ui/Chip'
import EmptyState from '../ui/EmptyState'
import Modal from '../ui/Modal'
import { useTranslation } from '../i18n'
import { peekCustomCardArt } from '../cards/customCardArt'
import '../game/MulliganDialog.css'
import './SampleHandModal.css'

const HAND_SIZE = 7
const PROJECTED_TURNS = 3

export interface SingleCard {
  instanceId: string
  cardName: string
  setCode: string
  cardNumber: string
  artCropUrl?: string | null
  imageUrl?: string | null
  manaCost?: string
  typeLine?: string
  cmc?: number
  isLand: boolean
}

export function cmcForCard(card: SingleCard): number {
  if (card.isLand) return 0
  if (typeof card.cmc === 'number') return card.cmc
  const mc = card.manaCost ?? ''
  let cmc = 0
  const re = /\{([^}]+)\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(mc))) {
    const sym = m[1]
    if (/^\d+$/.test(sym)) cmc += parseInt(sym, 10)
    else if (sym === 'X') cmc += 0
    else cmc += 1
  }
  return cmc
}

export function buildDeckInstances(
  cards: DeckCard[],
  metaMap: Map<string, CardStripMeta>
): SingleCard[] {
  const list: SingleCard[] = []
  let idCounter = 1

  for (const c of cards) {
    const key = `${c.setCode}/${c.cardNumber}`
    const meta = metaMap.get(key) ?? metaMap.get(c.cardName.toLowerCase())
    // Arte propio del usuario primero (las tiras ya lo cargaron en memoria).
    const customArt = peekCustomCardArt(c.cardName)
    const isLand = (meta?.typeLine?.toLowerCase() ?? '').includes('land') ||
      ['plains', 'island', 'swamp', 'mountain', 'forest', 'wastes'].includes(c.cardName.toLowerCase())

    for (let i = 0; i < c.amount; i++) {
      list.push({
        instanceId: `inst-${idCounter++}`,
        cardName: c.cardName,
        setCode: c.setCode,
        cardNumber: c.cardNumber,
        artCropUrl: customArt ?? meta?.artCropUrl,
        imageUrl: customArt ?? meta?.imageUrl,
        manaCost: meta?.manaCost,
        typeLine: meta?.typeLine,
        cmc: meta?.cmc,
        isLand,
      })
    }
  }
  return list
}

export function shuffleDeck<T>(array: T[]): T[] {
  const copy = [...array]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function castableByTurn(hand: SingleCard[]): { turn: number; cards: SingleCard[] }[] {
  const lands = hand.filter((c) => c.isLand).length
  return Array.from({ length: PROJECTED_TURNS }, (_, i) => {
    const mana = Math.min(i + 1, lands + i)
    return { turn: i + 1, cards: hand.filter((c) => !c.isLand && cmcForCard(c) <= mana) }
  })
}

export function SampleHandModal({
  deckName,
  cards,
  metaMap,
  onClose,
}: {
  deckName: string
  cards: DeckCard[]
  metaMap: Map<string, CardStripMeta>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const allInstances = useMemo(() => buildDeckInstances(cards, metaMap), [cards, metaMap])
  const [library, setLibrary] = useState<SingleCard[]>([])
  const [hand, setHand] = useState<SingleCard[]>([])
  const [mulligans, setMulligans] = useState(0)
  const [turn, setTurn] = useState(1)
  const [toBottom, setToBottom] = useState<ReadonlySet<string>>(new Set())
  const [kept, setKept] = useState(false)

  const deal = (taken: number) => {
    const shuffled = shuffleDeck(allInstances)
    setHand(shuffled.slice(0, HAND_SIZE))
    setLibrary(shuffled.slice(HAND_SIZE))
    setMulligans(taken)
    setTurn(1)
    setToBottom(new Set())
    setKept(false)
  }

  useEffect(() => {
    deal(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allInstances])

  const choosing = mulligans > 0 && !kept
  const toggle = (id: string) => {
    setToBottom((current) => {
      const next = new Set(current)
      if (!next.delete(id) && next.size < mulligans) next.add(id)
      return next
    })
  }
  const keep = () => {
    setLibrary([...library, ...hand.filter((c) => toBottom.has(c.instanceId))])
    setHand(hand.filter((c) => !toBottom.has(c.instanceId)))
    setToBottom(new Set())
    setKept(true)
  }
  const draw = () => {
    setHand([...hand, library[0]])
    setLibrary(library.slice(1))
    setTurn(turn + 1)
  }

  const lands = hand.filter((c) => c.isLand).length
  const sub = !choosing
    ? t('dialogs', 'mulligan_cards', { count: hand.length })
    : t('dialogs', 'mulligan_london_chosen', { count: toBottom.size, total: mulligans })
  const title = kept
    ? `${t('game', 'turn')} ${turn}`
    : choosing ? t('decks', 'sample_choose_bottom', { count: mulligans }) : t('dialogs', 'mulligan_opening_hand')

  return (
    <Modal
      backdropClassName="mulligan-backdrop board-surface"
      dialogClassName="mulligan-screen"
      labelledBy="sample-hand-title"
      testId="sample-hand"
      onEscape={onClose}
      onBackdropClick={onClose}
    >
      <header className="mulligan-screen-head">
        <span className="sample-hand-deck">{deckName}</span>
        <h2 id="sample-hand-title" className="mulligan-screen-title">{title}</h2>
        <p className="mulligan-screen-sub" role="status">{sub}</p>
      </header>

      {hand.length === 0 ? <EmptyState>{t('decks', 'sample_no_cards')}</EmptyState> : (
        <div className={`mulligan-fan${choosing ? ' is-pickable' : ''}`} data-count={hand.length} data-testid="sample-hand-fan">
          {hand.map((card, i) => {
            const chosen = toBottom.has(card.instanceId)
            const face = card.imageUrl
              ? <img className="card-slot" src={card.imageUrl} alt={card.cardName} draggable={false} />
              : <span className="card-slot sample-hand-name">{card.cardName}</span>
            const props = {
              className: `mulligan-card-wrap sample-hand-card${chosen ? ' is-chosen' : ''}`,
              style: { '--fan-i': i, '--fan-mid': (hand.length - 1) / 2 } as CSSProperties,
            }
            return choosing
              ? <button key={card.instanceId} type="button" aria-pressed={chosen} onClick={() => toggle(card.instanceId)} {...props}>{face}</button>
              : <div key={card.instanceId} {...props}>{face}</div>
          })}
        </div>
      )}

      <div className="mulligan-evaluator" data-testid="sample-hand-stats">
        <Chip size="sm" icon="mountain">{t('decks', 'lands')}: {lands}</Chip>
        <Chip size="sm" icon="sparkles">{t('decks', 'spells')}: {hand.length - lands}</Chip>
        <Chip size="sm" icon="layers">{t('board', 'zone_library')}: {library.length}</Chip>
        {castableByTurn(hand).map((next) => (
          <Chip key={next.turn} size="sm" title={next.cards.map((c) => c.cardName).join(', ') || undefined}>
            {t('decks', 'sample_castable', { turn: next.turn, count: next.cards.length })}
          </Chip>
        ))}
      </div>

      <div className="mulligan-screen-actions">
        <Button variant="subtle" onClick={onClose}>{t('common', 'close')}</Button>
        {kept ? (
          <>
            <Button variant="subtle" icon="refresh" onClick={() => deal(0)}>{t('decks', 'sample_new_hand')}</Button>
            <Button variant="primary" className="mulligan-bar-keep" disabled={library.length === 0} onClick={draw}>{t('game', 'draw_card')}</Button>
          </>
        ) : (
          <>
            <button type="button" className="mulligan-bar-option" title={t('decks', 'sample_london')} disabled={mulligans >= HAND_SIZE - 1} onClick={() => deal(mulligans + 1)}>
              <span className="mulligan-bar-option-label">{t('dialogs', 'mulligan_btn')}</span>
              <span className="mulligan-bar-option-hint">{t('dialogs', 'mulligan_down_hint', { count: HAND_SIZE - mulligans - 1 })}</span>
            </button>
            <Button variant="primary" className="mulligan-bar-keep" disabled={hand.length === 0 || toBottom.size !== mulligans} onClick={keep}>
              {t('dialogs', 'mulligan_keep_hand')}
            </Button>
          </>
        )}
      </div>
    </Modal>
  )
}

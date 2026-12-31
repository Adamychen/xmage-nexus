import { useMemo } from 'react'
import type { DeckCard } from '../lobby/decks'
import type { CardStripMeta } from './ArenaCardStrip'
import { ManaPip, parseManaSymbols } from './ArenaManaSymbols'
import { cmcFromManaCost } from './deckUtils'
import { categorizeCard } from './cardCategory'
import { isMetaLoaded } from './metaLoaded'
import type { DeckRecord } from './useDeckRecord'
import { useTranslation } from '../i18n'
import Button from '../ui/Button'
import Icon from '../ui/Icon'
import './DeckStats.css'

export interface DeckStatsProps {
  cards: DeckCard[]
  metaOf: (card: DeckCard) => CardStripMeta | undefined
  record: DeckRecord | null
  onOpenInspector: () => void
}

type Colour = 'W' | 'U' | 'B' | 'R' | 'G'
const COLOURS: readonly Colour[] = ['W', 'U', 'B', 'R', 'G']
const CURVE_LAST = 6

interface DeckNumbers {
  curve: number[]
  spells: number
  lands: number
  averageMv: string
  pips: Record<Colour, number>
  sources: Record<Colour, number>
  loading: number
}

function isColour(symbol: string): symbol is Colour {
  return (COLOURS as readonly string[]).includes(symbol)
}

function landColours(meta: CardStripMeta): Colour[] {
  if (/any color|any type/i.test(meta.oracleText ?? '')) return [...COLOURS]
  return (meta.colorIdentity ?? []).filter(isColour)
}

export function computeDeckNumbers(
  cards: DeckCard[],
  metaOf: (card: DeckCard) => CardStripMeta | undefined,
): DeckNumbers {
  const curve = Array.from({ length: CURVE_LAST + 1 }, () => 0)
  const pips: Record<Colour, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  const sources: Record<Colour, number> = { W: 0, U: 0, B: 0, R: 0, G: 0 }
  let lands = 0
  let loading = 0
  let spells = 0
  let cmcTotal = 0

  for (const card of cards) {
    const meta = metaOf(card)
    if (!isMetaLoaded(meta)) {
      loading += card.amount
      continue
    }
    const category = categorizeCard(meta.typeLine)
    if (category === 'lands') {
      lands += card.amount
      for (const colour of landColours(meta)) sources[colour] += card.amount
      continue
    }
    const cmc = meta.cmc ?? cmcFromManaCost(meta.manaCost)
    curve[Math.min(CURVE_LAST, Math.floor(cmc))] += card.amount
    spells += card.amount
    cmcTotal += cmc * card.amount

    for (const symbol of parseManaSymbols(meta.manaCost)) {
      const colours = symbol.toUpperCase().split('/').filter(isColour)
      for (const colour of colours) pips[colour] += card.amount / colours.length
    }
  }

  return {
    curve,
    spells,
    lands,
    averageMv: (spells > 0 ? cmcTotal / spells : 0).toFixed(2),
    pips,
    sources,
    loading,
  }
}

export function DeckResults({ results }: { results: DeckRecord['recent'] }) {
  return (
    <span className="deck-results" aria-hidden="true">
      {results.map((result, i) => <i key={i} className={`is-${result}`} />)}
    </span>
  )
}

export function DeckStatsDetails({ cards, metaOf, record, onOpenInspector }: DeckStatsProps) {
  const { t } = useTranslation()
  const numbers = useMemo(() => computeDeckNumbers(cards, metaOf), [cards, metaOf])
  const curveMax = Math.max(1, ...numbers.curve)
  const colours = COLOURS.filter((c) => numbers.pips[c] > 0 || numbers.sources[c] > 0)
  const pipMax = Math.max(1, ...colours.map((c) => numbers.pips[c]))
  const curveLabel = (index: number) => (index === CURVE_LAST ? `${CURVE_LAST}+` : String(index))

  return (
    <div className="deck-stats-details">
      <section>
        <h3>{t('decks', 'stats_curve')}</h3>
        <div className="deck-curve">
          {numbers.curve.map((count, index) => (
            <div key={index} title={`${curveLabel(index)}: ${count}`}>
              <span>{count}</span>
              <i style={{ height: `${(count / curveMax) * 100}%` }} />
              <span>{curveLabel(index)}</span>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3>{t('decks', 'stats_symbols_lands')}</h3>
        {colours.map((c) => (
          <div key={c} className="deck-symbols-row" data-colour={c}>
            <ManaPip symbol={c} size={18} />
            <span className="deck-symbols-bar"><i style={{ width: `${(numbers.pips[c] / pipMax) * 100}%` }} /></span>
            <b>{Math.round(numbers.pips[c])}</b>
            <span>{t('decks', 'stats_n_lands', { n: numbers.sources[c] })}</span>
          </div>
        ))}
        {numbers.loading > 0 && <p>{t('decks', 'stats_loading', { n: numbers.loading })}</p>}
      </section>
      <section>
        <h3>{t('decks', 'stats_games')}</h3>
        {record ? (
          <>
            <div className="deck-record">
              <b>{`${record.winRate}%`}</b>
              <span>{t('decks', 'stats_win_rate')}<small>{t('decks', 'stats_record', { wins: record.wins, losses: record.losses })}</small></span>
            </div>
            <DeckResults results={record.recent} />
          </>
        ) : <p>{t('decks', 'stats_no_games')}</p>}
        <Button size="sm" variant="link" icon="chart" className="deck-stats-full" onClick={onOpenInspector}>{t('decks', 'stats_full')}</Button>
      </section>
    </div>
  )
}

export function DeckStatsBar({ open, onToggle, ...stats }: DeckStatsProps & { open: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const { cards, metaOf, record } = stats
  const numbers = useMemo(() => computeDeckNumbers(cards, metaOf), [cards, metaOf])

  return (
    <section className="deck-stats" aria-label={t('decks', 'deck_stats')}>
      <div className="deck-stats-head">
        <Button variant="link" className="deck-stats-toggle" aria-expanded={open} onClick={onToggle}>
          {t('decks', 'deck_stats')} <Icon name={open ? 'chevronUp' : 'chevronDown'} size={15} />
        </Button>
        <span className="deck-stats-line">
          <span><b>{numbers.spells}</b> {t('decks', 'stats_spells')}</span>
          <span><b>{numbers.lands}</b> {t('decks', 'stats_lands')}</span>
          <span><b>{numbers.averageMv}</b> {t('decks', 'stats_average')}</span>
          {record && <span className="deck-stats-wins"><b>{`${record.winRate}%`}</b> {t('decks', 'stats_win_rate')}</span>}
        </span>
      </div>
      {open && <DeckStatsDetails {...stats} />}
    </section>
  )
}

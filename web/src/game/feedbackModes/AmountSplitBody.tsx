import { useEffect, useId, useMemo, useRef, type KeyboardEvent } from 'react'
import CardSlot from '../../board/CardSlot'
import { isTokenCard } from '../../cards/cardImages'
import { dynamicT, useTranslation } from '../../i18n'
import type { GameView } from '../../net/types'
import { setPointedCard, useStore } from '../../state/store'
import Button from '../../ui/Button'
import IconButton from '../../ui/IconButton'
import {
  allToRow, isCombatSplit, splitCap, splitDefender, splitRows, splitTotal, splitValues,
  type AmountSplit, type SplitRow, type SplitValues,
} from '../feedback/amountSplit'
import type { FeedbackPrompt } from '../feedback'
import FormattedText, { ManaBadge } from '../FormattedText'
import { usePromptCardPreview } from '../promptCardPreview'
import type { UseFeedbackForm } from '../useFeedbackForm'
import './AmountSplitBody.css'

type Translate = ReturnType<typeof dynamicT>

const COLOR_KEY: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green', C: 'colorless' }
/** Digits typed on a row within this time make one number. */
const TYPING_MS = 1000
const NO_SPLIT: AmountSplit = { kind: 'other' }

/** A split whose rows are creatures of the board: the dialog leaves them in sight. */
export function splitsAmongCreatures(prompt: FeedbackPrompt): boolean {
  if (prompt.mode !== 'multiString') return false
  return isCombatSplit(prompt.split?.kind ?? 'other') || (prompt.items ?? []).some((item) => item.objectId)
}

/** CMB-8: what is being shared out, by whom and how much. Null keeps the server's own words. */
export function splitHeading(prompt: FeedbackPrompt, game: GameView | null, t: Translate): { title: string; instruction: string } | null {
  const split = prompt.split
  if (!split || split.kind === 'other') return null
  const count = prompt.max
  const source = split.source && { name: namelessName(split.source.name, t), pt: split.source.pt, count }
  switch (split.kind) {
    case 'combat':
      return { title: t('game', 'split_combat_title'), instruction: t('game', 'split_combat_by', source) }
    case 'combat-trample': {
      const defender = splitDefender(split, prompt.items ?? [], game) ?? t('game', 'split_defender')
      return { title: t('game', 'split_combat_title'), instruction: t('game', 'split_trample_by', { ...source, defender }) }
    }
    case 'combat-blocker':
      return { title: t('game', 'split_combat_title'), instruction: t('game', 'split_blocker_by', source) }
    case 'damage':
      return { title: t('game', 'split_damage_title'), instruction: t('game', 'split_damage_hint', { count }) }
    case 'mana':
      return { title: t('game', 'split_mana_title'), instruction: t('game', 'split_mana_hint', { count }) }
    case 'counters':
      return { title: t('game', 'split_counters_title'), instruction: t('game', 'split_counters_hint', { count }) }
    case 'move-counters':
      return { title: t('game', 'split_move_title'), instruction: t('game', 'split_move_hint') }
    case 'remove-counters':
      return {
        title: t('game', 'split_remove_title'),
        instruction: split.from ? t('game', 'split_remove_from', { name: split.from }) : t('game', 'split_remove_hint'),
      }
    case 'lands':
      return { title: t('game', 'split_lands_title'), instruction: t('game', 'split_lands_hint') }
  }
}

function namelessName(name: string, t: Translate): string {
  if (name === 'face down creature') return t('game', 'split_face_down')
  if (name === 'a creature without name') return t('game', 'split_nameless')
  return name
}

function rowName(row: SplitRow, t: Translate): string {
  if (row.mana) return t('game', `color_${COLOR_KEY[row.mana]}`)
  return row.nameless ? namelessName(row.name, t) : row.name
}

interface RowViewProps {
  row: SplitRow
  value: number
  cap: number
  busy: boolean
  /** Whether giving everything to this row would change anything. */
  canTakeAll: boolean
  preview: ReturnType<typeof usePromptCardPreview>
  onChange: (value: number) => void
  onAll: () => void
  onEnter: () => void
  onPointer: (over: boolean) => void
  onFocused: (focused: boolean) => void
}

function RowView({ row, value, cap, busy, canTakeAll, preview, onChange, onAll, onEnter, onPointer, onFocused }: RowViewProps) {
  const { t: translate } = useTranslation()
  const t = dynamicT(translate)
  const typed = useRef({ digits: '', at: 0 })
  const { item, card, copy, lethal } = row
  const name = rowName(row, t)
  const isLethal = lethal !== undefined && lethal > 0 && value >= lethal
  const facts = [
    card && isTokenCard(card) ? t('dialogs', 'card_inspect_token') : '',
    row.toughness !== undefined ? `${row.power}/${row.toughness}` : '',
    row.life !== undefined ? `${t('game', 'life')}: ${row.life}` : '',
    row.marked > 0 ? t('game', 'split_marked', { count: row.marked }) : '',
    row.available !== undefined ? t('game', 'split_available', { count: row.available }) : '',
  ].filter(Boolean)
  const lethalText = lethal === undefined || lethal <= 0 ? '' : isLethal ? t('game', 'split_is_lethal') : t('game', 'split_lethal_at', { count: lethal })
  const label = [copy ? t('game', 'split_copy', { name, index: copy.index, count: copy.count }) : name, ...facts, lethalText].filter(Boolean).join(', ')
  const set = (next: number) => onChange(Math.max(item.min, Math.min(cap, next)))

  const onKeyDown = (e: KeyboardEvent) => {
    if (busy || e.altKey || e.ctrlKey || e.metaKey) return
    const now = Date.now()
    const before = typed.current
    typed.current = { digits: '', at: now }
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') set(value + 1)
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') set(value - 1)
    else if (e.key === 'Home') set(item.min)
    else if (e.key === 'End') set(cap)
    else if (e.key === 'Enter') onEnter()
    else if (/^\d$/.test(e.key)) {
      const digits = (now - before.at < TYPING_MS ? before.digits : '') + e.key
      typed.current.digits = digits
      set(Number(digits))
    } else {
      typed.current = before
      return
    }
    e.preventDefault()
  }
  // The steppers keep the focus where it was: one that gets disabled under it would drop it.
  const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault()

  return (
    <li
      className="multi-amount-row"
      data-split-row={item.id}
      data-lethal={isLethal ? '1' : undefined}
      onPointerEnter={() => onPointer(true)}
      onPointerLeave={() => onPointer(false)}
      onFocus={() => onFocused(true)}
      onBlur={() => onFocused(false)}
    >
      {card && (
        <span
          className="multi-amount-card"
          aria-hidden="true"
          onPointerEnter={(e) => { if (e.pointerType !== 'touch') preview.bind(item.id, card).onMouseEnter(e) }}
          onPointerLeave={(e) => { if (e.pointerType !== 'touch') preview.bind(item.id, card).onMouseLeave() }}
          onPointerDown={preview.bind(item.id, card).onPointerDown}
          data-prompt-preview={item.id}
        >
          <CardSlot card={card} cardId={`prompt-thumb:split:${item.id}`} />
        </span>
      )}
      <span className="multi-amount-label">
        <span className="multi-amount-name">
          {row.mana ? <><ManaBadge symbol={row.mana} /> {name}</> : row.name === item.label ? <FormattedText text={item.label} /> : name}
          {copy && <span className="multi-amount-copy"> {copy.index}/{copy.count}</span>}
        </span>
        {(facts.length > 0 || lethalText) && (
          <span className="multi-amount-facts">
            {facts.join(' · ')}
            {lethalText && <span className="multi-amount-lethal">{lethalText}</span>}
          </span>
        )}
      </span>
      <span className="multi-stepper">
        <span
          className="multi-stepper-val"
          role="spinbutton"
          tabIndex={0}
          aria-label={label}
          aria-valuenow={value}
          aria-valuemin={item.min}
          aria-valuemax={cap}
          aria-disabled={busy || undefined}
          onKeyDown={onKeyDown}
        >
          {value}
        </span>
        <IconButton
          className="multi-stepper-less"
          label={`${label}: ${t('game', 'amount_decrease')}`}
          title=""
          size="lg"
          round
          tabIndex={-1}
          disabled={busy || value <= item.min}
          onMouseDown={keepFocus}
          onClick={() => set(value - 1)}
        >
          −
        </IconButton>
        <IconButton
          className="multi-stepper-more"
          label={`${label}: ${t('game', 'amount_increase')}`}
          title=""
          size="lg"
          round
          tabIndex={-1}
          disabled={busy || value >= cap}
          onMouseDown={keepFocus}
          onClick={() => set(value + 1)}
        >
          +
        </IconButton>
      </span>
      <Button
        className="multi-amount-all"
        variant="subtle"
        size="sm"
        aria-label={t('game', 'split_all_to', { name: label })}
        aria-disabled={busy || !canTakeAll || undefined}
        onClick={() => { if (!busy && canTakeAll) onAll() }}
      >
        {t('game', 'split_all')}
      </Button>
    </li>
  )
}

const sameValues = (a: SplitValues, b: SplitValues) => Object.keys(a).every((id) => a[id] === b[id])

/** CMB-8: the rows, the running total and the way to confirm of a `GAME_GET_MULTI_AMOUNT`. */
export default function AmountSplitBody({ form }: { form: UseFeedbackForm }) {
  const { t: translate } = useTranslation()
  const t = dynamicT(translate)
  const game = useStore((s) => s.game)
  const preview = usePromptCardPreview()
  const totalId = useId()
  const { busy, multiAmounts, setMultiAmounts, confirmMultiAmount, cancel } = form
  const prompt = form.prompt as FeedbackPrompt
  const split = prompt.split ?? NO_SPLIT
  const items = useMemo(() => prompt.items ?? [], [prompt.items])
  const rows = useMemo(() => splitRows(split, items, prompt.max, game), [split, items, prompt.max, game])
  // The creature lit is the one of the row under the pointer or, with none, of the focused one.
  const lit = useRef<{ pointer?: string; focus?: string }>({})
  const light = (by: 'pointer' | 'focus', cardId: string | undefined) => {
    lit.current[by] = cardId
    setPointedCard(lit.current.pointer ?? lit.current.focus ?? null)
  }
  useEffect(() => () => setPointedCard(null), [])

  const values = splitValues(items, multiAmounts)
  const proposed = splitValues(items, {})
  const { assigned, left, short, over } = splitTotal(values, prompt)
  const exact = prompt.min === prompt.max
  const tramples = split.kind === 'combat-trample'
  const ready = short === 0 && over === 0
  const confirm = () => { if (ready && !busy) confirmMultiAmount() }
  const why = over > 0
    ? t('game', 'split_over', { count: over })
    : short === 0
      ? ''
      : tramples
        ? t('game', 'split_need_trample', { min: prompt.min })
        : exact
          ? t('game', 'split_need')
          : t('game', 'split_need_min', { min: prompt.min })
  const rest = tramples && short === 0
    ? t('game', 'split_through', { count: left, defender: splitDefender(split, items, game) ?? t('game', 'split_defender') })
    : exact || tramples
      ? t('game', 'split_left', { count: left })
      : ''

  return (
    <div className="feedback-multi-amount-wrap">
      <ul className="feedback-multi-list">
        {rows.map((row) => {
          const { id } = row.item
          const all = allToRow(items, values, id, prompt)
          return (
            <RowView
              key={id}
              row={row}
              value={values[id]}
              cap={splitCap(row.item, values, left)}
              busy={busy}
              canTakeAll={!sameValues(all, values)}
              preview={preview}
              onChange={(value) => setMultiAmounts({ ...values, [id]: value })}
              onAll={() => setMultiAmounts(all)}
              onEnter={confirm}
              onPointer={(over) => light('pointer', over ? row.cardId : undefined)}
              onFocused={(focused) => light('focus', focused ? row.cardId : undefined)}
            />
          )
        })}
      </ul>
      <div className="multi-amount-total" id={totalId} role="status" data-testid="split-total" data-ready={ready ? '1' : undefined}>
        <span className="multi-amount-sum">
          <strong>{t('game', exact || tramples ? 'split_assigned' : 'split_chosen', { count: assigned, total: prompt.max })}</strong>
          {rest && <span data-testid="split-rest">{rest}</span>}
        </span>
        {why && <span className="multi-amount-why">{why}</span>}
      </div>
      <div className="feedback-dialog-actions">
        <Button
          variant="subtle"
          aria-disabled={busy || sameValues(values, proposed) || undefined}
          onClick={() => { if (!busy) setMultiAmounts(proposed) }}
        >
          {t('game', 'split_reset')}
        </Button>
        <Button className="arena-generic-primary" variant="primary" disabled={busy || !ready} aria-describedby={totalId} onClick={confirm}>
          {t('game', 'multi_confirm')}
        </Button>
        {prompt.required === false && (
          <Button variant="subtle" disabled={busy} onClick={cancel} className="cancel-btn">{t('game', 'string_cancel')}</Button>
        )}
      </div>
      {preview.preview}
    </div>
  )
}

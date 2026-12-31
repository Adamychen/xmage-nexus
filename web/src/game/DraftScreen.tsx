import { useCallback, useEffect, useState, useMemo, useRef } from 'react'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import * as cmds from '../net/commands'
import { useStore, clearActiveDraft } from '../state/store'
import { getState, setState } from '../state/state'
import type { CardView, SimpleCardView } from '../net/types'
import type { CardStripMeta } from '../decks/ArenaCardStrip'
import { soundManager } from '../audio/soundManager'
import { buildDraftLog, type DraftLogData } from './draftLog'
import { useTranslation } from '../i18n'
import { confirmDialog } from '../ui/confirmDialog'
import { isDraftStalled, mergePickAck, persistDraft } from '../state/events/draft'
import Modal from '../ui/Modal'
import { fetchCardJson } from '../cards/scryfallCards'
import { cardImageMeta } from '../cards/cardImageUris'
import { downloadBlob } from '../utils/download'
import DraftHelper from './DraftHelper'
import { adviseDraftPick, type AdvisorCard } from './draftAdvisor'
import { loadDraftHelper, saveDraftHelper } from '../state/persistence'
import { flyCardTo, landingRow } from '../ui/flyCard'
import ArenaFan from './arena/ArenaFan'
import { useFanDrag } from './arena/useFanDrag'
import { orderPicks, placeInZone, type PickZone } from './draftPickZones'
import './DraftScreen.css'

const PICK_PROTECTION_MS = 1500
const PICKS_FLY_TARGET = '[data-fly-target="picks"]'
const PICK_FAN_CARD = '[data-arena-card]'
const BOOSTER_ZONE = 'booster'
const PICK_ZONES: PickZone[] = ['deck', 'side']
const PICK_TIMEOUT_MS = 15000
/** TRN-22: how long a pack waits for the rarities it is ordered by before it is shown without some of them. */
export const PACK_ORDER_WAIT_MS = 3000
const COUNTDOWN_WARN_SECS = 30
const COUNTDOWN_AUDIO_SECS = 6

function withPickTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout en draft pick (15s)')), PICK_TIMEOUT_MS)
    Promise.resolve(p).then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

const RARITY_RANK: Record<string, number> = {
  common: 2,
  uncommon: 3,
  rare: 4,
  mythic: 5,
  special: 6,
  bonus: 7,
}

function rarityRankOf(card: SimpleCardView, metaMap: Map<string, CardStripMeta>): number {
  const set = card.expansionSetCode ?? ''
  const num = card.cardNumber ?? ''
  const meta = (set && num ? metaMap.get(`${set}/${num}`) : null) ?? (card.name ? metaMap.get(card.name.toLowerCase()) : null)
  const rarity = meta?.rarity?.toLowerCase() ?? ''
  return RARITY_RANK[rarity] ?? 0
}

function noLane() {}

function asCardView(card: SimpleCardView, meta: CardStripMeta | null): CardView {
  return { ...card, name: cardLabel(card, meta), manaValue: meta?.cmc ?? 0 } as unknown as CardView
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

/** SimpleCardView real (draft) no trae `name`: se resuelve con el meta de Scryfall. */
function cardLabel(card: SimpleCardView, meta?: CardStripMeta | null): string {
  return card.name || meta?.name || (card.id ? card.id.slice(0, 8) : '')
}

function metaFor(card: SimpleCardView, metaMap: Map<string, CardStripMeta>): CardStripMeta | null {
  const set = card.expansionSetCode ?? ''
  const num = card.cardNumber ?? ''
  const name = card.name ?? ''
  return (set && num ? metaMap.get(`${set}/${num}`) : null) ?? (name ? metaMap.get(name.toLowerCase()) : null) ?? null
}

export default function DraftScreen() {
  const { t } = useTranslation()
  const draft = useStore((s) => s.draft)
  const lastDraftEventAt = useStore((s) => s.lastDraftEventAt)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!draft) return
    const id = window.setInterval(() => setNow(Date.now()), 10000)
    return () => window.clearInterval(id)
  }, [!!draft])
  useEffect(() => {
    if (draft && getState().phase !== 'game') setState({ phase: 'game' })
  }, [draft])
  const draftView = draft?.message.draftView ?? null
  const pickView = draft?.message.draftPickView ?? null

  const draftId = draft?.draftId ?? ''
  const [metaMap, setMetaMap] = useState<Map<string, CardStripMeta>>(new Map())
  const packCards: SimpleCardView[] = useMemo(
    () => Object.values((pickView?.booster ?? {}) as Record<string, SimpleCardView>),
    [pickView?.booster],
  )
  const packKey = packCards.map((c) => c.id).join('|')
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set())
  const [lateKey, setLateKey] = useState('')
  const [packOrder, setPackOrder] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] })

  // TRN-22: the order is decided once per pack, before it is shown, so an answer that arrives later
  // never moves a card. What is left of the pack on screen keeps the order it had.
  if (packKey && packOrder.key !== packKey) {
    const kept = packOrder.ids.filter((id) => packCards.some((c) => c.id === id))
    if (kept.length === packCards.length) {
      setPackOrder({ key: packKey, ids: kept })
    } else if (lateKey === packKey || packCards.every((c) => answeredIds.has(c.id) || metaFor(c, metaMap))) {
      const sorted = [...packCards].sort((a, b) => rarityRankOf(a, metaMap) - rarityRankOf(b, metaMap))
      setPackOrder({ key: packKey, ids: sorted.map((c) => c.id) })
    }
  }

  useEffect(() => {
    if (!packKey) return
    const timer = window.setTimeout(() => setLateKey(packKey), PACK_ORDER_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [packKey])

  const boosterCards: SimpleCardView[] = useMemo(() => {
    if (packOrder.key !== packKey) return []
    const byId = new Map(packCards.map((c) => [c.id, c]))
    return packOrder.ids.map((id) => byId.get(id)).filter((c): c is SimpleCardView => c != null)
  }, [packCards, packKey, packOrder])

  const pickCards: SimpleCardView[] = useMemo(() => {
    if (!pickView?.picks) return []
    return Object.values(pickView.picks as Record<string, SimpleCardView>)
  }, [pickView?.picks])

  const picking = pickView?.picking ?? false
  const lastDraftMethod = useStore((s) => s.lastDraftMethod)
  // Un DRAFT_INIT con pick pendiente (recarga/reconexión en mitad del pick) también habilita.
  const freshPick = picking && (lastDraftMethod === 'DRAFT_PICK' || lastDraftMethod === 'DRAFT_INIT')
  const timeout = pickView?.timeout ?? 0
  const [timeLeft, setTimeLeft] = useState(timeout)
  const [busyPick, setBusyPick] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  // Acuse local del pick enviado: el servidor no manda evento hasta que TODOS
  // hayan elegido, así que sin esto la UI seguía en "tu turno" con el contador
  // corriendo y las cartas clicables (y no se veía qué carta habías elegido).
  const [pickAck, setPickAck] = useState<{ id: string; name: string } | null>(null)
  const pickKey = draft?.message?.draftView
    ? `${draft.message.draftView.boosterNum}|${draft.message.draftView.cardNum}`
    : ''
  const pickKeyRef = useRef(pickKey)
  useEffect(() => {
    if (pickKeyRef.current === pickKey) return
    pickKeyRef.current = pickKey
    setPickAck(null)
  }, [pickKey])

  const handleRetryJoin = useCallback(async () => {
    const draftId = getState().draft?.draftId
    if (!draftId || retrying) return
    setRetrying(true)
    try {
      const tid = getState().tournament?.tournamentId
      if (tid) await cmds.joinTournament(tid)
      await cmds.joinDraft(draftId)
    } finally {
      setRetrying(false)
    }
  }, [retrying])
  const [helperOn, setHelperOn] = useState(loadDraftHelper)
  const [markedIds, setMarkedIds] = useState<Set<string>>(new Set())
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set())
  const [pickOrder, setPickOrder] = useState<string[]>([])
  const orderedPickIds = useMemo(() => orderPicks(pickOrder, pickCards.map((c) => c.id)), [pickOrder, pickCards])
  const lastPickAt = useRef(0)
  const boosterAreaRef = useRef<HTMLElement>(null)
  const audioFiredFor = useRef('')
  const logRef = useRef<DraftLogData | null>(null)

  useEffect(() => {
    setHiddenIds(new Set())
    setPickOrder([])
    setMarkedIds(new Set())
    setPickError(null)
    setPickAck(null)
    lastPickAt.current = 0
    audioFiredFor.current = ''
    logRef.current = null
  }, [draftId])

  useEffect(() => {
    setTimeLeft(timeout)
  }, [timeout, draftId, packCards.length])

  useEffect(() => {
    setPickError(null)
  }, [packCards.length, draftId])

  useEffect(() => {
    if (!pickView || timeLeft <= 0) return
    if (!picking || pickAck) return
    const timer = setInterval(() => {
      setTimeLeft((t) => Math.max(0, t - 1))
    }, 1000)
    return () => clearInterval(timer)
  }, [pickView, picking, timeLeft, draftId, pickAck])

  useEffect(() => {
    if (!pickView || !draftId) return
    if (packCards.length > 0) {
      void cmds.setBoosterLoaded(draftId).catch(() => {})
    }
  }, [draftId, pickView, packCards.length])

  const fetchMeta = useCallback((cards: SimpleCardView[]) => {
    const answered = (id: string) => setAnsweredIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
    const toFetch: SimpleCardView[] = []
    for (const c of cards) {
      const set = c.expansionSetCode ?? ''
      const num = c.cardNumber ?? ''
      const key = set && num ? `${set}/${num}` : ''
      const nameKey = (c.name ?? '').toLowerCase()
      if (key && !metaMap.has(key) && !metaMap.has(nameKey)) {
        toFetch.push(c)
      } else if (!key && nameKey && !metaMap.has(nameKey)) {
        toFetch.push(c)
      }
    }
    if (toFetch.length === 0) return
    for (const c of toFetch) {
      const set = c.expansionSetCode ?? ''
      const num = c.cardNumber ?? ''
      const name = c.name ?? ''
      if (!(set && num && num !== '0') && !name) {
        answered(c.id)
        continue
      }
      fetchCardJson({ cardName: name, setCode: set, cardNumber: num }, { urgent: true })
        .then((data) => {
          if (!data) return
          const meta: CardStripMeta = {
            name: data.name ?? data.card_faces?.[0]?.name ?? '',
            ...cardImageMeta(data),
            manaCost: data.mana_cost ?? data.card_faces?.[0]?.mana_cost ?? '',
            cmc: data.cmc ?? 0,
            typeLine: data.type_line ?? data.card_faces?.[0]?.type_line ?? '',
            colors: data.colors ?? data.color_identity ?? [],
            rarity: data.rarity ?? '',
            legalities: data.legalities,
          }
          setMetaMap((prev) => {
            const nxt = new Map(prev)
            if (set && num) nxt.set(`${set}/${num}`, meta)
            if (name) nxt.set(name.toLowerCase(), meta)
            return nxt
          })
        })
        .catch(() => {})
        .finally(() => answered(c.id))
    }
  }, [metaMap])

  useEffect(() => {
    if (packCards.length === 0 && pickCards.length === 0) return
    fetchMeta([...packCards, ...pickCards])
  }, [packKey, pickCards.length])

  const toAdvisorCard = useCallback((card: SimpleCardView): AdvisorCard | null => {
    const meta = metaFor(card, metaMap)
    if (!meta?.typeLine) return null
    return { id: card.id, cmc: meta.cmc ?? 0, colors: meta.colors ?? [], typeLine: meta.typeLine, rarity: meta.rarity ?? '' }
  }, [metaMap])

  const advice = useMemo(() => {
    if (!helperOn || boosterCards.length === 0) return { ranked: [], pending: false, names: {} as Record<string, string> }
    const boosterKnown = boosterCards.map(toAdvisorCard).filter((c): c is AdvisorCard => c !== null)
    const picksKnown = pickCards.map(toAdvisorCard).filter((c): c is AdvisorCard => c !== null)
    const names: Record<string, string> = {}
    for (const c of boosterCards) names[c.id] = cardLabel(c, metaFor(c, metaMap))
    return {
      ranked: adviseDraftPick(boosterKnown, picksKnown),
      pending: boosterKnown.length < boosterCards.length,
      names,
    }
  }, [helperOn, boosterCards, pickCards, toAdvisorCard, metaMap])

  const toggleHelper = useCallback((on: boolean) => {
    setHelperOn(on)
    saveDraftHelper(on)
  }, [])

  const handlePick = useCallback(async (cardId: string, source?: HTMLElement, placement?: { zone: PickZone; index: number }) => {
    if (!draftId || !freshPick || busyPick || pickAck) return
    if (timeout > 0 && timeLeft <= 0) return
    const now = Date.now()
    if (now - lastPickAt.current < PICK_PROTECTION_MS) return
    lastPickAt.current = now
    const sendHidden = new Set(hiddenIds)
    if (placement?.zone === 'side') sendHidden.add(cardId)
    else sendHidden.delete(cardId)
    if (placement) {
      setPickOrder(placeInZone(orderedPickIds, sendHidden, cardId, placement.zone, placement.index))
      setHiddenIds(sendHidden)
    }
    if (source) flyCardTo(source, landingRow(PICKS_FLY_TARGET, PICK_FAN_CARD, (row) => row.dataset.arenaCard === cardId), { pop: true })
    const picked = boosterCards.find((c) => c.id === cardId)
    const pickName = picked ? cardLabel(picked, metaFor(picked, metaMap)) : cardId
    const sentKey = { boosterNum: draftView?.boosterNum ?? 0, cardNum: draftView?.cardNum ?? 0 }
    const setCode = draftView?.setCodes?.[(draftView?.boosterNum ?? 1) - 1] ?? draftView?.setCodes?.[0] ?? ''
    if (!logRef.current) {
      logRef.current = { draftId, startedAt: new Date(), players: draftView?.players ?? [], entries: [] }
    }
    logRef.current.entries.push({
      setCode,
      packNo: draftView?.boosterNum ?? 0,
      pickNo: draftView?.cardNum ?? 0,
      booster: boosterCards.map((c) => cardLabel(c, metaFor(c, metaMap))),
      pick: pickName,
    })
    setBusyPick(cardId)
    setPickError(null)
    try {
      const res = await withPickTimeout(cmds.sendCardPick(draftId, cardId, [...sendHidden])) as { ok?: boolean; error?: string; data?: unknown }
      if (!res?.ok) {
        setPickError(t('game', 'draft_pick_failed'))
      } else {
        // La respuesta del proxy trae el DraftPickView posterior al pick
        // (picking:false). Si el siguiente DRAFT_PICK ya llegó, se descarta.
        const cur = getState().draft
        const curView = cur?.message?.draftView
        const stillCurrent =
          !!cur && cur.draftId === draftId &&
          curView?.boosterNum === sentKey.boosterNum && curView?.cardNum === sentKey.cardNum
        if (stillCurrent) {
          const merged = mergePickAck(cur, draftId, res.data, sentKey)
          if (merged) {
            setState({ draft: merged })
            persistDraft(merged)
          }
          setPickAck({ id: cardId, name: pickName })
        }
      }
      await cmds.setBoosterLoaded(draftId)
    } catch {
      setPickError(t('game', 'draft_pick_failed'))
    } finally {
      setBusyPick(null)
    }
  }, [draftId, freshPick, busyPick, pickAck, boosterCards, draftView, hiddenIds, orderedPickIds, metaMap, t, timeLeft, timeout])

  const handleMark = useCallback(async (cardId: string) => {
    if (!draftId) return
    setMarkedIds((prev) => {
      const nxt = new Set(prev)
      if (nxt.has(cardId)) nxt.delete(cardId)
      else nxt.add(cardId)
      return nxt
    })
    try {
      await cmds.sendCardMark(draftId, cardId)
    } catch {}
  }, [draftId])

  const handleQuit = useCallback(async () => {
    if (!draftId) return
    if (!(await confirmDialog(t('game', 'draft_quit_confirm'), { danger: true }))) return
    await cmds.quitDraft(draftId)
    clearActiveDraft()
  }, [draftId, t])

  const pickById = useMemo(() => new Map(pickCards.map((c) => [c.id, c])), [pickCards])
  const boosterById = useMemo(() => new Map(boosterCards.map((c) => [c.id, c])), [boosterCards])

  const placePick = useCallback((id: string, zone: PickZone, index: number) => {
    const nextHidden = new Set(hiddenIds)
    if (zone === 'side') nextHidden.add(id)
    else nextHidden.delete(id)
    setPickOrder(placeInZone(orderedPickIds, nextHidden, id, zone, index))
    setHiddenIds(nextHidden)
  }, [hiddenIds, orderedPickIds])

  const { drag, hover, bindRoot, startDrag, dragLayer } = useFanDrag({
    zones: PICK_ZONES,
    canDrag: true,
    onDrop: (id, zone, index) => {
      if (pickById.has(id)) placePick(id, zone as PickZone, index)
      else if (boosterById.has(id)) void handlePick(id, undefined, { zone: zone as PickZone, index })
    },
    onClick: (id, from) => {
      if (from === BOOSTER_ZONE) {
        const el = boosterAreaRef.current?.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(id)}"]`) ?? undefined
        void handlePick(id, el)
        return
      }
      if (pickById.has(id)) placePick(id, from === 'side' ? 'deck' : 'side', Number.MAX_SAFE_INTEGER)
    },
  })

  const pickViews = useMemo(() => {
    const out = new Map<string, CardView>()
    for (const c of [...pickCards, ...boosterCards]) out.set(c.id, asCardView(c, metaFor(c, metaMap)))
    return out
  }, [pickCards, boosterCards, metaMap])

  const boosterViews = boosterCards
    .filter((c) => !(drag?.started && drag.id === c.id))
    .map((c) => pickViews.get(c.id))
    .filter((c): c is CardView => c != null)

  const zoneCards = (zone: PickZone): CardView[] =>
    orderedPickIds
      .filter((id) => hiddenIds.has(id) === (zone === 'side'))
      .filter((id) => !(drag?.started && drag.id === id))
      .map((id) => pickViews.get(id))
      .filter((c): c is CardView => c != null)

  const renderFace = (card: SimpleCardView) => {
    const meta = metaFor(card, metaMap)
    const name = cardLabel(card, meta)
    const img = meta?.imageUrl ?? meta?.artCropUrl ?? null
    const set = card.expansionSetCode ?? ''
    const num = card.cardNumber ?? ''
    return img ? (
      <img src={img} alt={name || card.id} className="draft-card-img" loading="lazy" draggable={false} />
    ) : (
      <span className="draft-card-placeholder">
        <span className="draft-card-placeholder-name">{name || card.id.slice(0, 8)}</span>
        <span className="draft-card-placeholder-set">{set && num ? `${set}/${num}` : ''}</span>
      </span>
    )
  }

  const renderPickCard = (view: CardView) => {
    const card = pickById.get(view.id as string)
    return card ? <span className="draft-card draft-pick-face">{renderFace(card)}</span> : undefined
  }

  const renderBoosterCard = (view: CardView) => {
    const key = view.id as string
    const card = boosterById.get(key)
    if (!card) return undefined
    const meta = metaFor(card, metaMap)
    const name = cardLabel(card, meta)
    const marked = markedIds.has(key)
    const isBusy = busyPick === key
    const isPicked = pickAck?.id === key
    const advised = helperOn && advice.ranked[0]?.id === key
    return (
      <button
        type="button"
        className={`draft-card${advised ? ' is-advised' : ''}${marked ? ' is-marked' : ''}${!canPick ? ' is-disabled' : ''}${isBusy ? ' is-busy' : ''}${isPicked ? ' is-picked' : ''}`}
        disabled={!canPick}
        onClick={(e) => { if (e.detail === 0) void handlePick(key, e.currentTarget) }}
        title={name || key}
        data-testid="draft-card"
        data-card-id={key}
      >
        {renderFace(card)}
        {marked && <span className="draft-card-mark">★</span>}
        {isBusy && <span className="draft-card-busy">…</span>}
        {isPicked && <span className="draft-card-busy draft-card-picked">✓</span>}
      </button>
    )
  }

  const renderPickOverlay = (card: CardView) =>
    pickAck?.id === card.id ? <span className="draft-pick-new" data-testid="draft-pick-new" aria-hidden="true" /> : null


  const handleShowAllHidden = useCallback(() => {
    setHiddenIds(new Set())
  }, [])

  useEffect(() => {
    if (!draft) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault()
        setHiddenIds(new Set())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [draft])

  const handleDownloadLog = useCallback(() => {
    const log = logRef.current
    if (!log || log.entries.length === 0) return
    const text = buildDraftLog(log)
    downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `Draft_${log.startedAt.toISOString().slice(0, 10)}_${log.draftId.slice(0, 8)}.draft`, 1000)
  }, [])

  useEffect(() => {
    if (!picking || pickAck || boosterCards.length === 0 || !pickView) return
    const windowKey = `${draftId}|${draftView?.boosterNum ?? 0}|${draftView?.cardNum ?? 0}`
    if (timeLeft === COUNTDOWN_AUDIO_SECS && audioFiredFor.current !== windowKey) {
      audioFiredFor.current = windowKey
      try {
        soundManager.play('timer_tick', 'game')
      } catch {}
    }
  }, [timeLeft, picking, pickAck, boosterCards.length, pickView, draftId, draftView])

  useEffect(() => {
    if (!picking || pickAck || boosterCards.length === 0 || typeof document === 'undefined' || !document.hidden) return
    const prev = document.title
    document.title = `(${formatTime(timeLeft)}) Draft`
    const timer = setTimeout(() => {
      document.title = prev
    }, 4000)
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Draft', { body: t('game', 'draft_pick_hint') })
      }
    } catch {}
    return () => {
      clearTimeout(timer)
      document.title = prev
    }
  }, [pickView, picking, pickAck, boosterCards.length, timeLeft, t])

  if (!draft || !draftView) return null

  const setCodesLabel = draftView.setCodes?.join(', ') ?? ''
  const setNamesLabel = draftView.setNames?.join(', ') ?? ''
  const packs = draftView.setCodes?.length ?? 0
  const pct = timeout > 0 ? Math.max(0, (timeLeft / timeout) * 100) : 0
  const unlimited = timeout === 0
  const expired = timeout > 0 && picking && !pickAck && timeLeft <= 0
  const activePick = picking && !pickAck && !expired
  const urgent = activePick && !unlimited && timeLeft <= 10
  const warn = activePick && !unlimited && !urgent && timeLeft <= COUNTDOWN_WARN_SECS
  const canPick = freshPick && !pickAck && !busyPick && !expired
  const players = draftView.players ?? []
  const passLeft = (draftView.boosterNum ?? 1) % 2 === 1
  const hiddenCount = pickCards.filter((c) => hiddenIds.has(c.id)).length
  const deckCount = pickCards.length - hiddenCount

  return (
    <Modal backdropClassName="draft-backdrop board-surface" dialogClassName="draft-screen" label={t('game', 'draft_title')}>
        <header className="draft-header">
          <div className="draft-title">
            <h2>{t('game', 'draft_title')}</h2>
            <span className="draft-subtitle">
              {packs > 0
                ? t('game', 'draft_pack_of', { pack: String(draftView.boosterNum), packs: String(packs) })
                : t('game', 'draft_booster', { number: String(draftView.boosterNum) })}
              {' · '}
              {t('game', 'draft_pick_no', { pick: String(draftView.cardNum) })}
              {setCodesLabel ? ` · ${setCodesLabel}` : ''}
            </span>
            {setNamesLabel && setCodesLabel !== setNamesLabel && (
              <span className="draft-set-names">{setNamesLabel}</span>
            )}
          </div>
          <div className="draft-header-right">
            {pickView && (
              activePick ? (
                <div className={`draft-timer ${urgent ? 'urgent' : ''} ${warn ? 'warn' : ''} picking`}>
                  <div className="draft-timer-bar" style={{ width: `${unlimited ? 100 : pct}%` }} />
                  <span className="draft-timer-text" data-testid="draft-timeout">
                    {unlimited ? '∞' : formatTime(timeLeft)}
                  </span>
                  <span className="draft-timer-label">{t('game', 'draft_your_turn')}</span>
                </div>
              ) : (
                <div className={`draft-timer waiting ${expired ? 'urgent' : ''}`} data-testid="draft-waiting">
                  {!expired && <span className="draft-waiting-dot" aria-hidden="true" />}
                  <span className="draft-timer-label">
                    {expired ? t('game', 'draft_pick_expired') : t('game', 'draft_waiting')}
                  </span>
                </div>
              )
            )}
            <Button variant="soft" size="sm" data-testid="draft-log-btn" onClick={() => handleDownloadLog()} title={t('game', 'draft_download_log')}>
              {t('game', 'draft_download_log')}
            </Button>
            <Button variant="soft-danger" size="sm" data-testid="draft-quit-btn" onClick={() => void handleQuit()} title={t('game', 'draft_quit_title')}>
              {t('game', 'draft_quit')}
            </Button>
          </div>
        </header>

        <div className="draft-status">
          {pickAck ? (
            <span className="draft-status-waiting" data-testid="draft-status-waiting">{t('game', 'draft_waiting_others')}</span>
          ) : expired ? (
            <span className="draft-status-waiting">{t('game', 'draft_pick_expired')}</span>
          ) : picking ? (
            <span className="draft-status-picking">{t('game', 'draft_pick_long')}</span>
          ) : (
            <span className="draft-status-waiting">{t('game', 'draft_waiting')}</span>
          )}
          <span className="draft-status-count">{t('game', 'draft_status_count', { booster: String(boosterCards.length), boosterPlural: boosterCards.length !== 1 ? 's' : '', picks: String(pickCards.length), picksPlural: pickCards.length !== 1 ? 's' : '' })}</span>
        </div>
        {pickAck && (
          <div className="draft-picked-banner" data-testid="draft-picked-banner" role="status" aria-live="polite">
            <span className="draft-picked-check" aria-hidden="true">✓</span>
            <span className="draft-picked-text">{t('game', 'draft_picked_card', { card: pickAck.name })}</span>
            <span className="draft-picked-wait">{t('game', 'draft_waiting_others')}</span>
          </div>
        )}
        {pickError && (
          <div className="error-box draft-pick-error" data-testid="draft-pick-error" role="alert">{pickError}</div>
        )}
        {isDraftStalled(lastDraftEventAt, draft != null, now) && (
          <div className="error-box draft-stalled" data-testid="draft-stalled" role="alert">
            <span>{t('game', 'draft_stalled')}</span>{' '}
            <Button
              variant="subtle"
              size="sm"
              data-testid="draft-retry"
              disabled={retrying}
              onClick={() => void handleRetryJoin()}
            >
              {t('game', 'draft_retry')}
            </Button>
          </div>
        )}
        <div className="draft-topline">
          {players.length > 0 && (
            <div className="draft-table" title={t('game', 'draft_table_title')} data-testid="draft-table">
              <span className="draft-table-dir" aria-hidden="true">{passLeft ? '←' : '→'}</span>
              <span className="draft-table-dir-label">{passLeft ? t('game', 'draft_pass_left') : t('game', 'draft_pass_right')}</span>
              {players.map((p, i) => (
                <span key={`${i}-${p}`} className="draft-seat">{p}</span>
              ))}
            </div>
          )}
          {helperOn && boosterCards.length > 0 && advice.ranked.length > 0 && (
            <DraftHelper advice={advice.ranked} names={advice.names} pending={advice.pending} onHide={() => toggleHelper(false)} />
          )}
          {!helperOn && boosterCards.length > 0 && (
            <Button variant="ghost" size="sm" data-testid="draft-helper-show" onClick={() => toggleHelper(true)}>
              {t('game', 'draft_helper_show')}
            </Button>
          )}
        </div>

        <div {...bindRoot} className="draft-body">
        <section className={`draft-booster-area draft-pick-zone is-booster${canPick ? '' : ' is-locked'}`} ref={boosterAreaRef}>
          <h3 className="draft-zone-label">{t('game', 'booster_label')}</h3>
          {boosterCards.length === 0 ? (
            <EmptyState>{t('game', 'draft_loading')}</EmptyState>
          ) : (
            <div className="draft-booster-fan" data-testid="draft-booster">
              <ArenaFan
                zoneId={BOOSTER_ZONE}
                cards={boosterViews}
                gapIndex={null}
                dealing={false}
                onCardPointerDown={(e, id) => { if (canPick) startDrag(e, id, BOOSTER_ZONE) }}
                onCardContextMenu={(e, id) => { e.preventDefault(); void handleMark(id) }}
                renderCard={renderBoosterCard}
                laneRef={noLane}
              />
            </div>
          )}
        </section>

          <section className="draft-pick-zone is-deck" data-testid="draft-picks" data-fly-target="picks">
            <h3 className="draft-zone-label">{t('game', 'draft_picks_title', { count: String(deckCount) })}</h3>
            <ArenaFan
              zoneId="deck"
              cards={zoneCards('deck')}
              gapIndex={drag?.started && hover?.zone === 'deck' ? hover.index : null}
              dealing={false}
              startAtEnd
              onCardPointerDown={(e, id) => startDrag(e, id, 'deck')}
              renderCard={renderPickCard}
              renderOverlay={renderPickOverlay}
              laneRef={noLane}
            />
            {pickCards.length === 0 && <p className="draft-zone-hint">{t('game', 'draft_empty')}</p>}
          </section>
          <section
            className="draft-pick-zone is-side"
            data-testid="draft-sideboard"
            title={hiddenCount > 0 ? t('game', 'draft_show_all') : undefined}
            onContextMenu={(e) => { if (hiddenCount > 0) { e.preventDefault(); handleShowAllHidden() } }}
          >
            <h3 className="draft-zone-label">{t('game', 'draft_sideboard_title', { count: String(hiddenCount) })}</h3>
            <ArenaFan
              zoneId="side"
              cards={zoneCards('side')}
              gapIndex={drag?.started && hover?.zone === 'side' ? hover.index : null}
              dealing={false}
              startAtEnd
              onCardPointerDown={(e, id) => startDrag(e, id, 'side')}
              renderCard={renderPickCard}
              renderOverlay={renderPickOverlay}
              laneRef={noLane}
            />
            {hiddenCount === 0 && <p className="draft-zone-hint">{t('game', 'draft_sideboard_hint')}</p>}
          </section>
        {dragLayer(drag?.started ? pickViews.get(drag.id) ?? null : null)}
        </div>
    </Modal>
  )
}

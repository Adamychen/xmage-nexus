import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import EmptyState from '../ui/EmptyState'
import * as cmds from '../net/commands'
import { useStore } from '../state/store'
import { addLog } from '../state/state'
import { useTickingTimer } from '../utils/timer'
import type { SideboardCard } from '../state/state'
import type { DeckCard } from '../lobby/decks'
import { ArenaCardStrip } from '../decks/ArenaCardStrip'
import Icon from '../ui/Icon'
import ErrorBanner from '../ui/ErrorBanner'
import { completeMainWithBasics } from './ConstructScreen'
import type { CardStripMeta } from '../decks/ArenaCardStrip'
import { validateDeckForFormat, type DeckValidationReport } from '../decks/formatRules'
import type { DeckFormat, DeckV2 } from '../decks/types'
import { fetchCardJson } from '../cards/scryfallCards'
import DeckHoverPreview, { hoverPreviewPosition, type HoverPreview } from '../decks/DeckHoverPreview'
import { useTranslation } from '../i18n'
import { t as tStatic } from '../i18n'
import Modal from '../ui/Modal'
import { parkGame } from '../state/matches'
import MatchSwitcher from './MatchSwitcher'
import { noteSideboardDraft, noteSideboardSubmitted } from '../state/events/sideboard'
import './SideboardScreen.css'
import Button from '../ui/Button'

function deckCardKey(c: DeckCard): string {
  return `${c.setCode}:${c.cardNumber}:${c.cardName}`
}

function groupInstances(cards: SideboardCard[]): DeckCard[] {
  const map = new Map<string, DeckCard>()
  for (const c of cards) {
    const key = `${c.setCode}:${c.cardNumber}:${c.name}`
    const existing = map.get(key)
    if (existing) existing.amount++
    else map.set(key, { cardName: c.name, setCode: c.setCode, cardNumber: c.cardNumber, amount: 1 })
  }
  return [...map.values()]
}

function categorizeCard(typeLine?: string): string {
  if (!typeLine) return tStatic('game', 'category_other')
  const lower = typeLine.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (lower.includes('creature') || lower.includes('criatura')) return tStatic('game', 'category_creatures')
  if (lower.includes('planeswalker')) return tStatic('game', 'category_planeswalkers')
  if (lower.includes('instant')) return tStatic('game', 'category_instants')
  if (lower.includes('sorcery') || lower.includes('conjuro')) return tStatic('game', 'category_sorceries')
  if (lower.includes('enchantment') || lower.includes('encantamiento')) return tStatic('game', 'category_enchantments')
  if (lower.includes('artifact') || lower.includes('artefacto')) return tStatic('game', 'category_artifacts')
  if (lower.includes('land') || lower.includes('tierra')) return tStatic('game', 'category_lands')
  return tStatic('game', 'category_other')
}

/** The window covers the turn strip, so the ways to another game are repeated in it (GME-3). */
function SideboardExits() {
  const { t } = useTranslation()
  const playing = useStore((s) => !!s.gameId && !!s.matches[s.gameId])
  if (!playing) return null
  return (
    <div className="sideboard-exits">
      <MatchSwitcher />
      <Button variant="subtle" size="sm" icon="home" data-testid="sideboard-lobby" onClick={parkGame}>
        {t('game', 'go_to_lobby_keep_playing')}
      </Button>
    </div>
  )
}

export default function SideboardScreen() {
  const { t } = useTranslation()
  const screen = useStore((s) => s.sideboardScreen)
  const lobby = useStore((s) => s.lobby)
  const [main, setMain] = useState<DeckCard[]>([])
  const [side, setSide] = useState<DeckCard[]>([])
  const [metaMap, setMetaMap] = useState<Map<string, CardStripMeta>>(new Map())
  const timeLeft = useTickingTimer(screen?.timeLeft ?? 0, !!screen)
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [hoverPreview, setHoverPreview] = useState<HoverPreview | null>(null)
  const [mainFilter, setMainFilter] = useState('')
  const [sideFilter, setSideFilter] = useState('')
  const [isMainDragOver, setIsMainDragOver] = useState(false)
  const [isSideDragOver, setIsSideDragOver] = useState(false)
  const submitRef = useRef<(autoComplete?: boolean) => Promise<void>>(async () => {})
  const autoSubmitArmRef = useRef<string | null>(null)
  const initialMainRef = useRef<DeckCard[]>([])
  const initialSideRef = useRef<DeckCard[]>([])

  useEffect(() => {
    if (!screen) return
    const gMain = groupInstances(screen.maindeck)
    const gSide = groupInstances(screen.sideboard)
    initialMainRef.current = gMain
    initialSideRef.current = gSide
    setMain(screen.draft?.main ?? gMain)
    setSide(screen.draft?.side ?? gSide)
    setMainFilter('')
    setSideFilter('')
    setSubmitted(false)
    // `screen` (object identity, not just tableId) is the dependency: the server
    // sends a brand-new SIDEBOARD event/object for each game of a Bo3 match with
    // the SAME tableId, and since we no longer null `sideboardScreen` right after
    // submit (see submitDeck), keying on tableId alone would miss that reinit.
  }, [screen])

  useEffect(() => {
    if (screen && main.length + side.length > 0) noteSideboardDraft(screen, { main, side })
  }, [screen, main, side])

  const handleReset = useCallback(() => {
    setMain(initialMainRef.current)
    setSide(initialSideRef.current)
  }, [])

  const updateMetaForCards = useCallback((cards: DeckCard[]) => {
    const toFetch: DeckCard[] = []
    for (const c of cards) {
      const k = `${c.setCode}/${c.cardNumber}`
      if (!metaMap.has(k) && !metaMap.has(c.cardName.toLowerCase())) {
        toFetch.push(c)
      }
    }
    if (toFetch.length === 0) return
    for (const c of toFetch) {
      fetchCardJson(c)
        .then((data) => {
          if (!data) return
          const meta: CardStripMeta = {
            artCropUrl: data.image_uris?.art_crop ?? data.card_faces?.[0]?.image_uris?.art_crop ?? null,
            imageUrl: data.image_uris?.normal ?? data.card_faces?.[0]?.image_uris?.normal ?? null,
            backImageUrl: data.card_faces?.[1]?.image_uris?.normal ?? null,
            manaCost: data.mana_cost ?? data.card_faces?.[0]?.mana_cost ?? '',
            cmc: data.cmc ?? 0,
            typeLine: data.type_line ?? data.card_faces?.[0]?.type_line ?? '',
            colors: data.colors ?? data.color_identity ?? [],
            colorIdentity: data.color_identity,
            legalities: data.legalities,
          }
          setMetaMap((prev) => {
            const nxt = new Map(prev)
            nxt.set(`${c.setCode}/${c.cardNumber}`, meta)
            nxt.set(c.cardName.toLowerCase(), meta)
            return nxt
          })
        })
        .catch(() => {})
    }
  }, [metaMap])

  useEffect(() => {
    if (main.length === 0 && side.length === 0) return
    updateMetaForCards([...main, ...side])
  }, [main.length, side.length])

  const handleHover = useCallback((card: DeckCard, meta?: CardStripMeta, rect?: DOMRect) => {
    let img: string | null = meta?.imageUrl ?? null
    let backImg: string | null = meta?.backImageUrl ?? null
    if (!img) {
      const m = metaMap.get(`${card.setCode}/${card.cardNumber}`) ?? metaMap.get(card.cardName.toLowerCase())
      img = m?.imageUrl ?? null
      backImg = m?.backImageUrl ?? null
    }
    if (!img) return
    const { x, y } = hoverPreviewPosition(rect, !!backImg)
    setHoverPreview({ url: img, backUrl: backImg, x, y, name: card.cardName })
  }, [metaMap])

  const handleLeave = useCallback(() => setHoverPreview(null), [])

  const moveOneToSide = useCallback((actionKey: string) => {
    const key = actionKey.startsWith('sb:') ? actionKey.slice(3) : actionKey
    const src = main.find((c) => deckCardKey(c) === key)
    if (!src) return
    setMain((prev) => prev.flatMap((c) => (deckCardKey(c) === key ? (c.amount <= 1 ? [] : [{ ...c, amount: c.amount - 1 }]) : [c])))
    setSide((prev) => {
      const idx = prev.findIndex((c) => deckCardKey(c) === key)
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, amount: c.amount + 1 } : c))
      return [...prev, { cardName: src.cardName, setCode: src.setCode, cardNumber: src.cardNumber, amount: 1 }]
    })
  }, [main])

  const moveOneToMain = useCallback((actionKey: string) => {
    const key = actionKey.startsWith('sb:') ? actionKey.slice(3) : actionKey
    const src = side.find((c) => deckCardKey(c) === key)
    if (!src) return
    setSide((prev) => prev.flatMap((c) => (deckCardKey(c) === key ? (c.amount <= 1 ? [] : [{ ...c, amount: c.amount - 1 }]) : [c])))
    setMain((prev) => {
      const idx = prev.findIndex((c) => deckCardKey(c) === key)
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, amount: c.amount + 1 } : c))
      return [...prev, { cardName: src.cardName, setCode: src.setCode, cardNumber: src.cardNumber, amount: 1 }]
    })
  }, [side])

  const moveAllToSide = useCallback((actionKey: string) => {
    const key = actionKey.startsWith('sb:') ? actionKey.slice(3) : actionKey
    const src = main.find((c) => deckCardKey(c) === key)
    if (!src) return
    const amount = src.amount
    setMain((prev) => prev.filter((c) => deckCardKey(c) !== key))
    setSide((prev) => {
      const idx = prev.findIndex((c) => deckCardKey(c) === key)
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, amount: c.amount + amount } : c))
      return [...prev, { cardName: src.cardName, setCode: src.setCode, cardNumber: src.cardNumber, amount }]
    })
  }, [main])

  const moveAllToMain = useCallback((actionKey: string) => {
    const key = actionKey.startsWith('sb:') ? actionKey.slice(3) : actionKey
    const src = side.find((c) => deckCardKey(c) === key)
    if (!src) return
    const amount = src.amount
    setSide((prev) => prev.filter((c) => deckCardKey(c) !== key))
    setMain((prev) => {
      const idx = prev.findIndex((c) => deckCardKey(c) === key)
      if (idx >= 0) return prev.map((c, i) => (i === idx ? { ...c, amount: c.amount + amount } : c))
      return [...prev, { cardName: src.cardName, setCode: src.setCode, cardNumber: src.cardNumber, amount }]
    })
  }, [side])

  const handleDec = useCallback((actionKey: string) => {
    const isSide = actionKey.startsWith('sb:')
    if (isSide) {
      moveOneToMain(actionKey)
    } else {
      moveOneToSide(actionKey)
    }
  }, [moveOneToMain, moveOneToSide])

  const handleInc = useCallback((actionKey: string) => {
    const isSide = actionKey.startsWith('sb:')
    if (isSide) {
      moveOneToSide(actionKey)
    } else {
      moveOneToMain(actionKey)
    }
  }, [moveOneToMain, moveOneToSide])

  const handleRemove = useCallback((actionKey: string) => {
    const isSide = actionKey.startsWith('sb:')
    if (isSide) {
      moveAllToMain(actionKey)
    } else {
      moveAllToSide(actionKey)
    }
  }, [moveAllToMain, moveAllToSide])

  const handleDropOnMain = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsMainDragOver(false)
    const raw = e.dataTransfer.getData('application/json')
    if (!raw) return
    try {
      const data = JSON.parse(raw)
      if (data.source === 'sideboard' && data.key) {
        moveOneToMain(data.key)
      }
    } catch {}
  }, [moveOneToMain])

  const handleDropOnSide = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsSideDragOver(false)
    const raw = e.dataTransfer.getData('application/json')
    if (!raw) return
    try {
      const data = JSON.parse(raw)
      if (data.source === 'main' && data.key) {
        moveOneToSide(data.key)
      } else if (data.source === 'sideboard' && data.key) {
        // reordering within same zone ignored
      }
    } catch {}
  }, [moveOneToSide])

  const minMain = screen?.limited ? 40 : 60

  const submitDeck = useCallback(async (autoComplete = false) => {
    if (!screen || busy || submitted) return
    const cards = autoComplete ? completeMainWithBasics(main, minMain, metaMap) : main
    if (cards !== main) setMain(cards)
    setBusy(true)
    setSubmitError(null)
    try {
      const deck = {
        name: screen.deckName,
        cards,
        sideboard: side,
      }
      const result = await cmds.submitDeck(screen.tableId, deck)
      if (result.ok) {
        // We keep `sideboardScreen` here: the player stays on this screen showing
        // "waiting for the opponent" until the next GAME_INIT (new game of the match)
        // or a new SIDEBOARD event, which clear/reinitialise it (see events/game.ts and the effect above).
        setSubmitted(true)
        noteSideboardSubmitted(screen)
        addLog('partida', t('game', 'sideboard_submit'))
      } else {
        const message = `${t('errors', 'send_failed')}: ${result.error ?? t('errors', 'generic_error')}`
        addLog('error', message)
        setSubmitError(message)
      }
    } finally {
      setBusy(false)
    }
  }, [screen, main, side, busy, submitted, metaMap, minMain])

  useEffect(() => { submitRef.current = submitDeck }, [submitDeck])

  useEffect(() => {
    if (!screen) autoSubmitArmRef.current = null
    if (!screen || submitted) return
    if (timeLeft > 0) {
      autoSubmitArmRef.current = screen.tableId
      return
    }
    if (timeLeft === 0 && screen.timeLeft > 0 && autoSubmitArmRef.current === screen.tableId) {
      autoSubmitArmRef.current = null
      void submitRef.current(true)
    }
  }, [timeLeft, screen?.tableId, submitted])

  const formatForValidation: DeckFormat = useMemo(() => {
    if (screen?.limited) return 'Freeform' as DeckFormat
    // try to infer from lobby table deckType
    const tableId = screen?.tableId
    if (tableId && lobby) {
      const tables = Array.isArray(lobby.tables) ? lobby.tables : []
      const found = tables.find((t) => t.tableId === tableId)
      const deckType = found?.deckType ?? ''
      const norm = String(deckType).toLowerCase()
      // Freeform Commander antes que la regla general, y también por tipo de
      // partida: valida como Commander dejaría fuera cartas aún no publicadas,
      // que ese formato sí admite.
      if (norm.includes('freeform commander') || String(found?.gameType ?? '').toLowerCase().includes('freeform commander')) return 'FreeformCommander'
      if (norm.includes('commander') || norm.includes('brawl')) return 'Commander'
      if (norm.includes('standard')) return 'Standard'
      if (norm.includes('modern')) return 'Modern'
      if (norm.includes('pioneer')) return 'Pioneer'
      if (norm.includes('legacy')) return 'Legacy'
      if (norm.includes('vintage')) return 'Vintage'
      if (norm.includes('pauper')) return 'Pauper'
      if (norm.includes('historic')) return 'Historic'
      if (norm.includes('timeless')) return 'Timeless'
    }
    return 'Standard'
  }, [screen?.limited, screen?.tableId, lobby])

  const validation = useMemo((): DeckValidationReport => {
    if (main.length === 0 && side.length === 0) return { isValid: true, issues: [], cardIssues: new Map() }
    const fakeDeck: DeckV2 = {
      name: screen?.deckName ?? t('game', 'sideboard_main'),
      cards: main,
      sideboard: side,
      format: formatForValidation,
      id: 'sideboard-tmp',
      colors: [],
      createdAt: 0,
      updatedAt: 0,
      source: 'custom',
    }
    return validateDeckForFormat(fakeDeck, metaMap)
  }, [main, side, metaMap, formatForValidation, screen?.deckName])

  if (!screen) return null

  // El wire (evento SIDEBOARD, `events/sideboard.ts`) no trae ninguna señal de si
  // el rival ya confirmó su propio banquillo -- el servidor solo avisa cuando la
  // SIGUIENTE partida arranca (GAME_INIT). Así que esto es un estado puramente
  // local: en cuanto ESTE jugador confirma, mostramos que seguimos esperando en
  // vez de dejar la pantalla en blanco hasta el próximo GAME_INIT.
  if (submitted) {
    return (
      <Modal backdropClassName="sideboard-backdrop" dialogClassName="sideboard-screen sideboard-waiting chrome-surface" label={t('game', 'sideboard_title')}>
        <span className="sideboard-waiting-dot" aria-hidden="true" />
        <p className="sideboard-waiting-text">{t('game', 'sideboard_waiting_opponent')}</p>
        <SideboardExits />
      </Modal>
    )
  }

  const mainTotal = main.reduce((s, c) => s + c.amount, 0)
  const sideTotal = side.reduce((s, c) => s + c.amount, 0)
  const mainValid = mainTotal >= minMain
  const sideValid = validation.issues.filter((i) => i.type === 'sideboard_size').length === 0
  const timerPct = Math.max(0, (timeLeft / (screen.timeLeft || 1)) * 100)
  const timerUrgent = timeLeft <= 30

  const categoriesOrder = [
    t('game', 'category_creatures'),
    t('game', 'category_planeswalkers'),
    t('game', 'category_instants'),
    t('game', 'category_sorceries'),
    t('game', 'category_artifacts'),
    t('game', 'category_enchantments'),
    t('game', 'category_lands'),
    t('game', 'category_other'),
  ] as const
  const groupedMain = new Map<string, DeckCard[]>()
  for (const cat of categoriesOrder) groupedMain.set(cat, [])
  const filteredMainForGroup = mainFilter.trim()
    ? main.filter((c) => c.cardName.toLowerCase().includes(mainFilter.toLowerCase()) || c.setCode.toLowerCase().includes(mainFilter.toLowerCase()))
    : main
  for (const card of filteredMainForGroup) {
    const meta = metaMap.get(`${card.setCode}/${card.cardNumber}`) ?? metaMap.get(card.cardName.toLowerCase())
    const cat = categorizeCard(meta?.typeLine)
    const list = groupedMain.get(cat) ?? groupedMain.get(t('game', 'category_other'))!
    list.push(card)
  }

  const filteredSide = sideFilter.trim()
    ? side.filter((c) => c.cardName.toLowerCase().includes(sideFilter.toLowerCase()) || c.setCode.toLowerCase().includes(sideFilter.toLowerCase()))
    : side

  const hoverPreviewNode = <DeckHoverPreview preview={hoverPreview} />

  return (
    <Modal
      backdropClassName="sideboard-backdrop"
      dialogClassName="sideboard-screen chrome-surface"
      label={t('game', 'sideboard_title')}
      trailing={hoverPreviewNode}
    >
        <div className="sideboard-header">
          <div className="sideboard-title">
            <h2>{t('game', 'sideboard_title')}</h2>
            <span className="sideboard-deck-name">{screen.deckName}</span>
          </div>
          <div className={`sideboard-timer ${timerUrgent ? 'urgent' : ''}`}>
            <div className="sideboard-timer-bar" style={{ width: `${timerPct}%` }} />
            <span className="sideboard-timer-text">{formatTime(timeLeft)}</span>
          </div>
        </div>

        <div className="sideboard-columns">
          <div
            className={`sideboard-column ${isMainDragOver ? 'is-drag-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!isMainDragOver) setIsMainDragOver(true) }}
            onDragLeave={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node)) return; setIsMainDragOver(false) }}
            onDrop={handleDropOnMain}
          >
            <div className="sideboard-col-header">
              <h3>{t('game', 'sideboard_main')}</h3>
              <span className={`sideboard-col-count ${mainValid ? 'valid' : 'invalid'}`}>{mainTotal}</span>
            </div>
            {main.length > 10 && (
              <input
                className="sideboard-filter"
                type="text"
                placeholder={t('game', 'sideboard_filter')}
                value={mainFilter}
                onChange={(e) => setMainFilter(e.target.value)}
              />
            )}
            <div className="sideboard-card-list sideboard-arena-list">
              {isMainDragOver && (
                <div className="arena-drop-target-hint"><span><Icon name="sparkles" size={13} /></span> {t('game', 'sideboard_main')}</div>
              )}
              {categoriesOrder.map((cat) => {
                const list = groupedMain.get(cat) ?? []
                if (list.length === 0) return null
                const count = list.reduce((s, c) => s + c.amount, 0)
                return (
                  <div key={cat} className="deck-category-section">
                    <div className="deck-category-header"><span>{cat}</span><span className="deck-category-count">{count}</span></div>
                    {list.map((card) => {
                      const k = deckCardKey(card)
                      const meta = metaMap.get(`${card.setCode}/${card.cardNumber}`) ?? metaMap.get(card.cardName.toLowerCase())
                      const issue = validation.cardIssues.get(k)?.message ?? validation.cardIssues.get(card.cardName)?.message
                      return (
                        <ArenaCardStrip
                          key={k}
                          card={card}
                          meta={meta}
                          issue={issue}
                          onInc={handleInc}
                          onDec={handleDec}
                          onRemove={handleRemove}
                          onSwap={moveOneToSide}
                          swapLabel={`${t('game', 'sideboard_side')} →`}
                          onHover={handleHover}
                          onLeave={handleLeave}
                        />
                      )
                    })}
                  </div>
                )
              })}
              {main.length === 0 && (
                <EmptyState boxed size="lg">{t('game', 'sideboard_invalid')}</EmptyState>
              )}
            </div>
          </div>

          <div
            className={`sideboard-column ${isSideDragOver ? 'is-drag-over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!isSideDragOver) setIsSideDragOver(true) }}
            onDragLeave={(e) => { if (e.currentTarget.contains(e.relatedTarget as Node)) return; setIsSideDragOver(false) }}
            onDrop={handleDropOnSide}
          >
            <div className="sideboard-col-header">
              <h3>{t('game', 'sideboard_side')}</h3>
              <span className={`sideboard-col-count ${sideValid ? 'valid' : 'invalid'}`}>{sideTotal}/15</span>
            </div>
            {side.length > 10 && (
              <input
                className="sideboard-filter"
                type="text"
                placeholder={t('game', 'sideboard_filter')}
                value={sideFilter}
                onChange={(e) => setSideFilter(e.target.value)}
              />
            )}
            <div className="sideboard-card-list sideboard-arena-list">
              {isSideDragOver && (
                <div className="arena-drop-target-hint"><span><Icon name="sparkles" size={13} /></span> {t('game', 'sideboard_side')}</div>
              )}
              {filteredSide.map((card) => {
                const k = `sb:${deckCardKey(card)}`
                const meta = metaMap.get(`${card.setCode}/${card.cardNumber}`) ?? metaMap.get(card.cardName.toLowerCase())
                const issue = validation.cardIssues.get(k)?.message ?? validation.cardIssues.get(card.cardName)?.message
                return (
                  <ArenaCardStrip
                    key={k}
                    card={card}
                    meta={meta}
                    sideboard
                    issue={issue}
                    onInc={handleInc}
                    onDec={handleDec}
                    onRemove={handleRemove}
                    onSwap={moveOneToMain}
                    swapLabel={`← ${t('game', 'sideboard_main')}`}
                    onHover={handleHover}
                    onLeave={handleLeave}
                  />
                )
              })}
              {filteredSide.length === 0 && side.length === 0 && (
                <EmptyState boxed size="lg">{t('game', 'sideboard_main')}</EmptyState>
              )}
            </div>
          </div>
        </div>

        {validation.issues.length > 0 && (
          <div className="sideboard-validation">
            {validation.issues.slice(0, 3).map((iss, i) => (
              <span key={i} className={`validation-issue ${iss.severity}`}>{iss.message}</span>
            ))}
          </div>
        )}

        <ErrorBanner message={submitError} onClose={() => setSubmitError(null)} testId="sideboard-submit-error" />

        <div className="sideboard-footer">
          <div className="sideboard-counts">
            <span className={mainValid ? 'valid' : 'invalid'}>{t('game', 'sideboard_main_count', { count: String(mainTotal), min: String(minMain) })}</span>
            <span className={sideValid ? 'valid' : 'invalid'}>{t('game', 'sideboard_side_count', { count: String(sideTotal), max: '15' })}</span>
          </div>
          <SideboardExits />
          <div className="sideboard-footer-actions">
            <Button variant="subtle" size="sm"
              onClick={handleReset}
              title={t('lobby', 'filter_reset')}>
              <Icon name="reset" size={12} /> {t('lobby', 'filter_reset')}
            </Button>
            <Button variant="primary"
              disabled={busy || !mainValid}
              onClick={() => void submitDeck()}
              title={!mainValid ? `${t('game', 'sideboard_main')}: ${minMain}` : undefined}
            >
              {busy ? t('game', 'action_sending') : t('game', 'sideboard_submit')}
            </Button>
          </div>
        </div>
    </Modal>
  )
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CardView, CardsView, PermanentView, PlayerView } from '../net/types'
import CardSlot from './CardSlot'
import HandZone from './HandZone'
import HandViewer from './HandViewer'
import ResourceBar from '../game/ResourceBar'
import { poolHasMana } from '../game/ManaPoolView'
import PlayerInfoBar from '../game/PlayerInfoBar'
import CommandZone, { commanderCount, hasCommandObjects } from './CommandZone'
import PlaqueColumn from './PlaqueColumn'
import { plaquesOf } from './plaques'
import { useNarrowScreen } from '../game/useNarrowScreen'
import { useDragScroll } from './useDragScroll'
import { useTapFlip } from './useTapFlip'
import { useUntapWave } from './useUntapWave'
import { useTokenPop } from './useTokenPop'
import { useBattlefieldDissolve } from './useBattlefieldDissolve'
import { hasVigilance } from '../cards/cardImages'
import { BoardLayoutSeat } from './layout/BoardLayoutProvider'
import type { BandRegistration, ChipRoomPhase, SeatRegistration } from './layout/layoutEngine'
import { pickedPileRoom, type ItemKind, type ItemModel } from './layout/itemModel'
import type { CrossZonePlayable } from './crossZone'
import { switchedHandCards, switchableHandKeys } from './handSwitch'
import { useTranslation } from '../i18n'
import Icon from '../ui/Icon'
import { setState, setSwitchedHandKey, useStore } from '../state/store'
import { groupStackables, pickTrait, TOKEN_PILE_FAN_DELAY_MS } from './stackGroups'
import type { StackGroup } from './stackGroups'
import StackPile from './StackPile'
import { TargetPicksContext } from './targetPicksContext'
import { chosenPicks } from '../game/targetPicks'
import { isMarqueePermanent } from './marquee'
import { isSidewaysCard } from '../cards/sidewaysCard'
import { chipReserve, chipSignature, restingTop } from './chipReserve'
import { combatArrangement, combatOrder, combatPileKeys } from './combatColumns'
import { bandFill, bandShares, permanentKind } from './bandWeights'
import { EMPTY_TARGET_ZONES, type TargetZoneKind } from './targetZones'
import { isPlayerDefeated, isPlayerOut, useOutReason } from './boardShared'
import { OUT_ICON, OUT_STATUS } from './outReason'
import { useCommanderInHand, useHandCommander } from './handCommander'
import { useBattlefieldPulse } from './seatFocus'
import { pileCornerReaches } from './pileCorner'
import { useSeatColor } from './seatColor'
import ZonePlaymat from '../appearance/ZonePlaymat'
import { TurnSweep } from './TurnSweep'
import './BoardZone.css'
import './targetZone.css'

export interface BoardZoneProps {
  player: PlayerView | undefined
  position?: 'top' | 'bottom'
  isControlled?: boolean
  hand?: CardsView
  revealedCards?: Record<string, CardView>
  onCardClick?: (id: string) => void
  onHandCardClick?: (id: string, e?: React.MouseEvent) => void
  onCardHover?: (card: CardView | PermanentView | null, rect?: DOMRect) => void
  targetIds?: Set<string>
  targetZone?: TargetZoneKind | null
  targetZones?: ReadonlySet<TargetZoneKind>
  playableIds?: Set<string>
  combatSelectable?: string[]
  combatMode?: 'attack' | 'block' | null
  combatChosen?: string[]
  attackingIds?: string[]
  blockingIds?: string[]
  crossZonePlayables?: CrossZonePlayable[]
  onPlayCrossZone?: (id: string) => void
  helperEmblems?: Record<string, CardView>
  compactPod?: boolean
  className?: string
  mirrored?: boolean
  showHand?: boolean
  kindColumns?: boolean
  statusOnly?: boolean
  seatFocus?: SeatFocusControl
  /** BRD-12: the piles are cards in a corner of the board instead of chips on the status row. */
  pileCards?: boolean
  stackHand?: boolean
  /** BRD-32: the own board of the Arena layout, framed around the hand. */
  arenaOwn?: boolean
  /** BRD-32: the player chip with no frame (Arena opponents). */
  bareChip?: boolean
}

export interface SeatFocusControl {
  focused: boolean
  onToggle: () => void
  showAll: () => void
  /** BRD-37: the seat's pill in the turn strip takes the click, so the board
   *  draws no button of its own (the way back stays, BRD-3). */
  inStrip?: boolean
}

/** BRD-12: whether the pile corner reaches into the lands/others row, which then keeps room for it. */
function usePileCornerReach(corner: HTMLElement | null): boolean {
  const [reach, setReach] = useState(false)
  useEffect(() => {
    const zone = corner?.parentElement
    const row = zone?.querySelector<HTMLElement>(':scope > .bz-permanents-row')
    if (!corner || !zone || !row || typeof ResizeObserver === 'undefined') {
      setReach(false)
      return
    }
    const shell = zone.closest<HTMLElement>('.board-shell')
    const hand = shell?.querySelector<HTMLElement>('[data-testid="hand-bar"]')
    const measure = () => {
      const next = pileCornerReaches(corner.getBoundingClientRect(), row.getBoundingClientRect())
      setReach((prev) => (prev === next ? prev : next))
    }
    const ro = new ResizeObserver(measure)
    for (const el of [zone, corner, row, shell, hand]) if (el) ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [corner])
  return reach
}

export default function BoardZone({
  player,
  position,
  isControlled,
  hand,
  revealedCards,
  onCardClick,
  onHandCardClick,
  onCardHover,
  targetIds = new Set(),
  targetZone = null,
  targetZones = EMPTY_TARGET_ZONES,
  playableIds = new Set(),
  combatSelectable = [],
  combatMode = null,
  combatChosen = [],
  attackingIds = [],
  blockingIds = [],
  crossZonePlayables,
  onPlayCrossZone,
  helperEmblems,
  compactPod = false,
  className = '',
  mirrored = false,
  showHand = true,
  kindColumns = false,
  statusOnly = false,
  seatFocus,
  pileCards: pileCardsProp = false,
  stackHand = false,
  arenaOwn = false,
  bareChip = false,
}: BoardZoneProps) {
  const effectivePosition = position ?? (mirrored ? 'bottom' : 'top')
  const effectiveControlled = isControlled ?? (player?.controlled === true)
  const statusSide = effectiveControlled ? 'my' : 'opp'
  const isTop = effectivePosition === 'top'

  const rendered = useStore((s) => s.settings.cardRender) === 'rendered'
  const arenaBottom = arenaOwn && !isTop && !compactPod
  const narrow = useNarrowScreen()
  /** BRD-36: at phone width no board has room for cards, so its piles are chips in the status row. */
  const pileChips = compactPod || narrow
  const pileCards = pileCardsProp && !arenaBottom && !narrow
  // BRD-32: the commander follows the hand in every chrome; emblems, planes and dungeons are
  // plaques at the left edge of the board (BRD-78).
  const commanderFollowsHand = useCommanderInHand()
  // BRD-34: a seat whose hand is drawn here (a watched player in the main area) carries its
  // commander at the end of that hand; my own goes with the hand the shell draws.
  // A seat whose own hand is drawn here as cards (the watched seat of the main area) carries its
  // commander at the end of it; a hand collapsed into a stack of backs is not a hand to read, so
  // that seat keeps its command zone.
  // BRD-34: a seat drawn at full size (the main area of the main-board mode) shows its hand where
  // its own board would, whatever the chrome, and its commander trails that hand. Its hand is a
  // stack of backs, which is still the place its owner would look for the card.
  const seatDrawnBig = arenaOwn && !compactPod && !isTop && !statusOnly
  const handDrawnHere = showHand && !statusOnly && !compactPod && !isTop && (!stackHand || seatDrawnBig)
  const commanderToHand = !isTop && (effectiveControlled || handDrawnHere) && commanderFollowsHand
  const seatCommander = useHandCommander(player, commanderToHand && !effectiveControlled, effectiveControlled ? helperEmblems : undefined)
  const arenaOppPiles = bareChip && !effectiveControlled && !statusOnly
  const seatColor = useSeatColor(player?.playerId)
  const isTurnZone = useStore((s) => (s.game?.activePlayerId ? s.game.activePlayerId === player?.playerId : !!player?.isActive))
  const cardStyle = useStore((s) => s.settings.cardStyle)
  const showManaSource = useStore((s) => s.settings.showManaSource)
  const compactCards = cardStyle === 'compact' && !rendered
  const tiltedTaps = useStore((s) => s.settings.tapStyle) === 'tilted'
  const boardFill = useStore((s) => s.settings.boardFill) && !compactPod
  const shares = useMemo(
    () => bandShares(boardFill
      ? bandFill(player?.battlefield, hasCommandObjects(player))
      : { creatures: true, permanents: true }),
    [boardFill, player],
  )
  const [zoneEl, setZoneEl] = useState<HTMLDivElement | null>(null)
  const [creaturesRowEl, setCreaturesRowEl] = useState<HTMLDivElement | null>(null)
  const [permanentsRowEl, setPermanentsRowEl] = useState<HTMLDivElement | null>(null)
  const [commanderEl, setCommanderEl] = useState<HTMLDivElement | null>(null)
  const [arenaChipEl, setArenaChipEl] = useState<HTMLDivElement | null>(null)
  // BRD-21: the layout engine asks this in the middle of its solve, so the room beside the chip is
  // decided before the board is painted and never waits for what is moving on it.
  const chipRoom = useRef<((phase: ChipRoomPhase) => boolean) | null>(null)
  useLayoutEffect(() => {
    if (!zoneEl) return
    if (!arenaChipEl) {
      zoneEl.style.removeProperty('--arena-chip-w')
      zoneEl.style.removeProperty('--arena-chip-h')
      zoneEl.style.removeProperty('--arena-piles-h')
      return
    }
    const pilesEl = zoneEl.querySelector<HTMLElement>(':scope > .arena-own-row > .arena-own-piles')
    let reservedFor: string | null = null
    const sync = (phase?: ChipRoomPhase): boolean => {
      const chipW = `${arenaChipEl.offsetWidth}px`
      if (zoneEl.style.getPropertyValue('--arena-chip-w') !== chipW) zoneEl.style.setProperty('--arena-chip-w', chipW)
      const chipH = `${arenaChipEl.offsetHeight}px`
      if (zoneEl.style.getPropertyValue('--arena-chip-h') !== chipH) zoneEl.style.setProperty('--arena-chip-h', chipH)
      const pilesH = `${pilesEl ? (pilesEl.parentElement?.offsetHeight ?? 0) - pilesEl.offsetTop : 0}px`
      if (zoneEl.style.getPropertyValue('--arena-piles-h') !== pilesH) zoneEl.style.setProperty('--arena-piles-h', pilesH)
      const row = zoneEl.querySelector<HTMLElement>(':scope > .bz-creatures-row')
      if (!row || !phase) return false
      // Only a board drawn without the room can say whether it needs one.
      if (phase === 'solved' && reservedFor !== null) return false
      const cards = Array.from(row.querySelectorAll<HTMLElement>('.bz-band > *'))
      const signature = chipSignature({
        seat: zoneEl.dataset.playerId ?? '',
        zoneW: zoneEl.clientWidth,
        zoneH: zoneEl.clientHeight,
        rowH: row.clientHeight,
        chipW: arenaChipEl.offsetWidth,
        chipH: arenaChipEl.offsetHeight,
        cards: cards.length,
      })
      const cardsTop = phase === 'solved' ? cards.reduce((top, el) => Math.min(top, restingTop(el, zoneEl)), Infinity) : null
      reservedFor = chipReserve({ reservedFor, signature, cardsTop, chipBottom: arenaChipEl.offsetTop + arenaChipEl.offsetHeight })
      const reserve = reservedFor !== null
      if (reserve === zoneEl.hasAttribute('data-chip-reserve')) return false
      zoneEl.toggleAttribute('data-chip-reserve', reserve)
      return true
    }
    chipRoom.current = sync
    zoneEl.removeAttribute('data-chip-reserve')
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => sync())
    ro.observe(arenaChipEl)
    ro.observe(zoneEl)
    if (pilesEl) ro.observe(pilesEl)
    const row = zoneEl.querySelector<HTMLElement>(':scope > .bz-creatures-row')
    if (row) {
      ro.observe(row)
      row.querySelectorAll<HTMLElement>(':scope > .bz-band').forEach((band) => ro.observe(band))
    }
    return () => {
      ro.disconnect()
      chipRoom.current = null
      zoneEl.removeAttribute('data-chip-reserve')
    }
  }, [zoneEl, arenaChipEl])
  const [creaturesBandEl, setCreaturesBandEl] = useState<HTMLDivElement | null>(null)
  const [permanentsBandEl, setPermanentsBandEl] = useState<HTMLDivElement | null>(null)
  const [marqueeEl, setMarqueeEl] = useState<HTMLDivElement | null>(null)
  const [arenaPermSpan, setArenaPermSpan] = useState(0)
  useEffect(() => {
    if (!arenaBottom || !zoneEl || !permanentsRowEl) {
      zoneEl?.style.removeProperty('--arena-perm-span')
      zoneEl?.style.removeProperty('--arena-marquee-w')
      return
    }
    const sync = () => {
      const gap = parseFloat(getComputedStyle(zoneEl).rowGap) || 0
      const span = permanentsRowEl.offsetHeight + gap
      setArenaPermSpan((prev) => (Math.abs(prev - span) < 1 ? prev : span))
      const spanPx = `${span}px`
      if (zoneEl.style.getPropertyValue('--arena-perm-span') !== spanPx) zoneEl.style.setProperty('--arena-perm-span', spanPx)
      const markW = marqueeEl ? `${marqueeEl.offsetWidth}px` : '0px'
      if (zoneEl.style.getPropertyValue('--arena-marquee-w') !== markW) zoneEl.style.setProperty('--arena-marquee-w', markW)
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(sync)
    ro.observe(permanentsRowEl)
    if (marqueeEl) ro.observe(marqueeEl)
    return () => ro.disconnect()
  }, [arenaBottom, zoneEl, permanentsRowEl, marqueeEl])
  const setCreaturesBand = useCallback((node: HTMLDivElement | null) => setCreaturesBandEl(node), [])
  const setPermanentsBand = useCallback((node: HTMLDivElement | null) => setPermanentsBandEl(node), [])
  const [landsBandEl, setLandsBandEl] = useState<HTMLDivElement | null>(null)
  const [othersBandEl, setOthersBandEl] = useState<HTMLDivElement | null>(null)
  const setLandsBand = useCallback((node: HTMLDivElement | null) => setLandsBandEl(node), [])
  const setOthersBand = useCallback((node: HTMLDivElement | null) => setOthersBandEl(node), [])
  useDragScroll(creaturesBandEl)
  useDragScroll(permanentsBandEl)
  useDragScroll(landsBandEl)
  useDragScroll(othersBandEl)
  useDragScroll(marqueeEl)
  useTapFlip(permanentsBandEl)
  useTapFlip(landsBandEl)
  useTapFlip(othersBandEl)
  const gameId = useStore((s) => s.gameId)
  const gamePlayers = useStore((s) => s.game?.players)
  const storeGame = useStore((s) => s.game)
  const gameCycle = useStore((s) => s.game?.gameCycle)
  const bandEls = useMemo(
    () => [permanentsBandEl, landsBandEl, othersBandEl, creaturesBandEl],
    [permanentsBandEl, landsBandEl, othersBandEl, creaturesBandEl],
  )
  useUntapWave(bandEls, tiltedTaps)
  useTokenPop(bandEls, player)
  useBattlefieldDissolve(bandEls, gameId, player, { players: gamePlayers, gameCycle })
  const pulseTick = useBattlefieldPulse(player, statusOnly)
  const [pileCornerEl, setPileCornerEl] = useState<HTMLDivElement | null>(null)
  const [fannedTokenPile, setFannedTokenPile] = useState<string | null>(null)
  const pileCornerReach = usePileCornerReach(pileCornerEl)
  const { t } = useTranslation()

  // Switch Hands (Mindslaver & cía.): el servidor envía la mano controlada en `opponentHands`.
  const opponentHands = useStore((s) => s.game?.opponentHands)
  const switchKeys = useMemo(() => switchableHandKeys(opponentHands), [opponentHands])
  const switchedHandKey = useStore((s) => s.switchedHandKey)
  const canSwitchHands = effectiveControlled && switchKeys.length > 0
  // El abanico de la mano flota sobre la status row (z-index 20) y ningún
  // z-index dentro de la zona puede superarlo (la zona crea su propio contexto):
  // el botón se monta como hijo directo del tablero para quedar por encima.
  const [shellEl, setShellEl] = useState<HTMLElement | null>(null)
  const zoneRefWithShell = useCallback(
    (node: HTMLDivElement | null) => {
      setZoneEl(node)
      const next = (node?.closest('.board-shell') as HTMLElement | null) ?? null
      setShellEl((prev) => (prev === next ? prev : next))
    },
    [],
  )
  const switchedPlayerName = switchedHandKey
    ? (gamePlayers?.find((p) => p.playerId === switchedHandKey || p.name === switchedHandKey)?.name ?? switchedHandKey)
    : null

  const combatSelectableSet = useMemo(() => new Set(combatSelectable), [combatSelectable])
  const combatChosenSet = useMemo(() => new Set(combatChosen), [combatChosen])
  const promptChosenTargets = useStore((s) => (s.feedback?.method === 'GAME_TARGET' ? s.feedback.chosenTargets : undefined))
  const promptChosenSet = useMemo(() => new Set(promptChosenTargets ?? []), [promptChosenTargets])
  const attackingSet = useMemo(() => new Set(attackingIds), [attackingIds])
  const blockingSet = useMemo(() => new Set(blockingIds), [blockingIds])
  // CMB-15: only a creature that is already committed leaves its pile (picked, blocking). One that
  // merely could be picked stays in it: at the declare step every untapped creature can be picked,
  // and taking them all out broke every pile on the board at once. CMB-17: an attacker does not
  // leave either; its pile key gains who it attacks, so copies attacking one seat pile together.
  // A blocker stays out, tied as it is to one attacker.
  const busyIds = useMemo(() => {
    const busy = new Set<string>()
    for (const s of [combatChosenSet, blockingSet]) {
      for (const id of s) busy.add(id)
    }
    return busy
  }, [combatChosenSet, blockingSet])
  // TGT-13: a target question is answered from the piles too. What still leaves one is a copy the
  // player can tell from the rest; without the question's picks (an amount to share out) every
  // target does.
  const targetPicks = useContext(TargetPicksContext)
  const picks = targetPicks?.picks
  const pickChosen = useMemo(() => (picks ? chosenPicks(picks) : new Set<string>()), [picks])
  const stackExcludedIds = useMemo(
    () => new Set([...busyIds, ...(picks ? [...picks.pool].filter((id) => picks.aimedAt.has(id)) : targetIds)]),
    [busyIds, picks, targetIds],
  )

  const finalHand = useMemo((): CardsView => {
    if (!player) return {}
    // Mano controlada ajena (Switch Hands, Mindslaver): sustituye a la propia.
    const switched = switchedHandCards(opponentHands, switchedHandKey)
    if (switched) return switched
    const handCount = player.handCount ?? 0

    // 1. Explicit full hand passed (e.g. human player or spectator bottom)
    if (hand && Object.keys(hand).length > 0) {
      const given = Object.entries(hand)
      if (given.length < handCount) {
        const res: Record<string, CardView> = { ...hand }
        for (let i = given.length; i < handCount; i++) {
          const id = `${player.playerId}-unknown-${i}`
          res[id] = {
            id,
            name: '?',
            manaValue: 0,
            expansionSetCode: '',
            cardNumber: '0',
            faceDown: true,
          }
        }
        return res
      }
      return hand
    }

    // 2. Revealed cards (e.g. opponent known cards)
    if (revealedCards && Object.keys(revealedCards).length > 0) {
      const knownCards = Object.entries(revealedCards)
      const knownCount = Math.min(handCount, knownCards.length)
      const unknownCount = Math.max(0, handCount - knownCount)
      const res: Record<string, CardView> = {}

      knownCards.slice(0, knownCount).forEach(([id, card]) => {
        res[id] = {
          ...card,
          id,
          // BRD-7: a card that is face down stays face down, known or not. Only the ones the
          // viewer may read are turned over here.
          faceDown: card.faceDown === true,
        }
      })

      for (let i = 0; i < unknownCount; i++) {
        const id = `opp-${player.playerId}-unknown-${i}`
        res[id] = {
          id,
          name: '?',
          manaValue: 0,
          expansionSetCode: '',
          cardNumber: '0',
          faceDown: true,
        }
      }
      return res
    }

    // 3. Fallback: unknown face-down cards
    if (handCount > 0) {
      const res: Record<string, CardView> = {}
      for (let i = 0; i < handCount; i++) {
        const id = `${player.playerId}-unknown-${i}`
        res[id] = {
          id,
          name: '?',
          manaValue: 0,
          expansionSetCode: '',
          cardNumber: '0',
          faceDown: true,
        }
      }
      return res
    }

    return {}
  }, [hand, revealedCards, player?.handCount, player?.playerId, switchedHandKey, opponentHands])

  const handEntries = useMemo(() => Object.entries(finalHand), [finalHand])
  const knownHandEntries = useMemo(
    () => handEntries.filter((entry): entry is [string, CardView] => !entry[1].faceDown),
    [handEntries],
  )
  const unknownHandCount = handEntries.length - knownHandEntries.length
  const stackedHand = useMemo((): CardsView => (
    stackHand && unknownHandCount > 0
      ? Object.fromEntries(handEntries.filter(([, card]) => card.faceDown === true))
      : finalHand
  ), [stackHand, unknownHandCount, handEntries, finalHand])
  const [handViewerOpen, setHandViewerOpen] = useState(false)
  const handViewable = !effectiveControlled && knownHandEntries.length > 0

  // Target zone: a card in THIS hand is a target, or the server declares the
  // hand as the zone and nothing resolved (hidden opponent hand: Duress). The
  // own hand lives in the HandBar, so the fallback never touches it.
  const handTargeted = useMemo(() => {
    if (handEntries.some(([id]) => targetIds.has(id))) return true
    return targetZone === 'hand' && !targetZones.has('hand') && !effectiveControlled
  }, [handEntries, targetIds, targetZone, targetZones, effectiveControlled])

  const hasCommander = useMemo(() => hasCommandObjects(player), [player])

  const speedLevels = useStore((s) => s.speedLevels)
  const dungeonProgress = useStore((s) => s.dungeonProgress)
  const plaques = useMemo(
    () => (player ? plaquesOf({ player, game: storeGame, gameId, speedLevels, dungeonProgress, helperEmblems: effectiveControlled ? helperEmblems : undefined }) : []),
    [player, storeGame, gameId, speedLevels, dungeonProgress, effectiveControlled, helperEmblems],
  )

  // BRD-65: read before the empty-zone return, as a hook must be.
  const outReason = useOutReason(player)

  if (!player) {
    return (
      <div
        ref={zoneRefWithShell}
        className={`board-zone empty ${isTop ? 'zone-top opponent-zone' : 'zone-bottom player-zone'} ${compactPod ? 'compact-pod' : ''} ${className}`}
      />
    )
  }

  const isDefeated = isPlayerOut(player)
  const wasDefeated = isPlayerDefeated(player)

  const battlefield = player.battlefield ?? {}
  const permanents = Object.entries(battlefield)

  // Track attachments to nest them under host permanents
  const attachedIds = new Set<string>()
  permanents.forEach(([, p]) => {
    if (p.attachments && Array.isArray(p.attachments)) {
      p.attachments.forEach((attId) => attachedIds.add(attId))
    }
  })

  const creatures = permanents.filter(([id, p]) => permanentKind(p) === 'creatures' && !attachedIds.has(id))
  // CMB-14: creatures in combat gather in a column of their own inside this board, one per combat
  // group and in the same order on both sides, so who fights whom reads by position.
  const combatArrangementNow = combatArrangement(storeGame ?? null)
  const combatColumnOf = combatOrder(combatArrangementNow)
  const combatPileKeyOf = combatPileKeys(combatArrangementNow)
  const combatLive = combatColumnOf.size > 0
  const others = permanents.filter(([id, p]) => permanentKind(p) === 'other' && !attachedIds.has(id))
  const lands = permanents.filter(([id, p]) => permanentKind(p) === 'lands' && !attachedIds.has(id))
  // Dock marquee (sagas/planeswalkers/batallas): sale de `others` antes del
  // stacking; tiene lealtad/defensa/lore individuales y nunca se apila.
  const marqueeEntries = others.filter(([, p]) => isMarqueePermanent(p))
  const marqueeIds = new Set(marqueeEntries.map(([id]) => id))
  const restOthers = others.filter(([id]) => !marqueeIds.has(id))


  /** BRD-81: only the printed image reads sideways; a compact tile and a rendered card read straight. */
  const liesDown = (perm: PermanentView) => !compactCards && !rendered && !perm.mutated && isSidewaysCard(perm)

  const renderCardItem = (id: string, perm: PermanentView, isCreature: boolean, noPreview = false, extraClass = '', inPickedPile = false) => {
    const isSelectable = combatSelectableSet.has(id)
    const isChosen = combatChosenSet.has(id)
    const isAttacking = attackingSet.has(id)
    const isBlocking = blockingSet.has(id) || (isChosen && combatMode === 'block')
    const isTapped = perm.tapped === true || (isAttacking && !hasVigilance(perm))
    const isSideways = liesDown(perm)
    const attachments = (perm.attachments ?? []).filter((attId) => battlefield[attId])
    const mutateParts = perm.mutated
      ? Object.entries(perm.mutateView?.cards ?? {}).filter(([partId, part]) => part && partId !== id).map(([, part]) => part as CardView)
      : []

    const renderAttachments = (offsetPx = 0) => (
      <div className="attachments-list">
        {attachments.map((attId, ai) => {
          const attCard = battlefield[attId]
          return (
            <CardSlot
              key={attId}
              cardId={attId}
              card={attCard}
              onClick={onCardClick ? () => onCardClick(attId) : undefined}
              onHover={onCardHover}
              isTarget={targetIds.has(attId)}
              isPlayable={playableIds.has(attId)}
              className="attachment-subcard"
              compact={compactCards}
              showManaSource={showManaSource}
              keywordAura
              style={{ left: `calc(${offsetPx}px + ${ai + 1} * var(--attach-step))`, zIndex: attachments.length - ai }}
            />
          )
        })}
      </div>
    )

    const isTarget = targetIds.has(id)
    const isPlayable = playableIds.has(id) || isSelectable || isChosen

    if (mutateParts.length > 0) {
      return (
        <div
          key={id}
          className={`card-mutate-pile ${attachments.length > 0 ? 'has-attachments' : ''}`}
          data-attachment-host={attachments.length > 0 ? id : undefined}
          style={{ '--pile-peek': `calc(${mutateParts.length * 14}px + ${attachments.length} * var(--attach-step))` } as React.CSSProperties}
        >
          <div className="mutate-parts">
            {mutateParts.map((part, mi) => (
              <CardSlot
                key={part.id ?? `mp-${mi}`}
                card={part}
                className="mutate-part"
                tapped={isTapped}
                keywordAura
                compact={compactCards}
                showManaSource={showManaSource}
                style={{ left: `${(mi + 1) * 12}px`, top: `${(mi + 1) * 6}px` }}
              />
            ))}
          </div>
          {attachments.length > 0 && renderAttachments(mutateParts.length * 14)}
          <CardSlot
            cardId={id}
            card={perm}
            onClick={onCardClick ? () => onCardClick(id) : undefined}
            onHover={onCardHover}
            isTarget={isTarget}
            isPlayable={isPlayable}
            isChosen={isChosen || promptChosenSet.has(id)}
            tapped={isTapped}
            sideways={isSideways}
            attacking={isAttacking}
            blocking={isBlocking}
            showPt={isCreature}
            showCounters
            keywordAura
            showDamage={isCreature}
            compact={compactCards}
            showManaSource={showManaSource}
          />
        </div>
      )
    }

    if (attachments.length > 0) {
      return (
        <div
          key={id}
          className="card-attachment-group"
          data-attachment-host={id}
          style={{ '--pile-peek': `calc(${attachments.length} * var(--attach-step))` } as React.CSSProperties}
        >
          {renderAttachments()}
          <CardSlot
            cardId={id}
            card={perm}
            onClick={onCardClick ? () => onCardClick(id) : undefined}
            onHover={onCardHover}
            isTarget={isTarget}
            isPlayable={isPlayable}
            isChosen={isChosen || promptChosenSet.has(id)}
            tapped={isTapped}
            sideways={isSideways}
            attacking={isAttacking}
            blocking={isBlocking}
            showPt={isCreature}
            showCounters
            keywordAura
            showDamage={isCreature}
            compact={compactCards}
            showManaSource={showManaSource}
          />
        </div>
      )
    }

    return (
      <CardSlot
        key={id}
        cardId={id}
        card={perm}
        className={extraClass.trim() || undefined}
        onClick={onCardClick && !inPickedPile ? () => onCardClick(id) : undefined}
        onHover={noPreview ? undefined : onCardHover}
        isTarget={inPickedPile ? picks?.open.has(id) : isTarget}
        isPlayable={isPlayable && !inPickedPile}
        isChosen={isChosen || (inPickedPile ? pickChosen.has(id) : promptChosenSet.has(id))}
        tapped={isTapped}
        sideways={isSideways}
        attacking={isAttacking}
        blocking={isBlocking}
        showPt={isCreature}
        showCounters
        keywordAura
        showDamage={isCreature}
        compact={compactCards}
        showManaSource={showManaSource}
      />
    )
  }

  const traitOf = picks ? (id: string, perm: PermanentView) => (picks.pool.has(id) ? pickTrait(perm) : 'out') : undefined
  const { groups: landGroups, solos: landSolos } = groupStackables(lands, 'lands', { excludeIds: stackExcludedIds, traitOf, ...(arenaBottom ? { min: 2 } : null) })
  const { groups: tokenGroups, solos: otherSolos } = groupStackables(restOthers, 'other', { excludeIds: stackExcludedIds, traitOf })
  const { groups: creatureTokenGroups, solos: creatureSolosRaw } = groupStackables(creatures, 'creatures', { excludeIds: stackExcludedIds, traitOf, combatKeys: combatPileKeyOf })
  /** CMB-14: in combat the engaged creatures come first, grouped by their column; the rest keep their order. */
  const creatureSolos = combatLive
    ? creatureSolosRaw
        .map((entry, i) => ({ entry, i, column: combatColumnOf.get(entry[0]) }))
        .sort((a, b) => (a.column ?? Infinity) - (b.column ?? Infinity) || a.i - b.i)
        .map(({ entry }) => entry)
    : creatureSolosRaw
  /** CMB-14: the gap between two combat columns, in card widths (BoardZone.css draws it). */
  const COMBAT_COLUMN_GAP = 0.34
  /** The class a creature's slot carries while combat is live: its column, the gap before a new one, the rest dimmed. */
  const combatSlotClass = (id: string, index: number): string => {
    if (!combatLive) return ''
    const column = combatColumnOf.get(id)
    if (column === undefined) return ' combat-at-ease'
    const previous = index > 0 ? combatColumnOf.get(creatureSolos[index - 1][0]) : undefined
    return ` combat-engaged${previous === column ? '' : ' combat-column-start'}`
  }

  const isTappedPerm = (id: string, perm: PermanentView) => perm.tapped === true || (attackingSet.has(id) && !hasVigilance(perm))
  const isPicked = (group: StackGroup) => !!picks && picks.pool.has(group.items[0][0])
  /** TGT-13: how many copies can leave the pile for the one beside it; with a single pick none does. */
  const mostPicked = (group: StackGroup) => (picks && picks.max > 1 && isPicked(group) ? Math.min(picks.max, group.items.length) : 0)

  /**
   * TGT-13: the pile under a target question, and the copies picked from it in a pile beside it.
   * The second one is drawn from the start, empty, in room the first one keeps for it, so the band
   * holds the same items at the same widths from the first pick to the last.
   */
  const renderPickedGroup = (group: StackGroup, isCreature: boolean) => {
    const most = mostPicked(group)
    const ids = group.items.map(([id]) => id)
    const taken = group.items.filter(([id]) => most > 0 && pickChosen.has(id))
    const rest = group.items.filter((item) => !taken.includes(item))
    const room = pickedPileRoom(
      group.kind === 'land' ? 'land' : 'token',
      { total: ids.length, picked: taken.length, most },
      group.items.every(([id, perm]) => isTappedPerm(id, perm)),
      { compact: compactCards, tilted: tiltedTaps },
    )
    const px = ({ a, b }: ItemModel) => `${a} * var(--card-w) + ${b}px`
    const half = (pick: 'source' | 'chosen', items: StackGroup['items'], style: React.CSSProperties) => {
      const key = `sg-${group.key}${pick === 'chosen' ? ':chosen' : ''}`
      if (items.length === 0) return <div key={`${key}:empty`} className="stack-pick-room" aria-hidden="true" style={style} />
      return (
        <StackPile
          key={key}
          pick={pick}
          // With a single pick the pile stays whole, and the copy picked is the one on top, which shows it.
          onPick={() => (pick === 'chosen' ? targetPicks?.giveBack(ids) : targetPicks?.pick(most > 0 ? ids : [...ids].reverse()))}
          className={`stack-group${group.kind === 'land' ? ' land-group' : ' token-pile'} stack-group--${group.kind}`}
          name={group.name}
          count={items.length}
          cardIds={items.map(([id]) => id)}
          landName={group.kind === 'land' ? group.name : undefined}
          style={{ ...style, '--pick-stacked': room.stacked } as React.CSSProperties}
        >
          {items.map(([id, perm]) => renderCardItem(id, perm, isCreature, false, '', true))}
        </StackPile>
      )
    }
    if (most === 0) return [half('source', rest, {})]
    return [
      half('source', rest, { marginRight: `calc(${px(room.after)})` }),
      half('chosen', taken, { marginLeft: `calc(${px(room.before)} - var(--sp-2h))`, marginRight: `calc(${px(room.rest)})` }),
    ]
  }

  const renderStackGroup = (group: StackGroup, isCreature: boolean) => {
    if (isPicked(group)) return renderPickedGroup(group, isCreature)
    const isLand = group.kind === 'land'
    const noPreview = !isLand && fannedTokenPile === group.key
    // CMB-15: with a combat selection open the pile is the button: each click takes one copy out
    // of it and into the combat, and the rest stay piled until the player picks them or stops.
    const pickable = onCardClick ? group.items.find(([id]) => combatSelectableSet.has(id) && !combatChosenSet.has(id)) : undefined
    const onPick = pickable ? () => onCardClick?.(pickable[0]) : undefined
    return (
      <StackPile
        onPick={onPick}
        key={`sg-${group.key}`}
        className={`stack-group${isLand ? ' land-group' : ' token-pile'} stack-group--${group.kind}`}
        name={group.name}
        count={group.items.length}
        cardIds={group.items.map(([id]) => id)}
        landName={isLand ? group.name : undefined}
        fanDelayMs={isLand ? 0 : TOKEN_PILE_FAN_DELAY_MS}
        fanOnBadge={isLand}
        onFanChange={
          isLand
            ? undefined
            : (fanned) => {
                if (fanned) onCardHover?.(null)
                setFannedTokenPile((current) => (fanned ? group.key : current === group.key ? null : current))
              }
        }
      >
        {group.items.map(([id, perm]) => renderCardItem(id, perm, isCreature, noPreview))}
      </StackPile>
    )
  }

  const handSwitchButton = (
    <button
      type="button"
      data-testid="hand-switch-btn"
      data-switched={switchedHandKey ?? undefined}
      className={`hand-switch-btn ${switchedHandKey ? 'is-switched' : ''}`}
      title={t('game', 'switch_hand')}
      onClick={() => setSwitchedHandKey(switchedHandKey ? null : (switchKeys[0] ?? null))}
    >
      <Icon name="swap" size={13} />
      <span>{switchedHandKey && switchedPlayerName ? switchedPlayerName : t('game', 'switch_hand')}</span>
    </button>
  )


  const commandZone = (
    <CommandZone
      player={player}
      side={statusSide}
      onCardClick={onCardClick}
      onHover={onCardHover}
      playableIds={playableIds}
      targetIds={targetIds}
      compact={compactPod}
      compactCards={compactCards}
    />
  )

  const oppCommanderInRow = arenaOppPiles && hasCommander

  const plaqueColumn = (variant: 'column' | 'row' | 'single') => (
    <PlaqueColumn
      key="plaques"
      player={player}
      plaques={plaques}
      variant={variant}
      onCardClick={onCardClick}
      playableIds={playableIds}
      targetIds={targetIds}
    />
  )
  /** BRD-78: a phone and a shrunk seat have no left edge to give, so the plaques go with the chip. */
  const plaquesWithChip = narrow || statusOnly

  const statusRow = (
    <div
      key="status-row"
      className={`bz-row bz-status-row ${isTop ? 'oz-top-row' : 'pz-bottom-row'}${pileCards ? ' has-pile-corner' : ''}`}
    >
      <PlayerInfoBar
        player={player}
        side={statusSide}
        compact={compactPod}
        bare={bareChip}
        onClick={onCardClick ? () => onCardClick(player.playerId) : undefined}
        isTarget={targetIds.has(player.playerId)}
        onHover={onCardHover}
        onContextMenu={(e) => {
          e.preventDefault()
          setState({ playerMenu: { playerId: player.playerId, x: e.clientX, y: e.clientY } })
        }}
      />
      {plaquesWithChip && plaqueColumn(effectiveControlled && !statusOnly ? 'row' : 'single')}
      {seatFocus && !seatFocus.inStrip && (
        <button
          type="button"
          data-testid={`seat-focus-${player.playerId}`}
          className={`seat-focus-btn${seatFocus.focused ? ' is-focused' : ''}`}
          aria-pressed={seatFocus.focused}
          aria-label={t('board', 'seat_focus')}
          title={t('board', 'seat_focus')}
          onClick={(e) => {
            e.stopPropagation()
            seatFocus.onToggle()
          }}
        >
          <Icon name="maximize" size={12} />
        </button>
      )}
      {seatFocus?.focused && (
        <button
          type="button"
          data-testid="seat-focus-all"
          className="seat-focus-all"
          title={t('board', 'seat_focus_all')}
          onClick={(e) => {
            e.stopPropagation()
            seatFocus.showAll()
          }}
        >
          {t('board', 'seat_focus_all')}
        </button>
      )}
      {!statusOnly && showHand && (
        <HandZone
          cards={stackedHand}
          onCardClick={onHandCardClick ?? onCardClick}
          onHover={onCardHover}
          playableIds={playableIds}
          targetIds={targetIds}
          isTargetZone={handTargeted}
          compact={isTop || compactPod || stackHand}
          stackBacks={compactPod || stackHand}
          alwaysStack={stackHand}
          backsStyle={arenaOppPiles ? 'half-fan' : stackHand && !narrow ? 'fan' : 'stack'}
          viewable={handViewable}
          viewKnownCount={knownHandEntries.length}
          onViewHand={() => setHandViewerOpen(true)}
          trailing={seatCommander}
          onTrailingClick={onCardClick}
        />
      )}
      {oppCommanderInRow && (
        <div className="arena-opp-commander" data-testid="arena-opp-commander">
          {commandZone}
        </div>
      )}
      {canSwitchHands &&
        (shellEl
          ? createPortal(handSwitchButton, shellEl)
          : handSwitchButton)}
      {!arenaOppPiles && (
        <ResourceBar
          player={player}
          side={statusSide}
          compact
          micro={pileChips}
          noPiles={pileCards || statusOnly}
          crossZonePlayables={effectiveControlled ? crossZonePlayables : undefined}
          onPlayCrossZone={effectiveControlled ? onPlayCrossZone : undefined}
          onCardHover={onCardHover}
          targetIds={targetIds}
          targetZone={targetZone}
          targetZones={targetZones}
          onTargetClick={onCardClick}
        />
      )}
      {arenaOppPiles && (
        <div className="arena-opp-piles" data-testid="arena-opp-piles">
          <ResourceBar
            player={player}
            side={statusSide}
            pileCards
            pileLabels
            onCardHover={onCardHover}
            targetIds={targetIds}
            targetZone={targetZone}
            targetZones={targetZones}
            onTargetClick={onCardClick}
          />
          {/* MNA-12: a line of its own under the piles: it takes no width from them and no card sits under it. */}
          {poolHasMana(player.manaPool) && (
            <div className="arena-opp-pool" data-testid="arena-opp-pool">
              <ResourceBar player={player} side={statusSide} poolOnly poolSize={14} />
            </div>
          )}
        </div>
      )}
    </div>
  )

  const arenaChip = arenaBottom ? (
    <div ref={setArenaChipEl} className="arena-own-chip" data-testid="arena-own-chip">
      {/* The zone is reused for the next player of the main area. Their chip is not: the life would
          count from the last player's total, with a width of its own on every frame (BRD-21). */}
      <PlayerInfoBar
        key={player.playerId}
        player={player}
        side={statusSide}
        bare
        onClick={onCardClick ? () => onCardClick(player.playerId) : undefined}
        isTarget={targetIds.has(player.playerId)}
        onHover={onCardHover}
        onContextMenu={(e) => {
          e.preventDefault()
          setState({ playerMenu: { playerId: player.playerId, x: e.clientX, y: e.clientY } })
        }}
      />
      {/* MNA-12: whose mana it is reads from the name and the life over it. The player's own pool is
          drawn over the action button (GameScreen). */}
      {!effectiveControlled && poolHasMana(player.manaPool) && (
        <div className="arena-own-pool" data-testid="arena-own-pool">
          <ResourceBar player={player} side={statusSide} poolOnly poolSize={16} />
        </div>
      )}
    </div>
  ) : null

  const showCommandZone = !commanderToHand && hasCommander

  const arenaStatusRow = arenaBottom ? (
    <div key="status-row" className="bz-row bz-status-row pz-bottom-row arena-own-row" data-testid="arena-own-row">
      <div className="arena-own-piles hand-side-panel" data-testid="arena-own-piles">
        <ResourceBar
          player={player}
          side={statusSide}
          pileCards
          pileLabels
          crossZonePlayables={effectiveControlled ? crossZonePlayables : undefined}
          onPlayCrossZone={effectiveControlled ? onPlayCrossZone : undefined}
          onCardHover={onCardHover}
          targetIds={targetIds}
          targetZone={targetZone}
          targetZones={targetZones}
          onTargetClick={onCardClick}
        />
      </div>
      {!effectiveControlled && showHand && (
        <div className="arena-opp-hand hand-side-panel" data-testid="arena-opp-hand">
          <HandZone
            cards={stackedHand}
            onCardClick={onHandCardClick ?? onCardClick}
            onHover={onCardHover}
            playableIds={playableIds}
            targetIds={targetIds}
            isTargetZone={handTargeted}
            compact
            stackBacks
            alwaysStack={stackHand}
            backsStyle="fan"
            viewable={handViewable}
            viewKnownCount={knownHandEntries.length}
            onViewHand={() => setHandViewerOpen(true)}
            trailing={seatCommander}
            onTrailingClick={onCardClick}
          />
        </div>
      )}
      {showCommandZone && (
        <div className="arena-own-commander hand-side-panel" data-testid="arena-own-commander">
          {commandZone}
        </div>
      )}
      {canSwitchHands &&
        (shellEl
          ? createPortal(handSwitchButton, shellEl)
          : handSwitchButton)}
    </div>
  ) : null

  if (statusOnly) {
    const stripTargetable = targetIds.has(player.playerId)
    const stripTargeted = stripTargetable || Object.keys(battlefield).some((id) => targetIds.has(id))
    const onStripClick = seatFocus
      ? (e: React.MouseEvent) => {
          const target = e.target as Element
          if (target.closest('.player-avatar')) return
          if (stripTargetable && target.closest('.player-info-bar')) return
          seatFocus.onToggle()
        }
      : undefined
    return (
      <div
        ref={zoneRefWithShell}
        className={`board-zone ${effectivePosition === 'top' ? 'zone-top' : 'zone-bottom'} opponent-zone seat-strip${stripTargeted ? ' target-zone' : ''}`}
        data-player-id={player.playerId}
        data-player-name={player.name}
        data-role={effectivePosition === 'top' ? 'opponent' : 'player'}
        data-seat-mode="status"
        onClick={onStripClick}
        style={{ '--seat': seatColor } as React.CSSProperties}
      >
        {pulseTick > 0 && <span key={pulseTick} className="seat-strip-pulse" aria-hidden="true" />}
        {statusRow}
        <div className="seat-strip-counts" data-testid="seat-strip-counts">
          <span className="resource-chip hand-chip" data-testid="strip-hand-count" title={t('game', 'hand')}>
            <span className="chip-icon"><Icon name="hand" size={12} /></span>
            <span className="chip-count">{player.handCount ?? 0}</span>
          </span>
          <ResourceBar
            player={player}
            side={statusSide}
            compact
            stats
            onCardHover={onCardHover}
            targetIds={targetIds}
            targetZone={targetZone}
            targetZones={targetZones}
            onTargetClick={onCardClick}
          />
        </div>
      </div>
    )
  }


  const landSlots = landGroups.length + landSolos.length
  const otherSlots = tokenGroups.length + otherSolos.length

  const pileCorner = pileCards ? (
    <div
      ref={setPileCornerEl}
      className="bz-pile-corner"
      data-testid="pile-corner"
      style={{ '--pile-card-w': 'calc(var(--card-w) * 0.45)' } as React.CSSProperties}
    >
      <ResourceBar
        player={player}
        side={statusSide}
        pileCards
        crossZonePlayables={effectiveControlled ? crossZonePlayables : undefined}
        onPlayCrossZone={effectiveControlled ? onPlayCrossZone : undefined}
        onCardHover={onCardHover}
        targetIds={targetIds}
        targetZone={targetZone}
        targetZones={targetZones}
        onTargetClick={onCardClick}
      />
    </div>
  ) : null

  const permanentsRow = (
    <div
      key="permanents-row"
      ref={setPermanentsRowEl}
      className={`bz-row bz-permanents-row oz-permanents-row pz-permanents-row${pileCornerReach ? ' pile-corner-reach' : ''}`}
    >
      {kindColumns ? (
        <>
          {landSlots > 0 && (
            <div
              ref={setLandsBand}
              className="bz-band oz-band pz-band permanents-band bz-lands-band"
              data-testid="lands-band"
            >
              {landGroups.map((group) => renderStackGroup(group, false))}
              {landSolos.map(([id, perm]) => renderCardItem(id, perm, false))}
            </div>
          )}
          {otherSlots > 0 && (
            <div
              ref={setOthersBand}
              className="bz-band oz-band pz-band bz-others-band"
              data-testid="others-band"
            >
              {tokenGroups.map((group) => renderStackGroup(group, false))}
              {otherSolos.map(([id, perm]) => renderCardItem(id, perm, false))}
            </div>
          )}
        </>
      ) : (
        <div ref={setPermanentsBand} className="bz-band oz-band pz-band permanents-band full-width">
          {landGroups.map((group) => renderStackGroup(group, false))}
          {tokenGroups.map((group) => renderStackGroup(group, false))}
          {landSolos.map(([id, perm]) => renderCardItem(id, perm, false))}
          {otherSolos.map(([id, perm]) => renderCardItem(id, perm, false))}
        </div>
      )}
    </div>
  )

  const creaturesRow = (
    <div
      key="creatures-row"
      ref={setCreaturesRowEl}
      className="bz-row bz-creatures-row oz-creatures-row pz-creatures-row"
    >
      {showCommandZone && !arenaBottom && !oppCommanderInRow && (
        <div ref={setCommanderEl} className="bz-commander oz-commander pz-commander">
          {commandZone}
        </div>
      )}
      <div
        ref={setCreaturesBand}
        className={`bz-band oz-band pz-band creatures-band${kindColumns && marqueeEntries.length > 0 ? ' bz-split-band' : ''}${!hasCommander && marqueeEntries.length === 0 ? ' full-width' : ''}`}
      >
        {creatureTokenGroups.map((group) => renderStackGroup(group, true))}
        {creatureSolos.map(([id, perm], i) => renderCardItem(id, perm, true, false, combatSlotClass(id, i)))}
      </div>
      {marqueeEntries.length > 0 && kindColumns && (
        <div
          ref={setMarqueeEl}
          className="bz-band oz-band pz-band bz-marquee-band"
          data-testid="marquee-band"
          style={{ '--marquee-slots': marqueeEntries.length } as React.CSSProperties}
        >
          {marqueeEntries.map(([id, perm]) => renderCardItem(id, perm, false))}
        </div>
      )}
      {marqueeEntries.length > 0 && !kindColumns && (
        <div ref={setMarqueeEl} className="bz-marquee oz-marquee pz-marquee">
          {marqueeEntries.map(([id, perm]) => renderCardItem(id, perm, false))}
        </div>
      )}
    </div>
  )

  const cardItem = (id: string, perm: PermanentView, gapBefore = 0): ItemKind => ({
    kind: 'card',
    tapped: isTappedPerm(id, perm),
    ...(liesDown(perm) ? { sideways: true } : null),
    attachments: (perm.attachments ?? []).filter((attId) => battlefield[attId]).length,
    mutateParts: perm.mutated ? Object.entries(perm.mutateView?.cards ?? {}).filter(([partId, part]) => part && partId !== id).length : 0,
    ...(gapBefore ? { gapBefore } : null),
  })
  const pileItem = (group: StackGroup): ItemKind => ({
    kind: 'pile',
    pile: group.kind === 'land' ? 'land' : 'token',
    count: group.items.length,
    tapped: group.items.filter(([id, perm]) => isTappedPerm(id, perm)).length,
    ...(mostPicked(group) > 0 ? { picks: mostPicked(group) } : null),
  })
  const permanentsBands: BandRegistration[] = kindColumns
    ? [
        ...(landsBandEl ? [{ id: 'lands', el: landsBandEl, items: [...landGroups.map(pileItem), ...landSolos.map(([id, perm]) => cardItem(id, perm))], evenLines: true }] : []),
        ...(othersBandEl ? [{ id: 'others', el: othersBandEl, items: [...tokenGroups.map(pileItem), ...otherSolos.map(([id, perm]) => cardItem(id, perm))], evenLines: true }] : []),
      ]
    : permanentsBandEl
      ? [{ id: 'permanents', el: permanentsBandEl, items: [...landGroups.map(pileItem), ...tokenGroups.map(pileItem), ...landSolos.map(([id, perm]) => cardItem(id, perm)), ...otherSolos.map(([id, perm]) => cardItem(id, perm))], evenLines: true }]
      : []
  const creaturesBands: BandRegistration[] = []
  if (showCommandZone && commanderEl) {
    creaturesBands.push({
      id: 'commander',
      el: commanderEl,
      items: [{ kind: 'commander', commanders: commanderCount(player), compactPod }],
      maxLines: 1,
    })
  }
  if (creaturesBandEl) {
    creaturesBands.push({
      id: 'creatures',
      el: creaturesBandEl,
      items: [
        ...creatureTokenGroups.map(pileItem),
        ...creatureSolos.map(([id, perm], i) => cardItem(id, perm, combatSlotClass(id, i).includes('combat-column-start') && i > 0 ? COMBAT_COLUMN_GAP : 0)),
      ],
      evenLines: true,
      ...(arenaBottom ? { preferOneLine: true } : null),
    })
  }
  if (marqueeEl && marqueeEntries.length > 0) {
    creaturesBands.push({
      id: 'marquee',
      el: marqueeEl,
      items: marqueeEntries.map(([id, perm]) => cardItem(id, perm)),
      minWidthCards: 1,
      maxWidthNeed: true,
      ...(arenaBottom ? { fixedLines: marqueeEntries.length === 1 ? 1 : 2, extraHeight: arenaPermSpan } : null),
    })
  }
  const layoutSeat: SeatRegistration | null = zoneEl && creaturesRowEl && permanentsRowEl && !statusOnly
    ? {
        seat: zoneEl,
        creaturesRow: creaturesRowEl,
        permanentsRow: permanentsRowEl,
        own: effectiveControlled,
        compactPod,
        compact: compactCards,
        tilted: tiltedTaps,
        ...(arenaChipEl ? { chip: { el: arenaChipEl, owner: player.playerId, room: (phase) => chipRoom.current?.(phase) ?? false } } : null),
        rows: { creatures: creaturesBands, permanents: permanentsBands },
      }
    : null

  const hasAnyBoardCards = creatures.length > 0 || hasCommander || lands.length > 0 || others.length > 0
  const noCreatures = hasAnyBoardCards && creatures.length === 0 && marqueeEntries.length === 0 && !hasCommander
  const noPermanents = hasAnyBoardCards && lands.length === 0 && others.length === 0

  const zoneClasses = [
    'board-zone',
    isTop ? 'zone-top' : 'zone-bottom',
    effectiveControlled ? 'player-zone' : 'opponent-zone',
    mirrored ? 'mirrored' : '',
    compactPod ? 'compact-pod' : '',
    compactCards ? 'card-style-compact' : '',
    pileCards ? 'has-pile-corner' : '',
    arenaBottom ? 'arena-own' : '',
    tiltedTaps ? 'tap-tilted' : '',
    noCreatures ? 'no-creatures' : '',
    noPermanents ? 'no-permanents' : '',
    !hasAnyBoardCards ? 'zone-empty' : '',
    isDefeated ? 'is-defeated' : '',
    plaques.length > 0 && !plaquesWithChip ? 'has-plaques' : '',
    className,
  ].filter(Boolean).join(' ')

  return (
    <div
      className={zoneClasses}
      ref={zoneRefWithShell}
      data-player-id={player.playerId}
      data-player-name={player.name}
      data-role={isTop ? 'opponent' : 'player'}
      data-turn={isTurnZone || undefined}
      data-priority={(player.hasPriority && !isDefeated) || undefined}
      style={{
        '--seat': seatColor,
        ...(shares.uneven
          ? { gridTemplateRows: isTop ? `auto ${shares.permanentsFr}fr ${shares.creaturesFr}fr` : `${shares.creaturesFr}fr ${shares.permanentsFr}fr auto` }
          : null),
      } as React.CSSProperties}
    >
      <ZonePlaymat player={player} />
      {/* BRD-74: whose turn it is, read on the table itself. */}
      {isTurnZone && !isDefeated && <TurnSweep />}
      {isDefeated && (
        <div className="zone-defeated-overlay">
          <div className="zone-defeated-card">
            <span className="zone-defeated-icon"><Icon name={OUT_ICON[outReason]} size={28} /></span>
            <span className="zone-defeated-title">
              {player.name} {t('game', OUT_STATUS[outReason])}
            </span>
            <span className="zone-defeated-sub">
              {wasDefeated ? t('game', 'life_zero_desc') : t('game', 'player_left_desc')}
            </span>
          </div>
        </div>
      )}

      {isTop ? [statusRow, permanentsRow, creaturesRow] : [creaturesRow, permanentsRow, arenaStatusRow ?? statusRow]}
      {pileCorner}
      {arenaChip}
      {!plaquesWithChip && plaqueColumn('column')}
      <BoardLayoutSeat reg={layoutSeat} />
      {handViewerOpen && (
        <HandViewer
          playerName={player?.name ?? ''}
          known={knownHandEntries}
          unknownCount={unknownHandCount}
          targetIds={targetIds}
          playableIds={playableIds}
          onCardClick={onHandCardClick ?? onCardClick}
          onClose={() => setHandViewerOpen(false)}
        />
      )}
    </div>
  )
}

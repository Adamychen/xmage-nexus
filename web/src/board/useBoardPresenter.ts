import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CardView, GameView, PermanentView, PlayerView } from '../net/types'
import { useSceneBridge } from './sceneBridge'
import type { CrossZonePlayable } from './crossZone'
import { findCardViewInGame, looksLikeBattlefieldPermanent } from './boardShared'
import { useStore, useSettings, isBlockingModal, setManaPreview } from '../state/store'
import { smartPaymentPreview } from '../game/smartManaPayment'
import type { TargetZoneKind } from './targetZones'

export interface HoverOptions {
  /** The hover comes from the own hand (HandBar): the card grows in place,
   *  so no floating preview is shown. */
  fromHand?: boolean
  /** HND-7: in the row the card does not grow, so it is read in the floating preview. */
  preview?: boolean
}

export interface BoardPresenterArgs {
  game: GameView | null
  targetIds?: string[]
  chosenTargetIds?: string[]
  targetZone?: TargetZoneKind | null
  playableIds?: string[]
  combatSelectable?: string[]
  combatMode?: 'attack' | 'block' | null
  combatChosen?: string[]
  crossZonePlayables?: CrossZonePlayable[]
  onTargetClick?: (id: string) => void
  onPlayableClick?: (id: string) => void
  onCombatClick?: (id: string) => void
  onCardHover?: (card: CardView | null) => void
}

export interface BoardPresenter {
  boardRef: React.RefObject<HTMLDivElement | null>
  floatingCard: CardView | PermanentView | null
  anchorRect: DOMRect | null
  /** Salida en curso: el preview vuelve sobre la carta antes de desmontar. */
  previewLeaving: boolean
  handleCardHover: (card: CardView | PermanentView | null, rect?: DOMRect, opts?: HoverOptions) => void
  /** Dispatcher de clicks de zona con la prioridad combat → target → playable,
   *  idéntica en los tres modos de tablero. */
  handleCardClick: (id: string) => void
  targetIdSet: Set<string>
  playableIdSet: Set<string>
}

/** Espera antes de desmontar el preview al abandonar el hover: cubre la
 *  transición inversa (0.18s) con margen. */
export const PREVIEW_LEAVE_MS = 200

/** Elemento bajo el puntero cuyo rect coincide con el del hover (el
 *  `currentTarget` del mouseenter); null si el hover no vino del ratón. */
export function hoverAnchorFor(rect: DOMRect): Element | null {
  if (typeof document === 'undefined') return null
  const hovered = Array.from(document.querySelectorAll(':hover'))
  for (let i = hovered.length - 1; i >= 0; i--) {
    const r = hovered[i].getBoundingClientRect()
    if (r.x === rect.x && r.y === rect.y && r.width === rect.width && r.height === rect.height) return hovered[i]
  }
  return null
}

/** El ancla ya no está bajo el puntero: se desmontó/reemplazó (el navegador no
 *  emite mouseleave sobre nodos desconectados) o el puntero salió de ella. */
export function hoverAnchorLost(anchor: Element): boolean {
  return !anchor.isConnected || !anchor.matches(':hover')
}

/** Lógica común a los tres layouts de tablero (GameBoard/TwoHeaded/Arena):
 *  hover con preview flotante, dispatcher de clicks, sets memoizados y el
 *  puente de escena/transiciones. Evita que los modos diverjan. */
export function useBoardPresenter(args: BoardPresenterArgs): BoardPresenter {
  const {
    game,
    targetIds = [],
    chosenTargetIds = [],
    targetZone = null,
    playableIds = [],
    combatSelectable = [],
    combatMode = null,
    combatChosen = [],
    crossZonePlayables = [],
    onTargetClick,
    onPlayableClick,
    onCombatClick,
    onCardHover,
  } = args

  const boardRef = useRef<HTMLDivElement>(null)
  const [floatingCard, setFloatingCard] = useState<CardView | PermanentView | null>(null)
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  const [previewLeaving, setPreviewLeaving] = useState(false)
  const hoverTimeoutRef = useRef<number | null>(null)
  const hoverAnchorRef = useRef<Element | null>(null)

  const modalOpen = useStore(isBlockingModal)

  /** MNA-15: the own card under the pointer, by id: a new view brings a new card object. */
  const [hoveredHandId, setHoveredHandId] = useState<string | null>(null)
  const smartPayment = useSettings().manaPayment.smart
  useEffect(() => {
    setManaPreview(smartPayment && game && hoveredHandId && !modalOpen ? smartPaymentPreview(game, hoveredHandId) : [])
  }, [smartPayment, game, hoveredHandId, modalOpen])
  useEffect(() => () => setManaPreview([]), [])

  useEffect(() => {
    if (modalOpen) {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current)
        hoverTimeoutRef.current = null
      }
      setFloatingCard(null)
      setAnchorRect(null)
      setPreviewLeaving(false)
    }
  }, [modalOpen])

  const handleCardHover = useCallback(
    (card: CardView | PermanentView | null, rect?: DOMRect, opts?: HoverOptions) => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current)
        hoverTimeoutRef.current = null
      }
      setHoveredHandId((opts?.fromHand && card?.id) || null)

      if (modalOpen) {
        setFloatingCard(null)
        setAnchorRect(null)
        setPreviewLeaving(false)
        return
      }

      if (card && rect && opts?.fromHand && !opts.preview) {
        hoverAnchorRef.current = null
        setFloatingCard(null)
        setAnchorRect(null)
        setPreviewLeaving(false)
        onCardHover?.(card as CardView | null)
      } else if (card && rect) {
        hoverAnchorRef.current = hoverAnchorFor(rect)
        setPreviewLeaving(false)
        setFloatingCard(card)
        setAnchorRect(rect)
        onCardHover?.(card as CardView | null)
      } else {
        hoverAnchorRef.current = null
        setPreviewLeaving(true)
        hoverTimeoutRef.current = window.setTimeout(() => {
          setFloatingCard(null)
          setAnchorRect(null)
          setPreviewLeaving(false)
          onCardHover?.(null)
        }, PREVIEW_LEAVE_MS)
      }
    },
    [onCardHover, modalOpen]
  )

  /** Red de seguridad del mouseleave: si el slot con hover se re-renderiza en
   *  otro nodo bajo el puntero, el leave nunca llega y el preview queda pegado.
   *  Cualquier mouseover posterior comprueba que el ancla siga bajo el puntero. */
  useEffect(() => {
    if (!floatingCard || previewLeaving) return
    const onOver = () => {
      const anchor = hoverAnchorRef.current
      if (anchor && hoverAnchorLost(anchor)) handleCardHover(null)
    }
    document.addEventListener('mouseover', onOver, true)
    return () => document.removeEventListener('mouseover', onOver, true)
  }, [floatingCard, previewLeaving, handleCardHover])

  const targetIdSet = useMemo(() => new Set(targetIds), [targetIds])
  const playableIdSet = useMemo(() => new Set(playableIds), [playableIds])

  // Pago de maná (GAME_PLAY_MANA): el servidor no siempre puebla
  // `canPlayObjects` en esta ventana (visto con costes para atacar tipo
  // Propaganda — canPlayObjects llega vacío aunque haya Treasure/tierras sin
  // girar disponibles), así que `playableIds` puede quedar vacío. El cliente
  // oficial (Mage.Client CardPanel.mouseClicked) no gatea el click en
  // isPlayable: siempre reenvía el UUID y deja que el servidor lo acepte o
  // rechace. Replicamos eso solo durante el pago de maná: cualquier permanente
  // clicado se manda igual, evitando que el pago quede sin fuentes clicables.
  const manaFeedbackActive = useStore((s) => s.feedback?.mode === 'mana')

  /** El preview grande también puede quedar huérfano: si la carta con hover
   *  sale del juego (criatura destruida, token que fizzle, mulligan...) su
   *  slot se desmonta sin mouseLeave y el preview persiste pegado al rect
   *  viejo. Se valida contra el GameView actual: battlefield-shaped que ya no
   *  está en campo → clear (murió/revoteó); id inexistente → clear; si sigue,
   *  se refresca la vista (P/T/contadores al día). Cards sin id (fixtures) no
   *  se tocan: no se puede rastrear y limpiarlas rompería hovers legítimos. */
  useEffect(() => {
    if (!floatingCard) return
    const id = floatingCard.id
    if (id == null) return

    const clear = () => {
      if (hoverTimeoutRef.current) {
        clearTimeout(hoverTimeoutRef.current)
        hoverTimeoutRef.current = null
      }
      setFloatingCard(null)
      setAnchorRect(null)
      setPreviewLeaving(false)
      onCardHover?.(null)
    }

    if (!game) {
      clear()
      return
    }
    const hit = findCardViewInGame(game, id)
    if (!hit || (looksLikeBattlefieldPermanent(floatingCard) && !hit.inBattlefield)) {
      clear()
      return
    }
    if (hit.view !== floatingCard) setFloatingCard(hit.view)
  }, [game, floatingCard, onCardHover])

  const handleCardClick = useCallback(
    (id: string) => {
      if (combatSelectable.includes(id) || combatChosen.includes(id)) onCombatClick?.(id)
      // TGT-3: the engine takes the chosen ones out of what it offers, and sending one again returns it.
      else if (targetIds.includes(id) || chosenTargetIds.includes(id)) onTargetClick?.(id)
      else if (playableIds.includes(id)) onPlayableClick?.(id)
      else if (manaFeedbackActive) onPlayableClick?.(id)
    },
    [combatSelectable, combatChosen, targetIds, chosenTargetIds, playableIds, manaFeedbackActive, onCombatClick, onTargetClick, onPlayableClick]
  )

  useSceneBridge({
    game,
    playableIds,
    targetIds,
    chosenTargetIds,
    targetZone,
    combatSelectable,
    combatMode,
    combatChosen,
    crossZonePlayables,
  })

  return {
    boardRef,
    floatingCard,
    anchorRect,
    previewLeaving,
    handleCardHover,
    handleCardClick,
    targetIdSet,
    playableIdSet,
  }
}

export interface BoardPlayers {
  allPlayers: PlayerView[]
  me: PlayerView | undefined
  opps: PlayerView[]
  isSpectator: boolean
}

/** Jugadores del tablero. En modo espectador GameBoard deriva pseudo-jugadores
 *  desde `watchedHands` cuando el servidor no envía `players`; pod/arena no. */
export function useBoardPlayers(game: GameView | null, spectatorFallbackFromWatched = false): BoardPlayers {
  return useMemo(() => {
    let allPlayers: PlayerView[] = game?.players ?? []
    if (spectatorFallbackFromWatched && allPlayers.length === 0 && game?.watchedHands) {
      const names = Object.keys(game.watchedHands)
      if (names.length > 0) {
        allPlayers = names.map((name, i) => ({
          playerId: `p-spec-${i}`,
          name,
          life: 20,
          controlled: false,
          handCount: Object.keys(game.watchedHands?.[name] ?? {}).length,
        } as unknown as PlayerView))
      }
    }
    const me = allPlayers.find((p) => p.controlled)
    const opps = allPlayers.filter((p) => !p.controlled)
    return { allPlayers, me, opps, isSpectator: !me }
  }, [game?.players, game?.watchedHands, spectatorFallbackFromWatched])
}

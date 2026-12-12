import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import ManaPoolView from '../game/ManaPoolView'
import { useTranslation } from '../i18n'
import type { PlayerView } from '../net/types'
import OpponentZone from './OpponentZone'
import PlayerZone from './PlayerZone'
import BoardShell, { BoardTopStrip } from './BoardShell'
import { useBoardPresenter, useBoardPlayers } from './useBoardPresenter'
import { opponentRevealedCards } from './revealedCards'
import { isPlayerOut, useOutReason, useSeatStates, useSpectatorBottomHand, useSwitchedHand, type BoardProps } from './boardShared'
import { useBattlefieldPulse } from './seatFocus'
import { panelSeatIds } from './spotlight'
import { pileCornerLift } from './pileCorner'
import { turnOrderSeats } from './TurnOrderRing'
import { EMPTY_TARGET_ZONES } from './targetZones'
import DefeatedSeat from './DefeatedSeat'
import { useHandCommander } from './handCommander'
import { useNarrowScreen } from '../game/useNarrowScreen'
import ScaledCopy, { useLayoutBox } from './ScaledCopy'
import { seatColorVar, seatIndexOf } from './seatColor'
import Icon from '../ui/Icon'
import { normalizeBoardSpotlightPanel, SPOTLIGHT_PANEL_MAX, SPOTLIGHT_PANEL_MIN } from './cardOverlays'
import { setSetting, useSettings } from '../state/store'
import { OUT_ICON, OUT_STATUS } from './outReason'
import { TurnSweep } from './TurnSweep'
import './SpotlightBoard.css'

export interface SpotlightBoardProps extends BoardProps {
  homeId: string
  mainId: string
  onSelectSeat: (playerId: string) => void
}

const PICK_OUT_OF_BOARD = 'button, .pile-card, .resource-chip, .hand-zone, .player-avatar'

function pickedInside(target: EventTarget | null, pickable: ReadonlySet<string>, targetable: ReadonlySet<string>): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest(PICK_OUT_OF_BOARD)) return true
  const card = target.closest<HTMLElement>('[data-card-id]')
  if (card && pickable.has(card.dataset.cardId ?? '')) return true
  const bar = target.closest('.player-info-bar, [data-player-anchor]')
  const owner = bar?.getAttribute('data-player-anchor') ?? bar?.closest('[data-player-id]')?.getAttribute('data-player-id')
  return !!owner && targetable.has(owner)
}

interface CornerAnchor {
  lift: number
  right: number
  bottom: number
}

function useMainCornerAnchor(ref: RefObject<HTMLElement | null>, key: string): CornerAnchor | null {
  const [anchor, setAnchor] = useState<CornerAnchor | null>(null)
  useEffect(() => {
    const main = ref.current
    const zone = main?.querySelector<HTMLElement>('.board-zone')
    const corner = zone?.querySelector<HTMLElement>(':scope > .bz-pile-corner')
    const shell = main?.closest<HTMLElement>('.board-shell')
    if (!main || !zone || !corner || !shell || typeof ResizeObserver === 'undefined') {
      setAnchor(null)
      return
    }
    const hand = shell.querySelector<HTMLElement>('[data-testid="hand-bar"]')
    const ro = new ResizeObserver(() => {
      const box = shell.getBoundingClientRect()
      const scale = shell.offsetWidth > 0 ? box.width / shell.offsetWidth : 1
      if (!(scale > 0)) return
      const zoneBottom = zone.getBoundingClientRect().bottom
      const cornerBox = corner.getBoundingClientRect()
      const cards = Array.from(shell.querySelectorAll<HTMLElement>('[data-testid="hand-bar"] .hand-card-slot'))
        .map((el) => el.getBoundingClientRect())
      const lift = pileCornerLift(zoneBottom, cornerBox, cards)
      const next = {
        lift: Math.round(lift / scale),
        right: Math.round((box.right - cornerBox.left) / scale + 12),
        bottom: Math.round((box.bottom - (zoneBottom - lift)) / scale),
      }
      setAnchor((prev) => (prev && prev.lift === next.lift && prev.right === next.right && prev.bottom === next.bottom ? prev : next))
    })
    ro.observe(shell)
    ro.observe(main)
    ro.observe(zone)
    ro.observe(corner)
    if (hand) ro.observe(hand)
    return () => ro.disconnect()
  }, [ref, key])
  return anchor
}

/** A copy pulses once when a permanent enters or leaves its battlefield (BRD-8). */
function CopyPulse({ player }: { player: PlayerView | undefined }) {
  const tick = useBattlefieldPulse(player, true)
  return tick > 0 ? <span key={tick} className="spotlight-copy-pulse" aria-hidden="true" /> : null
}

/** Left edge of the panel: drag it, or press the arrow keys, to resize the panel (BRD-13). */

/** A copy's name and life at full size above it (BRD-31): a scaled copy is too small to tell whose it is. */
/** MNA-12: whether a pool holds anything worth drawing. */
function poolHasMana(pool: PlayerView['manaPool'] | undefined): boolean {
  if (!pool) return false
  return Object.values(pool).some((v) => typeof v === 'number' && v > 0)
}

function CopyHead({ player, players, active, onSelect }: { player: PlayerView; players: PlayerView[]; active: boolean; onSelect: () => void }) {
  const { t } = useTranslation()
  const lifeLabel = t('board', 'turn_life_label')
  const reason = useOutReason(player)
  const seat = { '--seat': seatColorVar(seatIndexOf(players, player.playerId)) } as CSSProperties
  if (isPlayerOut(player)) {
    // BRD-30: a seat out of the game folds to its head, the player's own included; there is no
    // board left to show, the server having emptied it. Why
    // they left is read for every board the same way (BRD-65).
    const status = t('game', OUT_STATUS[reason])
    return (
      <div
        className="spotlight-copy-head is-out"
        data-testid={`spotlight-head-${player.playerId}`}
        data-out={reason}
        style={seat}
        aria-label={`${player.name} ${status}`}
      >
        <Icon name={OUT_ICON[reason]} size={12} />
        <span className="spotlight-copy-head-name">{player.name}</span>
        <span className="spotlight-copy-head-status">{status}</span>
      </div>
    )
  }
  return (
    <button
      type="button"
      className={`spotlight-copy-head${active ? ' is-active' : ''}`}
      data-testid={`spotlight-head-${player.playerId}`}
      style={seat}
      aria-label={`${player.name} · ${lifeLabel}: ${player.life}`}
      onClick={onSelect}
    >
      {/* BRD-31: in the panel the life leads, the turn badge follows, and the name ends at the
          right edge. The column is narrow and a long name used to push the number off a tidy
          edge, which is why the life goes first. */}
      <span className="spotlight-copy-head-life" title={lifeLabel}>
        <Icon name="heart" size={12} />
        {player.life}
      </span>
      {active && <span className="spotlight-copy-head-turn">{t('board', 'turn_active_badge')}</span>}
      <span className="spotlight-copy-head-name">{player.name}</span>
    </button>
  )
}

/** BRD-6: the place a seat keeps in the panel while its board is the one drawn at full size. */
function MainSeatMark() {
  const { t } = useTranslation()
  return (
    <div className="spotlight-copy-slot is-main-slot" role="img" aria-label={t('board', 'spotlight_seat_in_main')}>
      <Icon name="eye" size={22} />
    </div>
  )
}

function PanelHandle({ percent }: { percent: number }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const scheduled = useRef(false)
  const pending = useRef<number | null>(null)

  const apply = (value: number) => setSetting('boardSpotlightPanel', normalizeBoardSpotlightPanel(value))
  const flush = () => {
    scheduled.current = false
    if (pending.current === null) return
    apply(pending.current)
    pending.current = null
  }
  const schedule = (value: number) => {
    pending.current = value
    if (scheduled.current) return
    scheduled.current = true
    requestAnimationFrame(flush)
  }
  const percentAt = (clientX: number): number | null => {
    const body = ref.current?.closest('.spotlight-body')
    const rect = body?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return null
    // BRD-6/BRD-13: the panel grows rightwards from the left edge, so the pointer's distance from
    // that edge is the width it is asking for.
    return ((clientX - rect.left) / rect.width) * 100
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    dragging.current = true
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    const value = percentAt(e.clientX)
    if (value !== null) schedule(value)
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return
    dragging.current = false
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    const value = percentAt(e.clientX)
    if (value !== null) pending.current = value
    flush()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    apply(percent + (e.key === 'ArrowRight' ? 1 : -1))
  }

  return (
    <div
      ref={ref}
      className="spotlight-panel-handle"
      data-testid="spotlight-panel-handle"
      role="separator"
      aria-orientation="vertical"
      aria-label={t('board', 'spotlight_panel_resize')}
      aria-valuemin={SPOTLIGHT_PANEL_MIN}
      aria-valuemax={SPOTLIGHT_PANEL_MAX}
      aria-valuenow={percent}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    />
  )
}

/** Layout "main board" (BRD-6): one board at full size, every other seat as a
 *  scaled copy of the whole board in a side panel. */
export default function SpotlightBoard({
  game,
  homeId,
  mainId,
  onSelectSeat,
  targetIds = [],
  chosenTargetIds = [],
  onTargetClick,
  targetZone = null,
  targetZones = EMPTY_TARGET_ZONES,
  playableIds = [],
  onPlayableClick,
  onCardHover,
  combatSelectable = [],
  combatMode = null,
  combatChosen = [],
  onCombatClick,
  attackingIds = [],
  blockingIds = [],
  crossZonePlayables = [],
  onPlayCrossZone,
}: SpotlightBoardProps) {
  const { isSpectator } = useBoardPlayers(game, true)
  const presenter = useBoardPresenter({
    game,
    targetIds,
    chosenTargetIds,
    targetZone,
    playableIds,
    combatSelectable,
    combatMode,
    combatChosen,
    crossZonePlayables,
    onTargetClick,
    onPlayableClick,
    onCombatClick,
    onCardHover,
  })
  const { handleCardHover, handleCardClick, targetIdSet, playableIdSet } = presenter
  const ownSeat = game?.players?.find((p) => p.controlled)
  const narrow = useNarrowScreen()
  const handCommander = useHandCommander(ownSeat, !narrow && !isSpectator && !!ownSeat, game?.myHelperEmblems)
  const switchedHand = useSwitchedHand(game)
  const { seatState, toggleSeat } = useSeatStates()
  const { boardSpotlightPanel: panelPercent } = useSettings()

  const players = useMemo(() => game?.players ?? [], [game?.players])
  const playerById = useMemo(() => new Map(players.map((p) => [p.playerId, p])), [players])
  const order = useMemo(
    () => panelSeatIds(turnOrderSeats(players).map((p) => p.playerId), homeId),
    [players, homeId],
  )
  const pickable = useMemo(
    () => new Set([...targetIdSet, ...playableIdSet, ...combatSelectable, ...combatChosen]),
    [targetIdSet, playableIdSet, combatSelectable, combatChosen],
  )

  const mainRef = useRef<HTMLDivElement>(null)
  const mainBox = useLayoutBox(mainRef)
  const mainPlayer = playerById.get(mainId)
  const mainIsOwn = mainPlayer?.controlled === true
  const mainHand = useSpectatorBottomHand(game, isSpectator, mainPlayer)
  const cornerAnchor = useMainCornerAnchor(mainRef, `${mainId}:${mainIsOwn}`)
  // A copy spans the panel's width at the main area's proportions (BRD-6); the panel scrolls when they do not fit.
  const copyRatio = mainBox.w > 0 && mainBox.h > 0 ? (mainBox.w / mainBox.h).toFixed(4) : null

  const copyTargeted = (id: string): boolean => {
    const player = playerById.get(id)
    if (!player) return false
    return targetIdSet.has(id) || Object.keys(player.battlefield ?? {}).some((cardId) => targetIdSet.has(cardId))
  }

  // BRD-8: while the prompt asks for this player, the copy and its head pick them instead of swapping.
  const pickOrSwap = (id: string) => {
    if (targetIdSet.has(id) && onTargetClick) onTargetClick(id)
    else onSelectSeat(id)
  }

  const seatBoard = (id: string) => {
    const player: PlayerView | undefined = playerById.get(id)
    if (!player) return null
    if (player.controlled) {
      return (
        <div className="spotlight-seat">
          <PlayerZone
            player={player}
            pileCards
            hand={game?.myHand ?? {}}
            onCardClick={handleCardClick}
            onHandCardClick={onPlayableClick}
            onCardHover={handleCardHover}
            targetIds={targetIdSet}
            targetZone={targetZone}
            targetZones={targetZones}
            playableIds={playableIdSet}
            combatSelectable={combatSelectable}
            combatMode={combatMode}
            combatChosen={combatChosen}
            attackingIds={attackingIds}
            blockingIds={blockingIds}
            crossZonePlayables={crossZonePlayables}
            onPlayCrossZone={onPlayCrossZone}
            helperEmblems={game?.myHelperEmblems}
            showHand={false}
            kindColumns
            arenaOwn={!narrow}
          />
        </div>
      )
    }
    const state = seatState(player)
    if (isSpectator && id === mainId) {
      return (
        <div className="spotlight-seat">
          {state !== 'alive' && (
            <DefeatedSeat player={player} open={state === 'open'} onToggle={() => toggleSeat(player.playerId)} />
          )}
          <PlayerZone
            player={player}
            pileCards
            hand={mainHand}
            onCardClick={handleCardClick}
            onCardHover={handleCardHover}
            targetIds={targetIdSet}
            targetZone={targetZone}
            targetZones={targetZones}
            playableIds={playableIdSet}
            combatSelectable={combatSelectable}
            combatMode={combatMode}
            combatChosen={combatChosen}
            attackingIds={attackingIds}
            blockingIds={blockingIds}
            kindColumns
            arenaOwn={!narrow}
          />
        </div>
      )
    }
    return (
      <div className="spotlight-seat">
        {state !== 'alive' && (
          <DefeatedSeat player={player} open={state === 'open'} onToggle={() => toggleSeat(player.playerId)} />
        )}
        {state !== 'collapsed' && (
          <OpponentZone
            player={player}
            pileCards
            onCardClick={handleCardClick}
            onCardHover={handleCardHover}
            targetIds={targetIdSet}
            targetZone={targetZone}
            targetZones={targetZones}
            revealedCards={opponentRevealedCards(game, player)}
            stackHand
            arenaOwn={!narrow}
            playableIds={playableIdSet}
            combatSelectable={combatSelectable}
            combatMode={combatMode}
            combatChosen={combatChosen}
            attackingIds={attackingIds}
            blockingIds={blockingIds}
            mirrored
            kindColumns
          />
        )}
      </div>
    )
  }

  return (
    <BoardShell
      className="arena-board spotlight-board"
      testId="spotlight-board"
      layout="spotlight"
      style={{
        ...(cornerAnchor ? {
          '--spot-corner-lift': `${cornerAnchor.lift}px`,
          '--spot-switch-right': `${cornerAnchor.right}px`,
          '--spot-switch-bottom': `${cornerAnchor.bottom}px`,
        } : null),
      } as CSSProperties}
      presenter={presenter}
      handBar={!isSpectator ? {
        cards: switchedHand ?? game?.myHand ?? {},
        onCardClick: onPlayableClick,
        onHover: (card, rect) => handleCardHover(card, rect, { fromHand: true }),
        playableIds: playableIdSet,
        targetIds: targetIdSet,
        trailing: handCommander,
        onTrailingClick: handleCardClick,
      } : null}
    >
      <BoardTopStrip />
      <div className="spotlight-body">
        {/* BRD-6: the panel sits on the left edge, where it leaves the stack, which rises on the
            right, the whole side of the board it needs. */}
        <div
          className={`spotlight-panel${copyRatio ? ' has-copy-ratio' : ''}`}
          data-testid="spotlight-panel"
          style={{ '--spotlight-panel-w': `${panelPercent}%`, ...(copyRatio ? { '--copy-ratio': copyRatio } : null) } as CSSProperties}
        >
          <PanelHandle percent={panelPercent} />
          <div className="spotlight-panel-list" data-testid="spotlight-panel-list">
            {order.map((id) => {
              const player = playerById.get(id)
              if (player && isPlayerOut(player) && id !== mainId) {
                // BRD-30: out of the game, own seat included. It stays ahead of nothing but the
                // main area: with every seat out the home seat still holds it (BRD-57), and a
                // board drawn at full size keeps its mark in the panel.
                return (
                  <div key={id} className="spotlight-copy-item is-out" data-seat-id={id}>
                    <CopyHead player={player} players={players} active={false} onSelect={() => {}} />
                  </div>
                )
              }
              if (id === mainId) {
                // BRD-6: the seat already drawn at full size keeps its place in the panel, with the
                // mark that says where it is instead of a second copy of the same board.
                return (
                  <div
                    key={id}
                    className="spotlight-copy-item is-main"
                    data-seat-id={id}
                    data-testid={`spotlight-main-seat-${id}`}
                    style={{ '--seat': seatColorVar(seatIndexOf(players, id)) } as CSSProperties}
                  >
                    {player && (
                      <CopyHead player={player} players={players} active={game?.activePlayerId === id} onSelect={() => {}} />
                    )}
                    <MainSeatMark />
                  </div>
                )
              }
              return (
                <div key={id} className="spotlight-copy-item" data-seat-id={id}>
                  {/* BRD-74: in the panel the frame goes round the cell, so it closes over the life
                      and the name instead of starting under them. */}
                  {game?.activePlayerId === id && <TurnSweep />}
                  {player && (
                    <CopyHead player={player} players={players} active={game?.activePlayerId === id} onSelect={() => pickOrSwap(id)} />
                  )}
                  <ScaledCopy
                    className={`spotlight-copy-slot${copyTargeted(id) ? ' target-zone' : ''}`}
                    testId={`spotlight-copy-${id}`}
                    playerId={id}
                    refWidth={mainBox.w}
                    refHeight={mainBox.h}
                    onClick={(e) => {
                      if (!pickedInside(e.target, pickable, targetIdSet)) pickOrSwap(id)
                    }}
                    overlay={
                      <>
                        <CopyPulse player={player} />
                        {player && poolHasMana(player.manaPool) && (
                          <span className="spotlight-copy-pool" data-testid={`spotlight-pool-${id}`}>
                            <ManaPoolView pool={player.manaPool} size={14} />
                          </span>
                        )}
                      </>
                    }
                  >
                    {seatBoard(id)}
                  </ScaledCopy>
                </div>
              )
            })}
          </div>
        </div>
        <div className="spotlight-main" data-testid="spotlight-main" data-main-seat={mainId} ref={mainRef}>
          {seatBoard(mainId)}
        </div>
      </div>
    </BoardShell>
  )
}


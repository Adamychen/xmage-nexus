import { useSyncExternalStore } from 'react'
import type { GameView } from '../net/types'
import { soundManager } from '../audio/soundManager'
import { fxDuration, fxEnabled, fxMotionAllowed } from './fx'
import { seatColorVar, seatIndexOf } from './seatColor'

/** From the toss to the turn banner (FX-10), which starts as the coin leaves. */
export const COIN_FLIP_MS = 1400
/** When it lands, as a share of `COIN_FLIP_MS`. */
export const COIN_LANDING = 0.58
/** How long it takes to leave, under the first frames of the turn banner. */
export const COIN_EXIT_MS = 140

export interface CoinSide {
  name: string
  color: string
}

export interface CoinFlipFx extends CoinSide {
  id: number
  /** The viewer is the one who plays first. */
  mine: boolean
  /** The player on the back, in a game of two: with more, no single player stands for the rest. */
  other: CoinSide | null
  spin: boolean
  duration: number
}

let state: CoinFlipFx | null = null
let counter = 0
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
/** Game ids whose coin already ran or was skipped. */
const flipped = new Set<string>()

function notify() {
  listeners.forEach((fn) => fn())
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

function getSnapshot(): CoinFlipFx | null {
  return state
}

export function useCoinFlipFx(): CoinFlipFx | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

export function clearCoinFlipFx(): void {
  clearTimeout(timer)
  state = null
  notify()
}

/** Shows the coin for `name` and plays the toss. Returns its duration, or 0 when effects are off. */
export function startCoinFlip(name: string, color: string, sides: { mine?: boolean; other?: CoinSide | null } = {}): number {
  if (!fxEnabled()) return 0
  const duration = fxDuration(COIN_FLIP_MS)
  const id = ++counter
  soundManager.play('coin_flip', 'game')
  state = { id, name, color, mine: sides.mine ?? false, other: sides.other ?? null, spin: fxMotionAllowed(), duration }
  notify()
  clearTimeout(timer)
  timer = setTimeout(() => {
    if (state?.id !== id) return
    state = null
    notify()
  }, duration + fxDuration(COIN_EXIT_MS) + 20)
  return duration
}

/**
 * Called on every game view. Runs the coin once per game, on the first view with turn >= 1 and a
 * phase and step set (the mulligan views have both null). The winner is the active player at that
 * view: the server does not send the real flip, so the coin is cosmetic. Returns the coin duration
 * when it starts for this view (so the turn banner can wait for it), else 0.
 */
export function observeCoinFlip(game: GameView | null, gameId: string | null): number {
  if (!game || !gameId || flipped.has(gameId)) return 0
  if (game.turn !== 1 || game.phase == null || game.step == null) return 0
  flipped.add(gameId)
  const players = game.players ?? []
  const first = players.find((p) => p.playerId === game.activePlayerId) ?? players.find((p) => p.isActive)
  const name = first?.name ?? game.activePlayerName ?? ''
  if (!name) return 0
  const rival = players.length === 2 ? players.find((p) => p !== first) : undefined
  return startCoinFlip(name, seatColorVar(seatIndexOf(players, first?.playerId)), {
    mine: first?.controlled === true,
    other: rival ? { name: rival.name ?? '', color: seatColorVar(seatIndexOf(players, rival.playerId)) } : null,
  })
}

/** Lets the same game run its coin again (the gallery replays it). */
export function forgetCoinFlip(gameId: string): void {
  flipped.delete(gameId)
}

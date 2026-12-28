import { useSyncExternalStore } from 'react'
import { fxMotionDuration } from './fx'

export type FeedbackTone = 'bad' | 'good' | 'mixed' | 'poison' | 'energy'

export interface FloaterFx {
  id: number
  text: string
  x: number
  y: number
  tone: FeedbackTone
  duration: number
  /** Drawn on a dark pill, readable over card art. */
  boxed?: boolean
  /** `x` is its left end and not its middle: it reads beside its anchor instead of over it. */
  beside?: boolean
}

export interface BannerFx {
  id: number
  text: string
  sub?: string
  /** FX-10: the turn is the viewer's own, which is what the banner is drawn in gold for. */
  own?: boolean
  duration: number
}

export interface FeedbackFxState {
  floaters: FloaterFx[]
  banner: BannerFx | null
}

let state: FeedbackFxState = { floaters: [], banner: null }
let counter = 0
const listeners = new Set<() => void>()
const lastSpawnAt = new Map<string, number>()

const BESIDE_GAP = 8

function notify() {
  listeners.forEach((fn) => fn())
}

function getSnapshot(): FeedbackFxState {
  return state
}

export function subscribeFeedback(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function getFeedbackFxState(): FeedbackFxState {
  return state
}

export function useFeedbackFx(): FeedbackFxState {
  return useSyncExternalStore(subscribeFeedback, getSnapshot, getSnapshot)
}

export function clearFeedbackFx() {
  lastSpawnAt.clear()
  state = { floaters: [], banner: null }
  notify()
}

const MIN_INTERVAL_MS = 180
const MAX_FLOATERS = 14

/** BRD-78: a name that floats beside a plaque, which stands at the edge of the window and under the chip. */
export function spawnPlaqueLabel(dedupeKey: string, plaque: DOMRect, text: string, tone: FeedbackTone): void {
  spawnFloater(dedupeKey, plaque, text, tone, true, true)
}

/** Número flotante (daño/vida/veneno) sobre el rect de un elemento. Con
 *  throttle por clave para no amontonar números en actualizaciones rápidas. */
export function spawnFloater(
  dedupeKey: string,
  rect: DOMRect | null,
  text: string,
  tone: FeedbackTone,
  boxed = false,
  beside = false
): void {
  const duration = fxMotionDuration(1150)
  if (!duration || !rect || rect.width <= 0 || rect.height <= 0) return
  const now = Date.now()
  if (now - (lastSpawnAt.get(dedupeKey) ?? 0) < MIN_INTERVAL_MS) return
  lastSpawnAt.set(dedupeKey, now)

  const item: FloaterFx = {
    id: ++counter,
    text,
    x: beside ? rect.right + BESIDE_GAP : rect.left + rect.width / 2,
    y: rect.top + rect.height * (beside ? 0.75 : 0.18),
    tone,
    duration,
    ...(boxed ? { boxed } : null),
    ...(beside ? { beside } : null),
  }
  state = { ...state, floaters: [...state.floaters, item].slice(-MAX_FLOATERS) }
  notify()
  setTimeout(() => {
    state = { ...state, floaters: state.floaters.filter((f) => f.id !== item.id) }
    notify()
  }, duration + 60)
}

/**
 * FX-10: a dialog has taken the screen, so the board behind it is not being read. The banner is an
 * announcement over the board and nothing else, so it is dropped rather than queued: it would
 * otherwise fire on closing the dialog, naming a turn that had already moved on.
 */
export function boardIsCovered(): boolean {
  if (typeof document === 'undefined') return false
  return document.querySelector('[aria-modal="true"], [role="dialog"]') != null
}

/** Banner centrado (anuncio de turno) con auto-cierre. */
export function announceBanner(text: string, sub?: string, opts: { own?: boolean } = {}): void {
  const duration = fxMotionDuration(1900)
  if (!duration) return
  if (boardIsCovered()) return
  const item: BannerFx = { id: ++counter, text, sub, ...(opts.own ? { own: true } : null), duration }
  state = { ...state, banner: item }
  notify()
  setTimeout(() => {
    if (state.banner?.id === item.id) {
      state = { ...state, banner: null }
      notify()
    }
  }, duration)
}

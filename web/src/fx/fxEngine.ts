import gsap from 'gsap'
import { Flip } from 'gsap/Flip'
import { MotionPathPlugin } from 'gsap/MotionPathPlugin'
import { fxEnabled, fxMotionAllowed, getFxPrefs, onFxRootApplied, prefersReducedMotion } from '../board/fx'

gsap.registerPlugin(Flip, MotionPathPlugin)

export { gsap, Flip, MotionPathPlugin }

/** Arena-inspired easing presets: snappy anticipation, weighty impact, clean settle. */
export const ARENA_EASE = {
  /** Fast launch, crisp deceleration (draw, hover, UI reveal). */
  snapOut: 'power3.out',
  /** Heavy drop onto the table (land/permanent slam). */
  slamIn: 'power4.in',
  /** Punchy pop-in with subtle overshoot (token materialization, badges). */
  pop: 'back.out(1.7)',
  /** Elastic recoil after a combat strike. */
  recoil: 'power2.out',
  /** Smooth curved travel (cast to stack, bounce, reattach). */
  arc: 'power2.inOut',
  /** Combat lunge: brief pull-back then violent strike forward. */
  lunge: 'back.in(2.2)',
} as const

let currentContext: gsap.Context | null = null
const activeTimelines = new Set<gsap.core.Timeline>()
const resetListeners = new Set<() => void>()

export function onFxReset(listener: () => void): () => void {
  resetListeners.add(listener)
  return () => resetListeners.delete(listener)
}

/** Syncs GSAP's global timeline timeScale with the player's animationSpeed preference. */
export function syncFxClock(): void {
  const { enabled, speed } = getFxPrefs()
  gsap.globalTimeline.timeScale(enabled ? speed : 100)
}

onFxRootApplied(syncFxClock)

/** Returns (or lazily creates) the active game-scoped GSAP context. */
export function getFxContext(): gsap.Context {
  if (!currentContext) {
    currentContext = gsap.context(() => {})
  }
  return currentContext
}

/** Atomically kills and reverts every active GSAP animation and notifies VFX listeners. */
export function resetFxContext(): void {
  activeTimelines.forEach((tl) => tl.kill())
  activeTimelines.clear()
  if (currentContext) {
    currentContext.revert()
    currentContext = null
  }
  resetListeners.forEach((fn) => fn())
}

/** Runs animation setup inside the active game-scoped GSAP context. */
export function fxRun<T>(fn: () => T, opts?: { allowReducedMotion?: boolean }): T | null {
  if (!fxEnabled()) return null
  if (!opts?.allowReducedMotion && prefersReducedMotion()) return null
  syncFxClock()
  let result: T | null = null
  getFxContext().add(() => {
    result = fn()
  })
  return result
}

/** Creates a tracked GSAP timeline inside the active game context. Returns null if FX are disabled. */
export function fxTimeline(vars?: gsap.TimelineVars, opts?: { allowReducedMotion?: boolean }): gsap.core.Timeline | null {
  return fxRun(() => {
    const userOnComplete = vars?.onComplete
    const tl = gsap.timeline({
      ...vars,
      onComplete(...args: unknown[]) {
        activeTimelines.delete(tl)
        if (typeof userOnComplete === 'function') {
          userOnComplete.apply(tl, args as [])
        }
      },
    })
    activeTimelines.add(tl)
    return tl
  }, opts)
}

const silenced = new WeakMap<HTMLElement, { original: string; holders: number }>()

/**
 * A tween writes `transform` frame by frame, and a CSS transition on that property interpolates
 * towards every frame instead of towards the destination (FX-16). Takes the transition out until
 * every holder has released it, since a shake and a tap slide can overlap on the same card.
 */
export function silenceTransition(node: HTMLElement): () => void {
  const held = silenced.get(node) ?? { original: node.style.transition, holders: 0 }
  held.holders++
  silenced.set(node, held)
  node.style.transition = 'none'
  let released = false
  return () => {
    if (released) return
    released = true
    if (--held.holders > 0) return
    silenced.delete(node)
    node.style.transition = held.original
  }
}

const shakes = new WeakMap<Element, gsap.core.Timeline>()

/** A new shake takes over from the one still running on the element: two at once never settle at rest. */
function shakeTimeline(target: gsap.TweenTarget, silence = false): gsap.core.Timeline | null {
  if (!fxMotionAllowed()) return null
  if (typeof Element === 'undefined' || !(target instanceof Element)) return fxTimeline()
  if (!target.isConnected) return null
  const running = shakes.get(target)
  if (running) {
    shakes.delete(target)
    running.kill()
    activeTimelines.delete(running)
  }
  const release = silence && target instanceof HTMLElement ? silenceTransition(target) : undefined
  const tl = fxTimeline({
    onComplete: release,
    onInterrupt: () => {
      if (shakes.delete(target)) gsap.set(target, { clearProps: 'x,y' })
      release?.()
    },
  })
  if (tl) shakes.set(target, tl)
  return tl
}

/** Arena-style damped GPU shake (pure x/y, never touches layout or tap rotation). */
export function fxShake(target: gsap.TweenTarget, intensity: 'light' | 'medium' | 'heavy' = 'medium'): gsap.core.Timeline | null {
  const amp = intensity === 'heavy' ? 10 : intensity === 'medium' ? 5.5 : 2.5
  const tl = shakeTimeline(target)
  if (!tl) return null
  tl.to(target, { x: amp, y: -amp * 0.6, duration: 0.035, ease: 'none' })
    .to(target, { x: -amp * 0.85, y: amp * 0.5, duration: 0.04, ease: 'none' })
    .to(target, { x: amp * 0.55, y: -amp * 0.3, duration: 0.04, ease: 'none' })
    .to(target, { x: -amp * 0.25, y: amp * 0.15, duration: 0.045, ease: 'none' })
    .to(target, { x: 0, y: 0, duration: 0.05, ease: 'power2.out', clearProps: 'x,y' })
  return tl
}

const SWING_S = 0.036
const SHAKE_SETTLE_S = 0.06

/** Shake whose width and length follow the weight of a hit (0..1). */
export function fxImpactShake(target: Element, weight: number): gsap.core.Timeline | null {
  const tl = shakeTimeline(target, true)
  if (!tl) return null
  const amplitude = 2.5 + 15 * weight
  const swings = 5 + Math.round(5 * weight)
  for (let i = 0; i < swings; i++) {
    const reach = amplitude * (1 - i / swings) ** 1.5 * (i % 2 ? -1 : 1)
    tl.to(target, { x: reach, y: -reach * 0.6, duration: SWING_S, ease: 'none' })
  }
  tl.to(target, { x: 0, y: 0, duration: SHAKE_SETTLE_S, ease: 'power2.out', clearProps: 'x,y' })
  return tl
}

/** How far a shake has the board from its resting place right now. */
export function boardShakeOffset(): { x: number; y: number } {
  const board = typeof document === 'undefined' ? null : document.querySelector('.board-shell')
  if (!board) return { x: 0, y: 0 }
  return { x: Number(gsap.getProperty(board, 'x')) || 0, y: Number(gsap.getProperty(board, 'y')) || 0 }
}

export interface FxDiagnostics {
  activeTimelines: () => number
  activeTweens: () => number
  speed: () => number
  enabled: () => boolean
  reducedMotion: () => boolean
  reset: () => void
}

export function getFxDiagnostics(): FxDiagnostics {
  return {
    activeTimelines: () => activeTimelines.size,
    activeTweens: () => gsap.globalTimeline.getChildren(true, true, false).length,
    speed: () => getFxPrefs().speed,
    enabled: () => fxEnabled(),
    reducedMotion: () => prefersReducedMotion(),
    reset: resetFxContext,
  }
}

if (typeof window !== 'undefined') {
  ;(window as unknown as { __mageFx?: FxDiagnostics }).__mageFx = getFxDiagnostics()
}

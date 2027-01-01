import type { GameView, PermanentView } from '../net/types'
import { stringList } from '../state/gameUtils'
import { soundManager } from '../audio/soundManager'
import { fxMotionDuration } from './fx'
import { hitWeight } from './hitWeight'
import { getPreviousCardPosition } from './cardPositionRegistry'
import { ARENA_EASE, fxImpactShake, fxTimeline, resetFxContext } from '../fx/fxEngine'
import { vfx } from '../fx/vfxEngine'
import './combatStrikes.css'

export interface StrikePlan {
  attackerId: string
  targetId: string
  /** The attacker's power, left out when the view does not give a number. */
  power?: number
  /** The last strike shown at a player who dies of this damage. */
  lethal?: true
}

export interface StrikeSchedule {
  holdMs: number
  impactAt: Map<string, number>
}

export function strikeHitKey(attackerId: string, hit: number): string {
  return `${attackerId}#${hit}`
}

const STRIKE_MS = 560
const STRIKE_GAP_MS = 240
// GSAP's global clock already applies the animation speed, so timeline lengths stay unscaled.
const WIND_UP_S = (STRIKE_MS / 1000) * 0.2
const LUNGE_S = (STRIKE_MS / 1000) * 0.24
const STRIKE_TIMELINE_S = (STRIKE_MS / 1000) * 0.94
const IMPACT_AT = 0.5
const MAX_STRIKES = 10
const HOLD_SAFETY_MS = 3000

type StrikeKind = 'first' | 'double' | null

export function strikeKind(card: unknown): StrikeKind {
  const c = card as { cardIcons?: Array<{ cardIconType?: string } | null>; rules?: unknown[] } | null | undefined
  const icons = (c?.cardIcons ?? []).map((i) => String(i?.cardIconType ?? ''))
  if (icons.includes('ABILITY_DOUBLE_STRIKE')) return 'double'
  if (icons.includes('ABILITY_FIRST_STRIKE')) return 'first'
  for (const line of c?.rules ?? []) {
    const keywords = String(line).replace(/<[^>]+>/g, '').toLowerCase().split(/[,;.]/).map((s) => s.trim())
    if (keywords.includes('double strike')) return 'double'
    if (keywords.includes('first strike')) return 'first'
  }
  return null
}

function hasTrample(card: unknown): boolean {
  const c = card as { cardIcons?: Array<{ cardIconType?: string } | null>; rules?: unknown[] } | null | undefined
  if ((c?.cardIcons ?? []).some((i) => String(i?.cardIconType ?? '') === 'ABILITY_TRAMPLE')) return true
  return (c?.rules ?? []).some((line) => String(line).replace(/<[^>]+>/g, '').toLowerCase().split(/[,;.]/).map((s) => s.trim()).includes('trample'))
}

function cardOf(game: GameView, group: Record<string, unknown>, id: string): unknown {
  const inGroup = group.attackers && !Array.isArray(group.attackers)
    ? (group.attackers as Record<string, unknown>)[id]
    : undefined
  if (inGroup && typeof inGroup === 'object' && Object.keys(inGroup).length > 0) return inGroup
  for (const p of game.players ?? []) {
    const perm = (p.battlefield ?? {})[id]
    if (perm) return perm
  }
  return inGroup
}

export function combatantIds(game: GameView | null | undefined): string[] {
  const ids = new Set<string>()
  for (const group of game?.combat ?? []) {
    const rec = group as Record<string, unknown>
    stringList(rec.attackers).forEach((id) => ids.add(id))
    stringList(rec.blockers).forEach((id) => ids.add(id))
  }
  return [...ids]
}

const COMBAT_ORDER: Record<string, number> = {
  DECLARE_ATTACKERS: 1,
  DECLARE_BLOCKERS: 2,
  FIRST_COMBAT_DAMAGE: 3,
  COMBAT_DAMAGE: 4,
  END_COMBAT: 5,
  POSTCOMBAT_MAIN: 6,
  END_TURN: 6,
  CLEANUP: 6,
}

/** Views already in a damage step whose damage has not been dealt yet. */
const damagePending = new WeakSet<GameView>()

function combatOrder(game: GameView): number {
  const order = COMBAT_ORDER[String(game.step ?? '')] ?? 0
  return damagePending.has(game) ? order - 0.5 : order
}

function crossedDamage(prevGame: GameView, nextGame: GameView): { first: boolean; regular: boolean } {
  const from = combatOrder(prevGame)
  const to = prevGame.turn === nextGame.turn ? combatOrder(nextGame) : 6
  if (from < 1 || from >= 4) return { first: false, regular: false }
  return { first: from < 3 && to >= 3, regular: from < 4 && to >= 4 }
}

function permanentsOf(game: GameView): Record<string, PermanentView> {
  return Object.assign({}, ...(game.players ?? []).map((p) => p.battlefield ?? {}))
}

const wounds = (card: PermanentView) => JSON.stringify([card.damage ?? 0, card.loyalty ?? '', card.defense ?? '', card.counters ?? []])

/** Whether something a combat leaves behind tells the two views apart. */
function leftCombatMarks(prevGame: GameView, nextGame: GameView): boolean {
  const before = new Map((prevGame.players ?? []).map((p) => [p.playerId, p]))
  const playerHit = (nextGame.players ?? []).some((p) => {
    const prev = before.get(p.playerId)
    return !!prev && (prev.life !== p.life || prev.hasLeft !== p.hasLeft || JSON.stringify(prev.counters ?? []) !== JSON.stringify(p.counters ?? []))
  })
  if (playerHit) return true
  const was = permanentsOf(prevGame)
  const is = permanentsOf(nextGame)
  const defenders = (prevGame.combat ?? []).map((group) => String((group as Record<string, unknown>).defenderId ?? ''))
  return [...combatantIds(prevGame), ...defenders].some((id) => {
    if (!was[id]) return false
    if (is[id]) return wounds(was[id]) !== wounds(is[id])
    // One wounded by first strike can still die of it after that step.
    return prevGame.step !== 'FIRST_COMBAT_DAMAGE' || !was[id].damage
  })
}

/**
 * CMB-6: the server asks how to share the damage out inside the damage step, before dealing any,
 * and shows that view to everybody. It waits while the question is open and, for whoever is not
 * the one asked, until the damage shows or the step is over.
 */
export function noteDamagePending(prevGame: GameView | null | undefined, nextGame: GameView | null | undefined, asking: boolean): void {
  if (!prevGame || !nextGame || prevGame.turn !== nextGame.turn) return
  const from = combatOrder(prevGame)
  const step = COMBAT_ORDER[String(nextGame.step ?? '')]
  if ((step !== 3 && step !== 4) || from < 1 || from >= step) return
  if (asking || !leftCombatMarks(prevGame, nextGame)) damagePending.add(nextGame)
}

function powerOf(card: unknown): number | undefined {
  const power = parseInt(String((card as { power?: string } | null | undefined)?.power ?? ''), 10)
  return Number.isFinite(power) ? power : undefined
}

function killedPlayers(prevGame: GameView, nextGame: GameView): Set<string> {
  const before = new Map((prevGame.players ?? []).map((p) => [p.playerId, p]))
  return new Set((nextGame.players ?? []).filter((p) => {
    const prev = before.get(p.playerId)
    if (!prev || prev.hasLeft === true) return false
    return p.hasLeft === true || ((prev.life ?? 0) > 0 && (p.life ?? 0) <= 0)
  }).map((p) => p.playerId))
}

function markLethal(plans: StrikePlan[], killed: Set<string>): StrikePlan[] {
  const last = new Map(plans.slice(0, MAX_STRIKES).map((plan, i) => [plan.targetId, i]))
  return plans.map((plan, i) => (killed.has(plan.targetId) && last.get(plan.targetId) === i ? { ...plan, lethal: true } : plan))
}

export function planDamageStrikes(prevGame: GameView, nextGame: GameView): StrikePlan[] {
  const crossed = crossedDamage(prevGame, nextGame)
  if (!crossed.first && !crossed.regular) return []
  const source = (prevGame.combat ?? []).length > 0 ? prevGame : nextGame
  const firstStrikes: StrikePlan[] = []
  const regularStrikes: StrikePlan[] = []
  for (const group of source.combat ?? []) {
    const rec = group as Record<string, unknown>
    const blockers = stringList(rec.blockers)
    const blocked = blockers.length > 0 || rec.isBlocked === true
    const defender = (typeof rec.defenderId === 'string' && rec.defenderId) || stringList(rec.defenders)[0] || null
    for (const attackerId of stringList(rec.attackers)) {
      const card = cardOf(source, rec, attackerId)
      const kind = strikeKind(card)
      const targetId = blockers[0] ?? (blocked ? (hasTrample(card) ? defender : null) : defender)
      if (!targetId) continue
      const power = powerOf(card)
      const plan: StrikePlan = power === undefined ? { attackerId, targetId } : { attackerId, targetId, power }
      if (crossed.first && kind !== null) firstStrikes.push(plan)
      if (crossed.regular && kind !== 'first') regularStrikes.push(plan)
    }
  }
  return markLethal([...firstStrikes, ...regularStrikes], killedPlayers(prevGame, nextGame))
}

export function planBlockerStrikes(prevGame: GameView, nextGame: GameView): StrikePlan[] {
  const crossed = crossedDamage(prevGame, nextGame)
  if (!crossed.first && !crossed.regular) return []
  const source = (prevGame.combat ?? []).length > 0 ? prevGame : nextGame
  const firstStrikes: StrikePlan[] = []
  const regularStrikes: StrikePlan[] = []
  for (const group of source.combat ?? []) {
    const rec = group as Record<string, unknown>
    const attackers = stringList(rec.attackers)
    for (const blockerId of stringList(rec.blockers)) {
      const kind = strikeKind(cardOf(source, rec, blockerId))
      for (const attackerId of attackers) {
        if (crossed.first && kind !== null) firstStrikes.push({ attackerId: blockerId, targetId: attackerId })
        if (crossed.regular && kind !== 'first') regularStrikes.push({ attackerId: blockerId, targetId: attackerId })
      }
    }
  }
  return [...firstStrikes, ...regularStrikes]
}

function visibleRect(el: Element | null): DOMRect | null {
  if (!el) return null
  const rect = el.getBoundingClientRect()
  return rect.width > 0 && rect.height > 0 ? rect : null
}

const OFF_BATTLEFIELD = '.graveyard-stack, .exile-stack, .library-stack, .pile-card, .graveyard-chip, .exile-chip, .library-chip, .hand-zone, .hand-bar, .hand-rail, .hand-row, .hand-back-fan, .hand-back-stack, .stack-zone, .combat-strike-layer'

export function isOffBattlefield(el: Element): boolean {
  return el.closest(OFF_BATTLEFIELD) !== null
}

function slotElement(id: string): HTMLElement | null {
  const els = document.querySelectorAll(`.card-slot[data-card-id="${id}"]`) as NodeListOf<HTMLElement>
  for (const el of els) {
    if (!el.closest(OFF_BATTLEFIELD) && visibleRect(el)) return el
  }
  return null
}

const holds = new Map<string, number>()
const impacts = new Map<string, number>()
const impactListeners = new Set<() => void>()

export function subscribeCombatImpacts(listener: () => void): () => void {
  impactListeners.add(listener)
  return () => { impactListeners.delete(listener) }
}

export function combatImpactUntil(id: string | null | undefined): number {
  return (id && impacts.get(id)) || 0
}

function impactsChanged(): void {
  impactListeners.forEach((listener) => listener())
}

function landImpacts(ids: string[]): void {
  let changed = false
  for (const id of ids) if (impacts.delete(id)) changed = true
  if (changed) impactsChanged()
}

function remaining(timers: Map<string, number>, id: string | null | undefined): number {
  if (!id) return 0
  const until = timers.get(id)
  if (until === undefined) return 0
  const left = until - Date.now()
  if (left > 0) return left
  timers.delete(id)
  return 0
}

export function combatHoldRemaining(id: string | null | undefined): number {
  return remaining(holds, id)
}

export function combatImpactRemaining(id: string | null | undefined): number {
  return remaining(impacts, id)
}

export function strikeTargetElement(id: string): HTMLElement | null {
  const card = slotElement(id)
  if (card) return card
  const anchor = document.querySelector(`[data-player-id="${id}"] [data-player-anchor]`)
  if (visibleRect(anchor)) return anchor as HTMLElement
  const infoBar = document.querySelector(`.player-info-bar[data-player-id="${id}"]`)
  if (visibleRect(infoBar)) return infoBar as HTMLElement
  const tagged = Array.from(document.querySelectorAll(`[data-player-id="${id}"]`))
  const deepest = tagged.reduce<Element | null>((acc, el) => (!acc || acc.contains(el) ? el : acc), null)
  return visibleRect(deepest) ? (deepest as HTMLElement) : null
}

function shake(el: Element): void {
  el.classList.remove('took-damage')
  void (el as HTMLElement).offsetWidth
  el.classList.add('took-damage')
  setTimeout(() => el.classList.remove('took-damage'), 420)
}

let layer: HTMLDivElement | null = null

function strikeLayer(): HTMLDivElement {
  if (layer && layer.isConnected) return layer
  layer = document.createElement('div')
  layer.className = 'combat-strike-layer'
  layer.setAttribute('aria-hidden', 'true')
  document.body.appendChild(layer)
  return layer
}

function buildGhost(el: HTMLElement, rect: DOMRect): HTMLDivElement {
  const cs = getComputedStyle(el)
  const w = el.offsetWidth || rect.width
  const h = el.offsetHeight || rect.height
  const scale = Math.sqrt((rect.width * rect.height) / Math.max(1, w * h)) || 1

  const clone = el.cloneNode(true) as HTMLElement
  clone.removeAttribute('data-card-id')
  clone.classList.remove('clickable', 'playable', 'targetable', 'is-pending', 'took-damage', 'flight-hidden')
  for (let i = 0; i < cs.length; i++) {
    const prop = cs[i]
    if (prop.startsWith('--')) clone.style.setProperty(prop, cs.getPropertyValue(prop))
  }
  clone.style.width = `${w}px`
  clone.style.height = `${h}px`
  clone.style.margin = '0'
  clone.style.translate = 'none'
  clone.style.transform = cs.transform === 'none' ? '' : cs.transform
  clone.style.animation = 'none'
  clone.style.visibility = 'visible'
  clone.style.opacity = '1'

  const ghost = document.createElement('div')
  ghost.className = 'combat-strike-ghost'
  ghost.style.width = `${w}px`
  ghost.style.height = `${h}px`
  ghost.style.scale = String(scale)
  placeGhost(ghost, rect)
  ghost.appendChild(clone)
  return ghost
}

function placeGhost(ghost: HTMLDivElement, rect: DOMRect): void {
  const w = parseFloat(ghost.style.width) || rect.width
  const h = parseFloat(ghost.style.height) || rect.height
  ghost.style.left = `${rect.left + rect.width / 2 - w / 2}px`
  ghost.style.top = `${rect.top + rect.height / 2 - h / 2}px`
}

interface Snapshot {
  ghost: HTMLDivElement
  rect: DOMRect
}

const snapshots = new Map<string, Snapshot>()

export function snapshotCombatants(game: GameView | null | undefined): void {
  if (typeof document === 'undefined') return
  const ids = new Set(combatantIds(game))
  for (const [id, snap] of snapshots) if (!ids.has(id) && !snap.ghost.isConnected) snapshots.delete(id)
  for (const id of ids) {
    const el = slotElement(id)
    if (el) snapshots.set(id, { ghost: buildGhost(el, el.getBoundingClientRect()), rect: el.getBoundingClientRect() })
  }
}

/** Where a combatant is drawn right now: its live slot, else its stand-in ghost during the strikes, else where it stood. */
export function combatantRect(id: string): DOMRect | null {
  const live = visibleRect(slotElement(id))
  if (live) return live
  const snap = snapshots.get(id)
  if (!snap) return null
  if (snap.ghost.isConnected) return visibleRect(snap.ghost.firstElementChild ?? snap.ghost)
  return getPreviousCardPosition(id) ?? snap.rect
}

function sequenceMs(count: number, duration: number): number {
  return (Math.min(count, MAX_STRIKES) - 1) * fxMotionDuration(STRIKE_GAP_MS) + duration
}

function holdCombatants(ids: Iterable<string>, ms: number): void {
  const until = Date.now() + ms
  for (const id of ids) holds.set(id, until)
}

function impactSchedule(plans: StrikePlan[], duration: number): Map<string, number> {
  const gap = fxMotionDuration(STRIKE_GAP_MS)
  const impactAt = new Map<string, number>()
  const hitsBy = new Map<string, number>()
  plans.slice(0, MAX_STRIKES).forEach((plan, i) => {
    const hit = i * gap + Math.round(duration * IMPACT_AT)
    if (!impactAt.has(plan.targetId)) impactAt.set(plan.targetId, hit)
    if (!impactAt.has(plan.attackerId)) impactAt.set(plan.attackerId, hit)
    const n = hitsBy.get(plan.attackerId) ?? 0
    hitsBy.set(plan.attackerId, n + 1)
    if (n > 0) impactAt.set(strikeHitKey(plan.attackerId, n), hit)
  })
  return impactAt
}

function holdUntilImpact(impactAt: Map<string, number>): void {
  const until = Date.now() + HOLD_SAFETY_MS
  impactAt.forEach((ms, id) => impacts.set(id, until + ms))
}

export function primeCombatHolds(prevGame: GameView | null | undefined, nextGame: GameView | null | undefined): void {
  if (!prevGame || !nextGame) return
  const plans = planDamageStrikes(prevGame, nextGame)
  const duration = fxMotionDuration(STRIKE_MS)
  if (plans.length === 0 || !duration) return
  snapshotCombatants(prevGame)
  holdCombatants(combatantIds(prevGame), sequenceMs(plans.length, duration))
  holdUntilImpact(impactSchedule(plans, duration))
}

export function clearCombatSnapshots(): void {
  snapshots.clear()
  holds.clear()
  resetFxContext()
  const hadImpacts = impacts.size > 0
  impacts.clear()
  if (hadImpacts) impactsChanged()
}

export function strikeVector(from: DOMRect, to: DOMRect): { dx: number; dy: number } {
  const dx = to.left + to.width / 2 - (from.left + from.width / 2)
  const dy = to.top + to.height / 2 - (from.top + from.height / 2)
  const dist = Math.hypot(dx, dy)
  if (dist < 1) return { dx: 0, dy: 0 }
  const stopShort = Math.min(to.width, to.height) * 0.3 + Math.min(from.width, from.height) * 0.35
  const reach = Math.min(dist * 0.92, Math.max(dist * 0.45, dist - stopShort))
  return { dx: (dx / dist) * reach, dy: (dy / dist) * reach }
}

const DEFAULT_HIT_ANGLE = -Math.PI / 2
const CONTACT_EDGE = 0.3
const BOARD_SHAKE_SHARE = 0.7

function strikeWeight(plan: StrikePlan): number {
  return plan.lethal ? 1 : hitWeight(plan.power)
}

function impactFeedback(el: Element, angle: number, weight: number, lethal: boolean): void {
  soundManager.play('combat_hit', 'game')
  const card = el.classList.contains('combat-strike-ghost') ? el.firstElementChild ?? el : el
  const rect = card.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) {
    const x = rect.left + rect.width / 2 - Math.cos(angle) * rect.width * CONTACT_EDGE
    const y = rect.top + rect.height / 2 - Math.sin(angle) * rect.height * CONTACT_EDGE
    vfx.combatHit(x, y, angle, weight, lethal)
  }
  fxImpactShake(card, weight)
  const board = document.querySelector('.board-shell')
  if (board) fxImpactShake(board, weight * BOARD_SHAKE_SHARE)
  shake(card)
}

function runStrike(
  plan: StrikePlan,
  duration: number,
  standIns: Map<string, HTMLDivElement>,
): boolean {
  const live = slotElement(plan.attackerId)
  const standIn = standIns.get(plan.attackerId)
  const targetEl = strikeTargetElement(plan.targetId) ?? standIns.get(plan.targetId) ?? null
  const to = visibleRect(targetEl)
  if ((!live && !standIn) || !targetEl || !to) return false

  const ghost = live ? buildGhost(live, live.getBoundingClientRect()) : standIn!
  const from = ghost.isConnected ? ghost.getBoundingClientRect() : live!.getBoundingClientRect()
  if (!ghost.isConnected) strikeLayer().appendChild(ghost)
  const prevVisibility = live?.style.visibility ?? ''
  if (live) live.style.visibility = 'hidden'

  const { dx, dy } = strikeVector(from, to)
  const weight = strikeWeight(plan)
  const angle = Math.atan2(dy, dx)

  let landed = false
  const land = () => {
    if (landed) return
    landed = true
    clearTimeout(impactBackstop)
    impactFeedback(strikeTargetElement(plan.targetId) ?? targetEl, angle, weight, plan.lethal === true)
    landImpacts([plan.targetId, plan.attackerId])
  }

  let done = false
  const finish = () => {
    if (done) return
    done = true
    clearTimeout(finishBackstop)
    if (live) {
      ghost.remove()
      if (live.isConnected) live.style.visibility = prevVisibility
    }
    land()
  }

  const baseScale = parseFloat(ghost.style.scale) || 1
  ghost.style.scale = ''
  const tl = fxTimeline({ onComplete: finish })
  if (tl) {
    const back = 0.06 + 0.16 * weight
    const hitstop = 0.03 + 0.1 * weight
    tl.set(ghost, { x: 0, y: 0, scale: baseScale })
      .to(ghost, { x: -dx * back, y: -dy * back, scale: baseScale * (1.04 + 0.16 * weight), rotation: -5 * weight, duration: WIND_UP_S, ease: 'power2.out' })
      .to(ghost, { x: dx, y: dy, scale: baseScale * (1.06 + 0.12 * weight), rotation: 3 * weight, duration: LUNGE_S, ease: ARENA_EASE.slamIn })
      .addLabel('impact')
      .call(land)
      .to(ghost, { duration: hitstop })
      .addLabel('recoil')
      .to(ghost, { x: 0, y: 0, scale: baseScale, rotation: 0, duration: STRIKE_TIMELINE_S - WIND_UP_S - LUNGE_S - hitstop, ease: ARENA_EASE.recoil })
  }

  // Safety backstops (also ensure deterministic completion under fake timers in tests)
  const impactBackstop = setTimeout(land, Math.round(duration * IMPACT_AT))
  const finishBackstop = setTimeout(finish, duration + 400)
  return true
}

export function playDamageStrikes(plans: StrikePlan[], combatants: string[]): StrikeSchedule {
  const schedule: StrikeSchedule = { holdMs: 0, impactAt: new Map() }
  if (plans.length === 0 || typeof document === 'undefined') return schedule
  const duration = fxMotionDuration(STRIKE_MS)
  if (!duration) {
    new Set(plans.map((p) => p.targetId)).forEach((id) => {
      const el = strikeTargetElement(id)
      if (el) shake(el)
    })
    soundManager.play('combat_hit', 'game')
    return schedule
  }

  const standIns = new Map<string, HTMLDivElement>()
  for (const id of combatants) {
    const snap = snapshots.get(id)
    if (!snap || slotElement(id)) continue
    placeGhost(snap.ghost, getPreviousCardPosition(id) ?? snap.rect)
    strikeLayer().appendChild(snap.ghost)
    standIns.set(id, snap.ghost)
  }

  const gap = fxMotionDuration(STRIKE_GAP_MS)
  const strikes = plans.slice(0, MAX_STRIKES)
  schedule.impactAt = impactSchedule(strikes, duration)
  strikes.forEach((plan, i) => {
    setTimeout(() => {
      if (!runStrike(plan, duration, standIns)) {
        const el = strikeTargetElement(plan.targetId) ?? standIns.get(plan.targetId)
        if (el) impactFeedback(el, DEFAULT_HIT_ANGLE, strikeWeight(plan), plan.lethal === true)
        else soundManager.play('combat_hit', 'game')
        landImpacts([plan.targetId, plan.attackerId])
      }
    }, i * gap)
  })
  schedule.holdMs = sequenceMs(strikes.length, duration)
  holdCombatants(combatants, schedule.holdMs)
  holdUntilImpact(schedule.impactAt)
  impactsChanged()
  setTimeout(() => standIns.forEach((ghost) => ghost.remove()), schedule.holdMs + 30)
  return schedule
}

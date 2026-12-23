import type { CardView, PermanentView } from '../net/types'
import type { EntranceLook } from '../fx/entryEffects'
import { ARENA_EASE, fxImpactShake, gsap } from '../fx/fxEngine'
import { manaToVfxColor } from '../fx/vfxPalette'
import { vfx } from '../fx/vfxEngine'
import { soundManager } from '../audio/soundManager'
import { getFxPrefs } from './fx'
import { FLIGHT_CARD_ASPECT } from './flightManager'
import { cardManaColors, spellWeight } from './impactFx'
import { ENTRANCE_SETTLE_MS, type GrandEntry } from './grandEntry'

const WIND_UP_S = 0.12
const HURRY = 5

export function entranceLook(card: CardView | PermanentView, { legendary, mythic }: Pick<GrandEntry, 'legendary' | 'mythic'>): EntranceLook {
  const colors = cardManaColors(card).map((c) => manaToVfxColor(c))
  return { legendary, mythic, colors: colors.length > 0 ? colors : ['steel'] }
}

/** Where the card holds before it falls, and how tall it is there. */
export function entranceStage(grand: GrandEntry) {
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.45, height: Math.min(560, window.innerHeight * (grand.mythic ? 0.6 : 0.53)) }
}

/** The clone is as big as it will ever be seen, so the picture stays sharp in the centre. */
export function entranceBase(from: DOMRect, height: number): DOMRect {
  const width = height * FLIGHT_CARD_ASPECT
  const left = from.left + (from.width - width) / 2
  const top = from.top + (from.height - height) / 2
  return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) } as DOMRect
}

interface EntranceCue {
  tl: gsap.core.Timeline
  el: HTMLElement
  name: HTMLElement | null
  card: CardView | PermanentView
  grand: GrandEntry
  from: DOMRect
  rotation: number
  /** Where it lands, read when it starts to fall: the row may have moved while it was held. */
  target: () => { endX: number; endY: number; endScaleX: number; endScaleY: number; toRect: DOMRect }
  /** False once the card has gone somewhere else. */
  lands: () => boolean
}

export interface Entrance {
  /** Seconds of the timeline at which the fall starts and ends. */
  fallsAt: number
  landsAt: number
  /** Keeps the light behind the card; once per frame. */
  follow: () => void
  /** Gets out of the way at once. */
  hurry: () => void
  /** The clone is gone: its light does not outlive it, unless it is fading over the landed card. */
  dispose: () => void
}

/** FX-20: the card rises to the centre, shows itself while the table dims, and falls on its place. */
export function playEntrance({ tl, el, name, card, grand, from, rotation, target, lands }: EntranceCue): Entrance {
  const speed = getFxPrefs().speed
  const [rise, hold, drop, settle] = [grand.rise, grand.hold, grand.drop, ENTRANCE_SETTLE_MS].map((ms) => ms / 1000 / speed) as [number, number, number, number]
  const windUp = WIND_UP_S / speed
  const stage = entranceStage(grand)
  const look = entranceLook(card, grand)
  const x = stage.x - (stage.height * FLIGHT_CARD_ASPECT) / 2
  const y = stage.y - stage.height / 2
  const light = vfx.entrance({ ...look, from, at: { x: stage.x, y: stage.y }, height: stage.height, rise: grand.rise / 1000, hold: grand.hold / 1000, drop: grand.drop / 1000 })

  tl.to(el, { x, y, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, duration: rise, ease: ARENA_EASE.snapOut }, 0)
  if (grand.mythic) {
    tl.to(el, { rotateY: 90, duration: rise * 0.35, ease: 'none' }, 0)
      .set(el, { rotateY: -90 }, rise * 0.35)
      .to(el, { rotateY: 0, duration: rise * 0.65, ease: ARENA_EASE.recoil }, rise * 0.35)
  }
  let hurried = false
  let landed = false
  const fallsAt = rise + hold
  const landsAt = fallsAt + drop
  tl.to(el, { y: y - 26, scaleX: 1.05, scaleY: 1.05, duration: windUp, ease: ARENA_EASE.recoil }, fallsAt - windUp)
    .to(el, {
      x: () => target().endX,
      y: () => target().endY,
      scaleX: () => target().endScaleX * 0.94,
      scaleY: () => target().endScaleY * 0.94,
      rotation,
      duration: drop,
      ease: 'power2.in',
    }, fallsAt)
    .call(() => {
      if (!lands()) return
      const { toRect } = target()
      const own = String(card.id ?? '')
      const others = [...document.querySelectorAll<HTMLElement>('.creatures-band [data-card-id], .permanents-band [data-card-id]')]
        .filter((slot) => slot.dataset.cardId !== own)
        .map((slot) => slot.getBoundingClientRect())
      landed = true
      soundManager.play('card_land', 'game')
      if (hurried) return
      light?.land(toRect)
      vfx.entranceLanding(toRect, look, [toRect, ...others])
      const board = document.querySelector('.board-shell')
      if (board) fxImpactShake(board, grand.mythic ? 1 : 0.35)
      const weight = spellWeight(card)
      if (weight > 0) soundManager.play(weight === 2 ? 'impact_epic' : 'impact_heavy', 'game')
    }, undefined, landsAt)
    .to(el, { scaleX: () => target().endScaleX, scaleY: () => target().endScaleY, duration: settle, ease: ARENA_EASE.pop }, landsAt)

  if (name) {
    tl.fromTo(name, { opacity: 0, scaleX: 0.4 }, { opacity: 1, scaleX: 1, duration: 0.28 / speed, ease: ARENA_EASE.snapOut }, rise * 0.7)
      .fromTo(name.firstElementChild, { letterSpacing: '0.55em' }, { letterSpacing: '0.15em', duration: 0.34 / speed, ease: ARENA_EASE.snapOut }, rise * 0.7)
      .to(name, { opacity: 0, duration: 0.12 / speed, ease: 'none' }, fallsAt - 0.04 / speed)
  }

  return {
    fallsAt,
    landsAt,
    follow: () => {
      if (tl.time() < fallsAt - windUp) return
      light?.follow({ x: Number(gsap.getProperty(el, 'x')) + (stage.height * FLIGHT_CARD_ASPECT) / 2, y: Number(gsap.getProperty(el, 'y')) + stage.height / 2 })
    },
    hurry: () => {
      if (hurried) return
      hurried = true
      tl.timeScale(HURRY)
      light?.end()
    },
    dispose: () => {
      if (!landed && !hurried) light?.end()
    },
  }
}

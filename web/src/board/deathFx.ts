import type { CardView } from '../net/types'
import type { BreakBox, DeathStyle } from '../fx/cardBreak'
import { vfx } from '../fx/vfxEngine'
import { fxMotionAllowed } from './fx'
import type { CardSourceSize } from './cardPositionRegistry'
import { normalizeFlightRect } from './flightManager'
import { cardManaColors } from './impactFx'
import { stackTargetIds } from './stackEntries'

/** How long a picture that is not in memory is waited for before a plate breaks in its place. */
const PICTURE_WAIT_MS = 90
const CORNER = 0.05

/**
 * FX-19: the server says that a card died, never why. The cause is read from the spells that have
 * just resolved: one aimed at the card, or one aimed at nothing, as a sweeper is. A creature that
 * was in combat died of the combat unless the spell was aimed at it.
 */
export function deathStyle(id: string, resolved: readonly CardView[], inCombat: boolean): DeathStyle {
  const aimed = resolved.filter((spell) => stackTargetIds(spell).includes(id))
  const causes = aimed.length > 0 ? aimed : inCombat ? [] : resolved.filter((spell) => stackTargetIds(spell).length === 0)
  const colors = new Set(causes.flatMap((spell) => cardManaColors(spell)))
  if (colors.has('r')) return 'burn'
  if (colors.has('b')) return 'wither'
  return 'shatter'
}

/** The card behind a bounding box: a tapped one lies across its box. */
export function breakBox(rect: DOMRect, size: CardSourceSize | null): BreakBox {
  const cx = rect.left + rect.width / 2
  const cy = rect.top + rect.height / 2
  if (size) return { cx, cy, w: size.w, h: size.h, rotated: rect.width > rect.height !== size.w > size.h }
  const card = normalizeFlightRect(rect)
  return { cx, cy, w: card.rect.width, h: card.rect.height, rotated: card.rotated90 }
}

/** The card as it was on the board, on a canvas of its own; a plate with its name when there is no picture. */
function paint(image: HTMLImageElement | null, name: string, w: number, h: number): HTMLCanvasElement | null {
  const scale = Math.min(window.devicePixelRatio || 1, 2)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.scale(scale, scale)
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, Math.min(w, h) * CORNER)
  ctx.clip()
  if (image) {
    const fit = Math.max(w / image.naturalWidth, h / image.naturalHeight)
    const iw = image.naturalWidth * fit
    const ih = image.naturalHeight * fit
    ctx.drawImage(image, (w - iw) / 2, (h - ih) / 2, iw, ih)
    return canvas
  }
  const tokens = getComputedStyle(document.documentElement)
  ctx.fillStyle = tokens.getPropertyValue('--ink-3')
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = tokens.getPropertyValue('--fg-1')
  ctx.font = `600 ${Math.round(w * 0.12)}px ${tokens.getPropertyValue('--font-ui') || 'sans-serif'}`
  ctx.textAlign = 'center'
  ctx.fillText(name, w / 2, h / 2, w * 0.9)
  return canvas
}

export interface DyingCard {
  name: string
  /** The picture it wore on the board (FX-13). */
  img: string | null
  rect: DOMRect | null
  size: CardSourceSize | null
  style: DeathStyle
  /** Runs as the pieces take the place of the card. */
  onBreak?: () => void
}

/** Breaks a card that has left the battlefield, where it stood. */
export function breakPermanent({ name, img, rect, size, style, onBreak }: DyingCard): void {
  if (!fxMotionAllowed() || !rect || rect.width <= 0 || rect.height <= 0) {
    onBreak?.()
    return
  }
  const box = breakBox(rect, size)
  const generation = vfx.spells.generation
  let done = false
  const start = (image: HTMLImageElement | null) => {
    if (done) return
    done = true
    onBreak?.()
    if (vfx.spells.generation !== generation) return
    vfx.breakCard(paint(image, name, box.w, box.h), box, style)
  }
  if (!img) {
    start(null)
    return
  }
  const image = new Image()
  image.src = img
  if (image.complete && image.naturalWidth > 0) {
    start(image)
    return
  }
  image.onload = () => start(image)
  image.onerror = () => start(null)
  setTimeout(() => start(null), PICTURE_WAIT_MS)
}

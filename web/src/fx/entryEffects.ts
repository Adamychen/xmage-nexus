import type { EmitSprite } from './spellEffects'
import type { Point, RectLike } from './vfxEngine'
import { getSprite } from './vfxSprites'
import { resolveVfxRgb, rgba, type VfxColorKey } from './vfxPalette'

/** Something that runs on the canvas under everything else it draws. */
export interface CanvasAct {
  /** Returns false once it is over. */
  step: (dt: number) => boolean
  draw: (ctx: CanvasRenderingContext2D) => void
}

export interface Entrance extends CanvasAct {
  /** The light stays behind the card as it falls. */
  follow: (at: Point) => void
  /** The card is on the table: the darkness no longer covers its place. */
  land: (rect: RectLike) => void
  /** Gets out of the way at once. */
  end: () => void
}

export interface EntranceLook {
  colors: readonly VfxColorKey[]
  legendary: boolean
  mythic: boolean
}

export interface EntranceStage extends EntranceLook {
  /** Where the card comes from, the stack most of the time. */
  from: RectLike
  /** Where it holds, and how tall it is there. */
  at: Point
  height: number
  /** Seconds. */
  rise: number
  hold: number
  drop: number
}

const TAU = Math.PI * 2
const LIFT_S = 0.45
const between = (min: number, max: number) => min + Math.random() * (max - min)
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const easeOut = (t: number) => 1 - (1 - t) ** 3

function drawRays(ctx: CanvasRenderingContext2D, at: Point, reach: number, colors: readonly VfxColorKey[], alpha: number, t: number): void {
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  ctx.translate(at.x, at.y)
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * TAU + t * (i % 2 ? 0.35 : -0.22)
    const half = 0.05 + 0.05 * Math.sin(i * 2.7 + t * 3)
    const length = reach * (0.72 + 0.28 * Math.sin(i * 5.1 + t * 2))
    const rgb = resolveVfxRgb(colors[i % colors.length]!)
    const light = ctx.createRadialGradient(0, 0, 0, 0, 0, length)
    light.addColorStop(0, rgba(rgb, 0.55 * alpha))
    light.addColorStop(1, rgba(rgb, 0))
    ctx.fillStyle = light
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, length, angle - half, angle + half)
    ctx.fill()
  }
  ctx.restore()
}

/** The table dims behind the card, light gathers on it, and the darkness lifts as it lands. */
export function createEntrance(stage: EntranceStage, emit: EmitSprite): Entrance {
  const { from, height, rise, hold, drop, legendary, mythic } = stage
  const lands = rise + hold + drop
  const dim = mythic ? 0.72 : 0.42
  const glow: readonly VfxColorKey[] = legendary ? ['gold', ...stage.colors] : stage.colors
  let t = 0
  let ending = 1
  let ended = false
  let at = stage.at
  let landed: RectLike | null = null
  for (let i = mythic ? 36 : 20; i > 0; i--) {
    emit('glow', pick(glow), from.left + Math.random() * from.width, from.top + Math.random() * from.height, between(6, 15), 2, between(0.3, 0.7), { vx: between(-420, -60), vy: between(-120, 120) })
  }
  return {
    step(dt) {
      t += dt
      if (ended) return (ending -= 0.3) > 0
      if (t > rise * 0.5 && t < rise + hold - 0.05) {
        for (let i = mythic ? 4 : 2; i > 0; i--) {
          const a = between(0, TAU)
          const d = height * between(0.7, 1.2)
          const inward = mythic ? 2.2 : -0.8
          emit('glow', pick(glow), at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, between(6, 16), 2, 0.42, {
            vx: (-Math.cos(a) * inward - Math.sin(a) * 1.5) * d, vy: (-Math.sin(a) * inward + Math.cos(a) * 1.5) * d, drag: 1,
          })
        }
      }
      return t < lands + LIFT_S
    },
    draw(ctx) {
      const shown = clamp01(t / 0.25) * clamp01(1 - (t - lands) / LIFT_S) * ending
      ctx.save()
      ctx.globalCompositeOperation = 'destination-over'
      ctx.fillStyle = rgba(resolveVfxRgb('shade'), dim * shown)
      ctx.beginPath()
      ctx.rect(0, 0, window.innerWidth, window.innerHeight)
      if (landed) ctx.rect(landed.left, landed.top, landed.width, landed.height)
      ctx.fill('evenodd')
      ctx.restore()
      const lit = ending * clamp01((t - rise * 0.5) / 0.25) * clamp01((lands - t) / drop)
      if (lit <= 0) return
      const halo = getSprite('glow', legendary ? 'gold' : stage.colors[0]!)
      if (halo) {
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.globalAlpha = 0.6 * lit
        ctx.drawImage(halo, at.x - height * 0.8, at.y - height * 0.8, height * 1.6, height * 1.6)
        ctx.restore()
      }
      if (mythic) drawRays(ctx, at, window.innerHeight * 0.85, stage.colors, lit, t)
    },
    follow(point) {
      at = point
    },
    land(rect) {
      landed = rect
    },
    end() {
      ended = true
    },
  }
}

interface Crack {
  points: Point[]
  width: number
  at: number
  color: VfxColorKey
}

function splitGround(x: number, y: number, angle: number, length: number, width: number, at: number, color: VfxColorKey, out: Crack[]): void {
  const points: Point[] = [{ x, y }]
  for (let i = 1; i <= 6; i++) {
    angle += between(-0.5, 0.5)
    x += (Math.cos(angle) * length) / 6
    y += (Math.sin(angle) * length * 0.62) / 6
    points.push({ x, y })
    if (i > 1 && i < 6 && width > 1.6 && Math.random() < 0.45) {
      splitGround(x, y, angle + between(0.5, 1) * (Math.random() < 0.5 ? -1 : 1), length * 0.4, width * 0.55, at + (i / 6) * 0.12, color, out)
    }
  }
  out.push({ points, width, at, color })
}

const CRACKS_S = 1.2

/** Light under the table shows through cracks that spread from the landing, around the cards on it. */
function createCracks(rect: RectLike, colors: readonly VfxColorKey[], avoid: readonly RectLike[]): CanvasAct {
  const cracks: Crack[] = []
  for (let i = 0; i < 11; i++) {
    splitGround(rect.left + rect.width / 2, rect.top + rect.height / 2, (i / 11) * TAU + between(-0.2, 0.2), rect.height * between(1.3, 2.5), between(2.4, 4), 0, colors[i % colors.length]!, cracks)
  }
  let t = 0
  return {
    step(dt) {
      t += dt
      return t < CRACKS_S
    },
    draw(ctx) {
      const fade = clamp01(1 - (t - 0.45) / 0.75)
      ctx.save()
      ctx.lineJoin = ctx.lineCap = 'round'
      for (const { points, width, at, color } of cracks) {
        const grown = clamp01((t - at) / 0.13) * (points.length - 1)
        if (grown < 1) continue
        const path = new Path2D()
        path.moveTo(points[0]!.x, points[0]!.y)
        for (let i = 1; i <= grown; i++) path.lineTo(points[i]!.x, points[i]!.y)
        for (const [tone, alpha, scale] of [['shade', 0.8, 2.2], [color, 0.55, 3.4], ['light', 1, 0.7]] as const) {
          ctx.globalCompositeOperation = tone === 'shade' ? 'source-over' : 'lighter'
          ctx.strokeStyle = rgba(resolveVfxRgb(tone), alpha * fade)
          ctx.lineWidth = width * scale
          ctx.stroke(path)
        }
      }
      ctx.globalCompositeOperation = 'destination-out'
      ctx.fillStyle = rgba(resolveVfxRgb('shade'), 1)
      for (const r of avoid) ctx.fillRect(r.left, r.top, r.width, r.height)
      ctx.restore()
    },
  }
}

function createRings(rect: RectLike, { colors, legendary, mythic }: EntranceLook): CanvasAct {
  const at = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
  const rings = colors.map((color, i) => ({ color, reach: rect.height * (mythic ? 5 : 3) * (1 - i * 0.13), width: mythic ? 14 : 8, life: 0.6 }))
  if (legendary) rings.push({ color: 'gold', reach: rect.height * 2, width: 5, life: 0.4 })
  let t = 0
  return {
    step(dt) {
      t += dt
      return t < 0.6
    },
    draw(ctx) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.strokeStyle = rgba(resolveVfxRgb(legendary ? 'gold' : colors[0]!), clamp01(1 - t / 0.5))
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.roundRect(rect.left - 2, rect.top - 2, rect.width + 4, rect.height + 4, 8)
      ctx.stroke()
      for (const { color, reach, width, life } of rings) {
        const u = t / life
        if (u >= 1) continue
        const radius = rect.height * 0.5 + easeOut(u) * reach
        ctx.strokeStyle = rgba(resolveVfxRgb(color), 1 - u)
        ctx.lineWidth = width * (1 - u)
        ctx.beginPath()
        ctx.ellipse(at.x, at.y, radius, radius * 0.6, 0, 0, TAU)
        ctx.stroke()
      }
      ctx.restore()
    },
  }
}

/** The card hits the table: a flash, dust, sparks and rings, and cracks under a mythic. */
export function landEntrance(rect: RectLike, look: EntranceLook, avoid: readonly RectLike[], emit: EmitSprite): CanvasAct[] {
  const { colors, legendary, mythic } = look
  const force = mythic ? 1 : 0.6
  const h = rect.height
  const x = rect.left + rect.width / 2
  const y = rect.top + h / 2
  emit('glow', 'light', x, y, h * 2.2, h * 5 * (0.4 + force), 0.2, { alpha: 0.95 })
  for (const color of colors) emit('glow', color, x, y, h * 2, h * 7 * (0.3 + force), 0.55, { alpha: (0.55 * (0.3 + force)) / Math.sqrt(colors.length) })
  for (let i = Math.round(24 * force); i > 0; i--) {
    const a = between(0, TAU)
    emit('puff', 'ash', x + Math.cos(a) * rect.width * 0.5, y + Math.sin(a) * h * 0.45, 40, 150 * (0.4 + force), between(0.5, 1), {
      vx: Math.cos(a) * between(180, 520) * force, vy: Math.sin(a) * between(90, 280) * force, drag: 0.91, alpha: 0.6, rot: a, variant: i % 4,
    })
  }
  for (let i = Math.round(100 * force); i > 0; i--) {
    const a = between(0, TAU)
    const v = between(150, 900) * (0.4 + force)
    const color: VfxColorKey = Math.random() < 0.35 ? 'light' : legendary && Math.random() < 0.5 ? 'gold' : pick(colors)
    emit('glow', color, x, y, between(5, 15), 1, between(0.35, 1), { vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - between(0, 220) * force, gravity: 620, drag: 0.96 })
  }
  return mythic ? [createRings(rect, look), createCracks(rect, colors, avoid)] : [createRings(rect, look)]
}

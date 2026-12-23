import { resolveVfxRgb, rgba, type VfxColorKey } from './vfxPalette'
import { getSprite } from './vfxSprites'
import type { Point, RectLike } from './vfxEngine'

/** Runs until it returns false; `dt` is in seconds. */
export type SpellJob = (dt: number) => boolean

export interface Vine {
  points: Point[]
  /** How much of it has grown, 0..1. */
  grow: number
  alpha: number
  width: number
  colors: readonly [VfxColorKey, VfxColorKey, VfxColorKey]
  thorns: boolean
}

export interface Wash {
  rect: RectLike
  color: VfxColorKey
  alpha: number
  life: number
  maxLife: number
  /** Darkens the target instead of lighting it. */
  dark: boolean
}

interface Bolt {
  from: Point
  to: Point
  seed: number
  width: number
}

interface Beam {
  x: number
  y: number
  halfWidth: number
  height: number
  alpha: number
  color: VfxColorKey
}

interface Disc {
  x: number
  y: number
  radius: number
  alpha: number
}

/** Everything a coloured spell draws besides textured sprites: strokes, light columns and the timed work behind them. */
export class SpellLayer {
  readonly vines: Vine[] = []
  readonly washes: Wash[] = []
  /** Redrawn by their job on every step. */
  readonly bolts: Bolt[] = []
  readonly beams: Beam[] = []
  readonly discs: Disc[] = []
  private jobs: SpellJob[] = []
  /** Grows on every clear, so a flight launched before it knows it is over. */
  generation = 0

  run(job: SpellJob): void {
    this.jobs.push(job)
  }

  get size(): number {
    return this.jobs.length + this.vines.length + this.washes.length
  }

  clear(): void {
    this.generation++
    this.jobs = []
    for (const list of [this.vines, this.washes, this.bolts, this.beams, this.discs]) list.length = 0
  }

  step(dt: number): void {
    this.bolts.length = this.beams.length = this.discs.length = 0
    const running = this.jobs
    this.jobs = []
    const kept = running.filter((job) => job(dt))
    this.jobs = [...kept, ...this.jobs]
    for (let i = this.washes.length - 1; i >= 0; i--) {
      const wash = this.washes[i]!
      wash.life += dt
      if (wash.life >= wash.maxLife) this.washes.splice(i, 1)
    }
    for (let i = this.vines.length - 1; i >= 0; i--) {
      if (this.vines[i]!.alpha <= 0) this.vines.splice(i, 1)
    }
  }

  /** Drawn over the board and under the light. */
  drawBody(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    this.drawWashes(ctx, true)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const vine of this.vines) drawVine(ctx, vine)
    ctx.restore()
  }

  drawLight(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    ctx.globalCompositeOperation = 'lighter'
    this.drawWashes(ctx, false)
    for (const beam of this.beams) {
      const image = getSprite('beam', beam.color)
      if (!image) continue
      ctx.globalAlpha = beam.alpha
      ctx.drawImage(image, beam.x - beam.halfWidth, beam.y - beam.height * 0.75, beam.halfWidth * 2, beam.height)
    }
    ctx.globalAlpha = 1
    ctx.lineJoin = 'round'
    for (const bolt of this.bolts) drawBolt(ctx, bolt)
    ctx.restore()
  }

  /** An eclipse covers the light behind it, so it goes last. */
  drawCover(ctx: CanvasRenderingContext2D): void {
    ctx.save()
    for (const disc of this.discs) {
      ctx.globalAlpha = disc.alpha
      ctx.beginPath()
      ctx.arc(disc.x, disc.y, Math.max(0, disc.radius), 0, Math.PI * 2)
      ctx.fillStyle = rgba(resolveVfxRgb('shade'), 1)
      ctx.fill()
      ctx.lineWidth = 9
      ctx.strokeStyle = rgba(resolveVfxRgb('halo'), 0.35)
      ctx.stroke()
      ctx.lineWidth = 4
      ctx.strokeStyle = rgba(resolveVfxRgb('light'), 1)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawWashes(ctx: CanvasRenderingContext2D, dark: boolean): void {
    for (const wash of this.washes) {
      if (wash.dark !== dark) continue
      const { left, top, width, height } = wash.rect
      ctx.fillStyle = rgba(resolveVfxRgb(wash.color), wash.alpha * (1 - wash.life / wash.maxLife))
      ctx.beginPath()
      ctx.roundRect(left, top, width, height, 6)
      ctx.fill()
    }
  }
}

function drawVine(ctx: CanvasRenderingContext2D, vine: Vine): void {
  const last = vine.grow * (vine.points.length - 1)
  ctx.globalAlpha = Math.max(0, vine.alpha)
  vine.colors.forEach((color, layer) => {
    ctx.strokeStyle = rgba(resolveVfxRgb(color), layer === 2 ? 0.6 : 1)
    for (let i = 0; i < last; i++) {
      const p = vine.points[i]!
      const q = vine.points[i + 1]!
      const width = (vine.width * (1 - (0.55 * i) / vine.points.length)) * [1.5, 1, 0.35][layer]!
      ctx.lineWidth = width
      ctx.beginPath()
      ctx.moveTo(p.x, p.y)
      ctx.lineTo(q.x, q.y)
      if (vine.thorns && layer === 1 && i % 5 === 2) {
        ctx.moveTo(p.x, p.y)
        ctx.lineTo(p.x + 3, p.y - 7)
      }
      ctx.stroke()
    }
  })
}

function drawBolt(ctx: CanvasRenderingContext2D, { from, to, seed, width }: Bolt): void {
  let state = seed * 9301 + 7
  const jitter = () => {
    state = (state * 16807 + 11) % 2147483647
    return state / 2147483647 - 0.5
  }
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy) || 1
  const joints = Math.max(3, Math.round(length / 20))
  const path = new Path2D()
  path.moveTo(from.x, from.y)
  for (let i = 1; i < joints; i++) {
    const off = jitter() * 34
    path.lineTo(from.x + (dx * i) / joints - (dy / length) * off, from.y + (dy * i) / joints + (dx / length) * off)
  }
  path.lineTo(to.x, to.y)
  for (const [color, alpha, scale] of [['water', 0.28, 4], ['waterCore', 0.6, 2], ['light', 1, 0.8]] as const) {
    ctx.strokeStyle = rgba(resolveVfxRgb(color), alpha)
    ctx.lineWidth = width * scale
    ctx.stroke(path)
  }
}

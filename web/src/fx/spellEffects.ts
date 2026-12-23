import type { SpellLayer, Vine } from './spellLayer'
import type { Point, RectLike, SpriteMotion } from './vfxEngine'
import type { VfxColorKey } from './vfxPalette'
import type { SpriteKind } from './vfxSprites'

export type EmitSprite = (
  kind: SpriteKind,
  color: VfxColorKey,
  x: number,
  y: number,
  startSize: number,
  endSize: number,
  life: number,
  motion?: SpriteMotion,
) => void

export interface SpellFlight {
  /** The hit shows now: the impact starts on `target`, or where it was last seen. Unseen, it only ends the flight. */
  land: (target?: RectLike | null, seen?: boolean) => void
}

/** Nothing a spell draws outlives its landing by more than this, so the target is readable again (FX-18). */
const CLEAR_AFTER = 0.95
/** Impact sizes below are written for a card this wide. */
const CARD_PX = 130
const TAU = Math.PI * 2

const between = (min: number, max: number) => min + Math.random() * (max - min)
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))
const centreOf = (r: RectLike): Point => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })

function curve(a: Point, ctrl: Point, b: Point, t: number): Point {
  const u = 1 - t
  return { x: u * u * a.x + 2 * u * t * ctrl.x + t * t * b.x, y: u * u * a.y + 2 * u * t * ctrl.y + t * t * b.y }
}

type Colors = VfxColorKey | readonly VfxColorKey[]
type VineColors = Vine['colors']

const FLAME = ['fireCore', 'fire', 'fireDeep'] as const
const ROOT: VineColors = ['vineDark', 'vine', 'leaf']
const BURNT: VineColors = ['shade', 'bark', 'fire']
const LIVING: VineColors = ['vineDark', 'leaf', 'halo']
const ROTTEN: VineColors = ['shade', 'rot', 'spore']
const TIDE: VineColors = ['ink', 'tide', 'waterCore']

/** The drawing hand of one spell: scales to the target, thins out when many fly, and stops in time. */
class Brush {
  /** Seconds since landing; null in flight. */
  landed: number | null = null
  private readonly layer: SpellLayer
  private readonly emit: EmitSprite
  private readonly density: number
  scale = 1

  constructor(layer: SpellLayer, emit: EmitSprite, density: number) {
    this.layer = layer
    this.emit = emit
    this.density = density
  }

  count(n: number): number {
    return Math.max(1, Math.round(n * this.density))
  }

  chance(p: number): boolean {
    return Math.random() < p * this.density
  }

  sprite(kind: SpriteKind, color: VfxColorKey, x: number, y: number, start: number, end: number, life: number, motion: SpriteMotion = {}): void {
    const k = this.scale
    const left = this.landed === null ? life : Math.min(life, CLEAR_AFTER - this.landed)
    if (left <= 0) return
    this.emit(kind, color, x, y, start * k, end * k, left, {
      ...motion,
      vx: (motion.vx ?? 0) * k,
      vy: (motion.vy ?? 0) * k,
      gravity: (motion.gravity ?? 0) * k,
    })
  }

  glow(color: VfxColorKey, p: Point, start: number, end: number, life: number, alpha = 0.7): void {
    this.sprite('glow', color, p.x, p.y, start, end, life, { alpha })
  }

  ring(color: VfxColorKey, p: Point, start: number, end: number, life: number, alpha = 0.7): void {
    this.sprite('ring', color, p.x, p.y, start, end, life, { alpha })
  }

  flame(x: number, y: number, size: number, motion: SpriteMotion & { life?: number; end?: number } = {}): void {
    const { life = between(0.24, 0.45), end = size * 1.6, ...rest } = motion
    this.sprite('puff', 'fire', x, y, size, end, life, {
      ramp: FLAME, additive: true, gravity: -170, drag: 0.92, vRot: between(-3, 3), rot: between(0, TAU), variant: pick([0, 1, 2, 3]), ...rest,
    })
  }

  puff(color: VfxColorKey, x: number, y: number, start: number, end: number, life: number, motion: SpriteMotion = {}): void {
    this.sprite('puff', color, x, y, start, end, life, {
      rot: between(0, TAU), vRot: between(-2, 2), drag: 0.94, variant: pick([0, 1, 2, 3]), ...motion,
    })
  }

  /** Bits thrown outwards from `p`. */
  scatter(
    p: Point,
    kind: SpriteKind,
    colors: Colors,
    n: number,
    speed: number,
    o: { size?: number; end?: number; life?: number; gravity?: number; drag?: number; up?: number; even?: boolean; ramp?: readonly VfxColorKey[] } = {},
  ): void {
    const total = this.count(n)
    const size = o.size ?? 8
    for (let i = 0; i < total; i++) {
      const angle = o.even ? (TAU * i) / total : between(0, TAU)
      const v = o.even ? speed : between(speed * 0.4, speed)
      const life = o.life ?? 0.4
      this.sprite(kind, typeof colors === 'string' ? colors : pick(colors), p.x, p.y, between(size, size * 1.6), o.end ?? 3, between(life, life * 1.6), {
        vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - (o.up ?? 0), gravity: o.gravity ?? 0, drag: o.drag ?? 0.93, rot: angle, vRot: between(-6, 6),
      })
    }
  }

  /** A ring of soft clouds; a negative `speed` closes on the target. */
  cloud(p: Point, color: VfxColorKey, n: number, o: { reach?: number; speed?: number; size?: number; up?: number; alpha?: number; additive?: boolean; ramp?: readonly VfxColorKey[] } = {}): void {
    const total = this.count(n)
    const reach = (o.reach ?? 20) * this.scale
    const speed = o.speed ?? 70
    const size = o.size ?? 45
    for (let i = 0; i < total; i++) {
      const a = (TAU * i) / total
      this.puff(color, p.x + Math.cos(a) * reach, p.y + Math.sin(a) * reach * 0.8, size, size * 2, between(0.5, 0.85), {
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.8 - (o.up ?? 0), alpha: o.alpha ?? 0.9, additive: o.additive ?? false,
      })
    }
  }

  motes(p: Point, color: VfxColorKey, n: number): void {
    for (let i = this.count(n); i > 0; i--) {
      this.sprite('glow', color, p.x + between(-60, 60) * this.scale, p.y + between(-35, 50) * this.scale, between(6, 12), 2, between(0.5, 0.95), {
        vx: between(-25, 25), vy: between(-100, -30), drag: 0.99,
      })
    }
  }

  /** `step` gets 0..1 over `seconds`; the impact's jobs all end before `CLEAR_AFTER`. */
  over(seconds: number, step: (u: number, dt: number) => void, end?: () => void): void {
    let t = 0
    this.layer.run((dt) => {
      t += dt
      const u = Math.min(1, t / seconds)
      step(u, dt)
      if (u < 1) return true
      end?.()
      return false
    })
  }

  after(seconds: number, then: () => void): void {
    this.over(seconds, () => {}, then)
  }

  pillar(p: Point, color: VfxColorKey, seconds = 0.45): void {
    this.over(seconds, (u) => {
      this.layer.beams.push({
        ...p, color, height: 210 * this.scale, alpha: (1 - u) ** 0.7,
        halfWidth: (56 * Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.6 + 2) * this.scale,
      })
    })
  }

  bolt(from: Point, to: Point, seed: number, width: number): void {
    this.layer.bolts.push({ from, to, seed, width })
  }

  /** The sun of a white and black spell: opens, holds, closes. */
  eclipse(p: Point): void {
    const full = 44 * this.scale
    this.over(0.62, (u) => {
      const radius = u < 0.3 ? full * (1 - (1 - u / 0.3) ** 3) : u < 0.65 ? full : full * (1 - ((u - 0.65) / 0.35) ** 2)
      this.layer.discs.push({ ...p, radius, alpha: u < 0.65 ? 1 : 1 - (u - 0.65) / 0.35 })
    })
  }

  wash(rect: RectLike, color: VfxColorKey, alpha: number, dark: boolean): void {
    this.layer.washes.push({ rect, color, alpha, dark, life: 0, maxLife: 0.42 })
  }

  vine(points: Point[], colors: VineColors, width: number, thorns = false): Vine {
    const vine: Vine = { points, grow: 0, alpha: 1, width, colors, thorns }
    this.layer.vines.push(vine)
    return vine
  }

  fade(vines: Vine[], seconds: number): void {
    this.over(seconds, (u) => vines.forEach((vine) => { vine.alpha = 1 - u }))
  }

  /** Thin roots grow around the target, stay a moment and let go. */
  surround(p: Point, rect: RectLike, colors: VineColors, o: { wave?: number; thorns?: boolean } = {}): Vine[] {
    const halfW = Math.min(rect.width / 2, 0.55 * CARD_PX * this.scale)
    const halfH = Math.min(rect.height / 2, 0.75 * CARD_PX * this.scale)
    const wraps = Array.from({ length: 6 }, (_, i) => {
      const row = -0.85 + (1.7 * i) / 5
      const side = i % 2 ? 1 : -1
      return this.vine(
        Array.from({ length: 19 }, (_v, j) => {
          const v = j / 18
          return { x: p.x + side * (-halfW - 6 + v * (2 * halfW + 12)), y: p.y + row * halfH + Math.sin(v * 6 + i) * (o.wave ?? 8) + (v - 0.5) * 18 * side }
        }),
        colors, 3.2, o.thorns,
      )
    })
    this.over(0.14, (u) => wraps.forEach((vine) => { vine.grow = u }), () => this.after(0.2, () => this.fade(wraps, 0.25)))
    return wraps
  }
}

interface Path {
  from: Point
  to: Point
}

/** Draws the stretch of the way covered since the last step. */
type Travel = (u: number) => void

interface Recipe {
  travel: (b: Brush, path: Path) => Travel
  impact: (b: Brush, p: Point, rect: RectLike, from: Point) => void
}

type Head = (b: Brush, x: number, y: number) => void

function lob({ from, to }: Path, height: number): Point {
  return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - height }
}

/** Enough steps to leave a trail whatever the distance, one every `spacing` px. */
function stepsFor(length: number, spacing: number): number {
  return Math.min(220, Math.max(50, length / spacing))
}

/** One head per strand, twisting around the way; a single head flies straight along it. */
function braid(heads: readonly Head[], o: { height?: number; twist?: number } = {}): Recipe['travel'] {
  return (b, path) => {
    const { from, to } = path
    const ctrl = lob(path, o.height ?? 70)
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
    const across = { x: -(to.y - from.y) / length, y: (to.x - from.x) / length }
    let done = 0
    return (u) => {
      const steps = Math.ceil((u - done) * b.count(stepsFor(length, 3 + heads.length)))
      for (let i = 0; i < steps; i++) {
        const v = done + ((u - done) * (i + 1)) / steps
        const at = curve(from, ctrl, to, v * v * (2.2 - 1.2 * v))
        heads.forEach((head, j) => {
          const off = heads.length < 2 ? 0 : Math.sin(v * 14 + (j * TAU) / heads.length) * (o.twist ?? 17) * Math.sin(v * Math.PI) ** 0.5
          head(b, at.x + across.x * off, at.y + across.y * off)
        })
      }
      done = u
    }
  }
}

const LANCE_CHARGE = 0.35

/** Light gathers at the spell and then strikes in a straight line. */
function lance(trail: Head): Recipe['travel'] {
  return (b, { from, to }) => {
    for (let i = b.count(14); i > 0; i--) {
      const a = between(0, TAU)
      b.sprite('streak', 'halo', from.x + Math.cos(a) * 50, from.y + Math.sin(a) * 50, 7, 3, 0.14, { vx: -Math.cos(a) * 320, vy: -Math.sin(a) * 320 })
    }
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    let done = 0
    return (u) => {
      const reach = clamp01((u - LANCE_CHARGE) / (1 - LANCE_CHARGE))
      const steps = Math.ceil((reach - done) * b.count(stepsFor(length, 9)))
      for (let i = 0; i < steps; i++) {
        const v = done + ((reach - done) * (i + 1)) / steps
        const x = from.x + (to.x - from.x) * v
        const y = from.y + (to.y - from.y) * v
        b.sprite('streak', 'halo', x, y, 30, 5, 0.24, { rot: Math.atan2(to.y - from.y, to.x - from.x), stretch: 4 })
        trail(b, x, y)
      }
      done = reach
    }
  }
}

/** Roots grow along the way, and let go when the spell has landed. */
function roots(strands: number, colors: VineColors, head: Head): Recipe['travel'] {
  return (b, path) => {
    const ctrl = lob(path, 60)
    const vines = Array.from({ length: strands }, (_, j) =>
      b.vine(
        Array.from({ length: 33 }, (_p, i) => {
          const v = i / 32
          const at = curve(path.from, ctrl, path.to, v)
          const off = Math.sin(v * 9 + j * 2.1) * (9 + 4 * j) * Math.sin(v * Math.PI)
          return { x: at.x + off * 0.4, y: at.y + off }
        }),
        colors, j ? 3 : 5,
      ),
    )
    return (u) => {
      vines.forEach((vine, j) => { vine.grow = Math.min(1, u * (1.12 - j * 0.05)) })
      const tip = vines[0]!.points[Math.floor(vines[0]!.grow * 32)]!
      if (u < 1) head(b, tip.x, tip.y)
      else b.fade(vines, 0.4)
    }
  }
}

const HEADS: Record<string, Head> = {
  W: (b, x, y) => {
    b.sprite('glow', 'halo', x, y, 26, 6, 0.24)
    b.sprite('glow', 'light', x, y, 10, 3, 0.18)
  },
  U: (b, x, y) => {
    b.sprite('glow', 'water', x, y, 32, 8, 0.26, { alpha: 0.65 })
    b.sprite('glow', 'waterCore', x, y, 12, 4, 0.2, { alpha: 0.9 })
    if (b.chance(0.2)) b.sprite('drop', 'water', x, y, 7, 3, 0.35, { vx: between(-40, 40), vy: between(-50, 10), gravity: 500 })
  },
  B: (b, x, y) => {
    b.puff('shade', x + between(-6, 6), y + between(-6, 6), 32, 56, between(0.28, 0.5))
    if (b.chance(0.6)) b.puff('curse', x, y, 30, 50, 0.34, { additive: true })
  },
  R: (b, x, y) => {
    b.flame(x, y, between(24, 40), { end: 12, life: between(0.16, 0.32) })
    b.sprite('glow', 'fire', x, y, 26, 8, 0.16, { alpha: 0.45 })
    if (b.chance(0.25)) b.sprite('streak', 'fire', x, y, 6, 2, 0.32, { vx: between(-110, 110), vy: between(-110, 110), gravity: 260 })
  },
  G: (b, x, y) => {
    b.sprite('glow', 'leaf', x, y, 24, 6, 0.3, { alpha: 0.7 })
    if (b.chance(0.3)) b.sprite('leaf', 'vine', x, y, 12, 7, between(0.35, 0.6), { vx: between(-40, 40), vy: between(-50, 20), gravity: 120, vRot: between(-5, 5) })
  },
}

function explode(b: Brush, p: Point, n: number, speed: number, alpha = 0.9): void {
  for (let i = b.count(n); i > 0; i--) {
    const a = between(0, TAU)
    const v = between(speed * 0.3, speed)
    b.flame(p.x, p.y, between(36, 66), { vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.88, alpha, life: between(0.26, 0.5) })
  }
}

/** Kept short: with three or more colours each one leaves its mark in turn. */
const MARKS: Record<string, Recipe['impact']> = {
  W: (b, p) => {
    b.pillar(p, 'halo', 0.35)
    b.ring('halo', p, 20, 220, 0.34, 0.8)
    b.motes(p, 'halo', 12)
  },
  U: (b, p) => {
    b.ring('water', p, 20, 210, 0.34, 0.9)
    b.glow('water', p, 120, 220, 0.32, 0.6)
    b.scatter(p, 'drop', 'water', 16, 380, { size: 10, end: 5, up: 140, gravity: 900, drag: 0.98 })
  },
  B: (b, p) => {
    b.cloud(p, 'shade', 11, { reach: 55, speed: -80 })
    b.ring('curse', p, 220, 20, 0.34, 0.8)
  },
  R: (b, p) => {
    b.glow('fire', p, 150, 260, 0.34, 0.6)
    explode(b, p, 13, 340)
    b.scatter(p, 'streak', 'fire', 16, 540, { gravity: 500 })
  },
  G: (b, p, rect) => {
    b.surround(p, rect, ROOT)
    b.ring('leaf', p, 20, 200, 0.34)
    b.scatter(p, 'leaf', ['vine', 'leaf'], 13, 260, { size: 12, end: 7, life: 0.5, gravity: 220 })
  },
}

const RECIPES: Record<string, Recipe> = {
  C: {
    travel: braid([(b, x, y) => {
      if (b.chance(0.45)) b.ring('steel', { x, y }, 40, 52, 0.1, 0.8)
      b.sprite('glow', 'steel', x, y, 24, 6, 0.18, { alpha: 0.6 })
      if (b.chance(0.25)) b.sprite('shard', 'steel', x, y, 12, 5, 0.35, { vx: between(-50, 50), vy: between(-50, 50), vRot: between(-6, 6) })
    }], { height: 10 }),
    impact: (b, p, rect) => {
      b.wash(rect, 'steel', 0.5, false)
      for (const [size, life] of [[260, 0.48], [190, 0.36], [120, 0.25]] as const) b.ring('steel', p, 20, size, life, 0.85)
      b.glow('steel', p, 130, 230, 0.28, 0.7)
      b.scatter(p, 'shard', 'steel', 22, 400, { even: true, size: 14, end: 8, gravity: 350 })
    },
  },
  W: {
    travel: lance((b, x, y) => {
      if (b.chance(0.5)) b.sprite('glow', 'halo', x + between(-8, 8), y + between(-8, 8), 9, 2, between(0.35, 0.7), { vy: between(-30, -5) })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'light', 0.5, false)
      b.pillar(p, 'halo', 0.5)
      b.glow('light', p, 150, 240, 0.2, 0.8)
      b.glow('halo', p, 200, 310, 0.45, 0.5)
      b.ring('halo', p, 30, 240, 0.4)
      b.scatter(p, 'streak', 'halo', 16, 420, { even: true, size: 11, life: 0.28 })
      b.motes(p, 'halo', 26)
    },
  },
  U: {
    travel: braid([HEADS.U!, HEADS.U!], { height: 85, twist: 20 }),
    impact: (b, p, rect) => {
      b.wash(rect, 'water', 0.5, false)
      b.ring('water', p, 20, 230, 0.4, 0.8)
      b.ring('waterCore', p, 20, 150, 0.3, 0.8)
      b.glow('waterCore', p, 120, 190, 0.16, 0.8)
      b.glow('water', p, 160, 260, 0.42, 0.55)
      b.scatter(p, 'drop', 'water', 32, 450, { size: 11, end: 5, life: 0.45, up: 170, gravity: 1000, drag: 0.98 })
      b.cloud(p, 'waterCore', 9, { speed: 120, size: 38, alpha: 0.3, additive: true })
    },
  },
  B: {
    travel: (b, path) => {
      let done = 0
      const ctrl = lob(path, -25)
      const length = Math.hypot(path.to.x - path.from.x, path.to.y - path.from.y)
      return (u) => {
        const steps = Math.ceil((u - done) * b.count(stepsFor(length, 8)))
        for (let i = 0; i < steps; i++) {
          const v = done + ((u - done) * (i + 1)) / steps
          const at = curve(path.from, ctrl, path.to, v)
          HEADS.B!(b, at.x + between(-6, 6), at.y + Math.sin(v * 11) * 13)
          b.puff('shade', at.x + between(-9, 9), at.y + Math.sin(v * 11) * 13, 42, 72, between(0.35, 0.6))
        }
        done = u
      }
    },
    impact: (b, p, rect, from) => {
      b.wash(rect, 'shade', 0.65, true)
      b.cloud(p, 'shade', 18, { reach: 72, speed: -140, size: 48 })
      b.glow('curse', p, 230, 70, 0.42, 0.6)
      b.ring('curse', p, 230, 20, 0.38)
      const ctrl = lob({ from: p, to: from }, 60)
      for (let i = b.count(14); i > 0; i--) {
        const start = { x: p.x + between(-40, 40) * b.scale, y: p.y + between(-35, 35) * b.scale }
        b.after(0.08 + i * 0.014, () => b.over(between(0.3, 0.42), (u) => {
          const at = curve(start, ctrl, from, u * u)
          b.sprite('glow', 'curse', at.x, at.y, 18, 3, 0.14, { alpha: 0.9 })
        }))
      }
    },
  },
  R: {
    travel: braid([(b, x, y) => {
      HEADS.R!(b, x, y)
      b.sprite('glow', 'fire', x, y, 78, 40, 0.05, { alpha: 0.3 })
      if (b.chance(0.3)) b.puff('smoke', x, y, 18, 50, between(0.35, 0.65), { alpha: 0.6, vy: -25 })
    }]),
    impact: (b, p, rect) => {
      b.wash(rect, 'fire', 0.45, false)
      b.glow('fireCore', p, 140, 200, 0.1, 0.8)
      b.glow('fire', p, 190, 290, 0.34, 0.45)
      b.ring('fire', p, 30, 220, 0.32, 0.6)
      explode(b, p, 20, 400)
      b.scatter(p, 'streak', 'fire', 28, 620, { life: 0.4, gravity: 640 })
      b.motes(p, 'fire', 12)
      b.cloud(p, 'smoke', 9, { speed: 60, size: 40, up: 50, alpha: 0.7 })
    },
  },
  G: {
    travel: roots(3, ROOT, (b, x, y) => {
      HEADS.G!(b, x, y)
      b.sprite('glow', 'leaf', x, y, 46, 24, 0.07, { alpha: 0.6 })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'leaf', 0.32, false)
      b.surround(p, rect, ROOT, { thorns: true })
      b.glow('leaf', p, 120, 240, 0.38, 0.5)
      b.ring('leaf', p, 30, 210, 0.35, 0.55)
      b.scatter(p, 'leaf', ['vine', 'leaf', 'vineDark'], 24, 320, { size: 12, end: 8, life: 0.6, gravity: 260, up: 60 })
    },
  },
  WU: {
    travel: lance((b, x, y) => {
      if (b.chance(0.8)) b.sprite('shard', 'ice', x + between(-10, 10), y + between(-10, 10), between(8, 18), 4, between(0.28, 0.6), { vy: between(10, 60), vRot: between(-5, 5) })
      b.sprite('glow', 'water', x, y, 38, 10, 0.28, { alpha: 0.4 })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'ice', 0.55, false)
      b.glow('light', p, 140, 230, 0.2, 0.8)
      b.glow('water', p, 170, 280, 0.45, 0.5)
      b.ring('ice', p, 20, 240, 0.38, 0.8)
      b.scatter(p, 'shard', 'ice', 30, 420, { size: 16, end: 8, life: 0.5, gravity: 200 })
      b.scatter(p, 'streak', 'waterCore', 18, 500, { even: true, size: 9, life: 0.24 })
      b.cloud(p, 'steam', 7, { speed: 90, size: 38, alpha: 0.35, additive: true })
    },
  },
  UB: {
    travel: braid([0, 1].map((): Head => (b, x, y) => {
      b.puff('ink', x, y, 32, 58, between(0.3, 0.55))
      b.sprite('glow', 'water', x, y, 20, 5, 0.22, { alpha: 0.55 })
      if (b.chance(0.25)) b.puff('curse', x, y, 26, 44, 0.35, { additive: true, alpha: 0.5 })
    }), { height: 40 }),
    impact: (b, p, rect) => {
      b.wash(rect, 'ink', 0.65, true)
      b.ring('water', p, 230, 20, 0.45)
      let turn = 0
      b.over(0.42, (u, dt) => {
        turn += dt * 16
        const reach = (84 * (1 - u) + 8) * b.scale
        for (let i = 0; i < 3; i++) {
          const a = turn + (i * TAU) / 3
          const x = p.x + Math.cos(a) * reach
          const y = p.y + Math.sin(a) * reach * 0.85
          b.puff('ink', x, y, 48, 60, 0.35)
          b.sprite('glow', 'water', x, y, 28, 6, 0.26, { alpha: 0.85 })
        }
      }, () => {
        b.scatter(p, 'streak', 'water', 12, 300, { size: 7, life: 0.25 })
        b.glow('curse', p, 60, 200, 0.32, 0.6)
      })
    },
  },
  BR: {
    travel: braid([(b, x, y) => {
      b.puff('shade', x + between(-8, 8), y + between(-8, 8), 42, 70, between(0.32, 0.6))
      b.flame(x, y, between(22, 36), { end: 10, life: between(0.16, 0.3) })
      if (b.chance(0.7)) b.sprite('streak', pick(['curse', 'fire']), x, y, 7, 2, between(0.3, 0.55), { vx: between(-150, 150), vy: between(-150, 150), gravity: -120 })
    }]),
    impact: (b, p, rect) => {
      b.wash(rect, 'fireDeep', 0.5, true)
      b.cloud(p, 'shade', 13, { speed: 130, size: 52 })
      b.glow('fireDeep', p, 130, 250, 0.38, 0.7)
      b.glow('curse', p, 190, 310, 0.45, 0.5)
      b.ring('fireDeep', p, 20, 230, 0.34, 0.6)
      explode(b, p, 18, 330)
      b.scatter(p, 'streak', ['curse', 'fire'], 32, 540, { life: 0.42, gravity: -160 })
    },
  },
  RG: {
    travel: roots(3, BURNT, (b, x, y) => {
      for (let i = 0; i < 3; i++) b.flame(x + between(-16, 16), y + between(-8, 16), between(20, 38))
      b.sprite('glow', 'fire', x, y, 60, 24, 0.14, { alpha: 0.5 })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'fire', 0.4, false)
      const wraps = b.surround(p, rect, BURNT, { thorns: true })
      b.over(0.45, () => {
        for (let i = b.count(3); i > 0; i--) {
          const at = pick(pick(wraps).points)
          b.flame(at.x, at.y, between(22, 38), { life: between(0.22, 0.42) })
        }
      })
      b.glow('fire', p, 130, 270, 0.45, 0.5)
      b.ring('fire', p, 20, 220, 0.34, 0.6)
      b.scatter(p, 'streak', ['fire', 'leaf'], 26, 480, { life: 0.36, gravity: 300 })
      b.scatter(p, 'leaf', ['vine', 'bark'], 14, 260, { size: 12, end: 6, life: 0.55, gravity: 180 })
    },
  },
  WG: {
    travel: roots(2, LIVING, (b, x, y) => {
      b.sprite('glow', 'halo', x, y, 46, 12, 0.24, { alpha: 0.5 })
      if (b.chance(0.5)) b.sprite('petal', 'bloom', x, y, 12, 8, 0.6, { vx: between(-40, 40), vy: between(-60, 0), gravity: 80, vRot: 3 })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'halo', 0.35, false)
      const wraps = b.surround(p, rect, LIVING)
      b.after(0.08, () => {
        for (let i = 0; i < b.count(8); i++) {
          b.after(i * 0.025, () => {
            const at = pick(pick(wraps).points)
            for (let j = 0; j < 6; j++) {
              const a = (TAU * j) / 6
              b.sprite('petal', 'bloom', at.x + Math.cos(a) * 8 * b.scale, at.y + Math.sin(a) * 8 * b.scale, 4, 19, 0.6, { rot: a })
            }
            b.glow('halo', at, 10, 34, 0.55, 0.9)
          })
        }
      })
      b.pillar(p, 'halo', 0.5)
      b.ring('halo', p, 20, 210, 0.38, 0.6)
      b.motes(p, 'halo', 22)
      b.scatter(p, 'petal', 'bloom', 14, 190, { size: 10, end: 7, life: 0.6, up: 60, gravity: 120 })
    },
  },
  WB: {
    travel: braid([HEADS.W!, HEADS.B!], { height: 50 }),
    impact: (b, p, rect) => {
      b.wash(rect, 'shade', 0.6, true)
      b.eclipse(p)
      b.glow('halo', p, 90, 270, 0.6, 0.7)
      b.cloud(p, 'shade', 11, { reach: 70, speed: -60 })
      const rays = b.count(20)
      for (let i = 0; i < rays; i++) {
        const a = (TAU * i) / rays
        b.after(0.08 + Math.random() * 0.2, () =>
          b.sprite('streak', 'halo', p.x + Math.cos(a) * 48 * b.scale, p.y + Math.sin(a) * 48 * b.scale, 10, 2, 0.4, { vx: Math.cos(a) * 230, vy: Math.sin(a) * 230, drag: 0.93 }))
      }
      b.after(0.42, () => {
        b.glow('light', p, 40, 250, 0.32, 0.8)
        b.ring('halo', p, 30, 230, 0.38, 0.8)
      })
    },
  },
  UR: {
    travel: (b, { from, to }) => (u) => {
      const reach = Math.min(1, u * 1.5)
      const tip = { x: from.x + (to.x - from.x) * reach, y: from.y + (to.y - from.y) * reach }
      const flicker = Math.floor(u * 10)
      b.bolt(from, tip, flicker, 4)
      b.bolt(from, tip, flicker + 99, 2)
      b.sprite('glow', 'waterCore', tip.x, tip.y, 56, 28, 0.06)
      if (b.chance(0.8)) b.sprite('streak', pick(['water', 'fire']), tip.x, tip.y, 7, 2, 0.28, { vx: between(-260, 260), vy: between(-260, 260) })
    },
    impact: (b, p, rect) => {
      b.wash(rect, 'waterCore', 0.6, false)
      b.over(0.3, (u) => {
        for (let i = 0; i < 4; i++) {
          const seed = Math.floor(u * 6) * 7 + i
          const a = (Math.sin(seed * 12.9) * 43758) % TAU
          b.bolt(p, { x: p.x + Math.cos(a) * 85 * b.scale, y: p.y + Math.sin(a) * 70 * b.scale }, seed, 2.2)
        }
      })
      b.glow('waterCore', p, 150, 230, 0.13, 0.9)
      b.glow('water', p, 170, 280, 0.36, 0.55)
      b.glow('fire', p, 90, 190, 0.34, 0.6)
      b.scatter(p, 'streak', ['water', 'fire'], 34, 620, { life: 0.3, gravity: 400 })
      b.cloud(p, 'steam', 11, { speed: 75, size: 42, up: 75, alpha: 0.35, additive: true })
    },
  },
  BG: {
    travel: roots(3, ROTTEN, (b, x, y) => {
      b.puff('shade', x, y, 28, 52, 0.45)
      b.sprite('glow', 'spore', x + between(-12, 12), y + between(-12, 12), 10, 2, between(0.45, 0.9), { vx: between(-20, 20), vy: between(-40, -5) })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'rot', 0.55, true)
      b.surround(p, rect, ROTTEN, { thorns: true, wave: 12 })
      b.cloud(p, 'spore', 11, { speed: 60, size: 44, alpha: 0.3, additive: true })
      b.cloud(p, 'shade', 8, { speed: 40, size: 42, alpha: 0.7 })
      b.glow('spore', p, 90, 200, 0.42, 0.3)
      b.motes(p, 'spore', 28)
      b.scatter(p, 'glow', 'spore', 14, 240, { size: 9, life: 0.55, drag: 0.9 })
    },
  },
  WR: {
    travel: lance((b, x, y) => {
      b.flame(x + between(-8, 8), y + between(-8, 8), between(24, 42), { life: between(0.2, 0.42), alpha: 0.85 })
    }),
    impact: (b, p, rect) => {
      b.wash(rect, 'fireCore', 0.5, false)
      b.pillar(p, 'fire', 0.5)
      b.glow('fireCore', p, 150, 230, 0.15, 0.8)
      b.glow('fire', p, 190, 310, 0.45, 0.45)
      b.ring('halo', p, 20, 230, 0.35)
      explode(b, p, 18, 230)
      b.scatter(p, 'streak', ['halo', 'fire'], 32, 640, { even: true, size: 9, life: 0.32 })
      b.motes(p, 'fire', 16)
    },
  },
  UG: {
    travel: (b, path) => {
      const grow = roots(2, TIDE, () => {})(b, path)
      const flow = braid([HEADS.U!, HEADS.U!], { height: 60 })(b, path)
      return (u) => { grow(u); flow(u) }
    },
    impact: (b, p, rect) => {
      b.wash(rect, 'tide', 0.45, false)
      b.surround(p, rect, TIDE, { wave: 14 })
      b.scatter(p, 'drop', 'water', 24, 400, { size: 10, end: 5, life: 0.45, up: 180, gravity: 900, drag: 0.98 })
      b.ring('water', p, 20, 230, 0.38, 0.8)
      b.ring('leaf', p, 15, 150, 0.3, 0.6)
      b.glow('water', p, 140, 270, 0.45, 0.5)
      b.scatter(p, 'leaf', ['tide', 'leaf'], 12, 220, { size: 11, end: 7, life: 0.55, gravity: 200 })
    },
  },
  WUBRG: {
    travel: braid([...'WUBRG'].map((c) => HEADS[c]!), { height: 80, twist: 24 }),
    impact: (b, p, rect) => {
      b.wash(rect, 'light', 0.55, false)
      b.glow('light', p, 120, 310, 0.28, 0.9)
      b.pillar(p, 'light', 0.5)
      const colors = ['halo', 'water', 'curse', 'fire', 'leaf'] as const
      colors.forEach((color, i) => {
        b.after(i * 0.045, () => b.ring(color, p, 20, 290 - i * 24, 0.45, 0.95))
        b.motes(p, color, 7)
      })
      const rays = b.count(45)
      for (let i = 0; i < rays; i++) {
        const a = (TAU * i) / rays
        b.sprite('streak', colors[i % 5]!, p.x, p.y, 13, 3, 0.42, { vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, drag: 0.92 })
      }
    },
  },
}

const MARK_GAP = 0.08
const WASH_OF: Record<string, VfxColorKey> = { W: 'light', U: 'water', B: 'curse', R: 'fire', G: 'leaf' }

/** Three and four colours: a braid of them all, and each leaves its mark in turn. */
function braided(identity: string): Recipe {
  const letters = [...identity]
  return {
    travel: braid(letters.map((c) => HEADS[c]!)),
    impact: (b, p, rect, from) => {
      b.wash(rect, WASH_OF[letters[0]!]!, 0.35, false)
      letters.forEach((c, i) => b.after(i * MARK_GAP, () => MARKS[c]!(b, p, rect, from)))
    },
  }
}

/** Launches the spell of a colour identity. `density` thins it out when many fly at once. */
export function castSpell(
  layer: SpellLayer,
  emit: EmitSprite,
  from: Point,
  target: RectLike,
  identity: string,
  durationSec: number,
  density: number,
): SpellFlight {
  const recipe = RECIPES[identity] ?? braided(identity)
  const brush = new Brush(layer, emit, density)
  const travel = recipe.travel(brush, { from, to: centreOf(target) })
  const generation = layer.generation
  let landed = false
  let t = 0

  layer.run((dt) => {
    if (landed) return false
    t += dt
    if (t < durationSec) travel(t / durationSec)
    return true
  })

  return {
    land: (now, seen = true) => {
      if (landed || layer.generation !== generation) return
      landed = true
      travel(1)
      if (!seen) return
      const rect = now ?? target
      brush.landed = 0
      brush.scale = Math.min(150, Math.max(78, Math.min(rect.width, rect.height * 1.4))) / CARD_PX
      layer.run((dt) => {
        brush.landed! += dt
        return brush.landed! < CLEAR_AFTER
      })
      recipe.impact(brush, centreOf(rect), rect, from)
    },
  }
}

import type { EmitSprite } from './spellEffects'
import type { VfxColorKey } from './vfxPalette'
import { resolveVfxRgb, rgba } from './vfxPalette'

/** How a card comes apart: broken, burnt, turned to ash, or dissolved into light. */
export type DeathStyle = 'shatter' | 'burn' | 'wither' | 'light'

/** Where a card lies: its centre and its own size, whichever way it is turned. */
export interface BreakBox {
  cx: number
  cy: number
  w: number
  h: number
  /** Tapped: it lies a quarter turn clockwise. */
  rotated: boolean
}

export interface CardBreak {
  readonly pieceCount: number
  /** Returns false once nothing is left of the card. */
  step: (dt: number) => boolean
  draw: (ctx: CanvasRenderingContext2D) => void
}

const TAU = Math.PI * 2
const NOISE_W = 120
const NOISE_H = 168
const between = (min: number, max: number) => min + Math.random() * (max - min)
const clamp01 = (n: number) => Math.min(1, Math.max(0, n))

let noiseField: Float32Array | null = null

/** Smooth noise in 0..1, made once: what tears a card unevenly. */
function noise(): Float32Array {
  if (noiseField) return noiseField
  const field = new Float32Array(NOISE_W * NOISE_H)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  for (const [cells, weight] of [[7, 0.55], [15, 0.3], [30, 0.15]] as const) {
    const side = cells + 2
    const knots = Array.from({ length: side * side * 2 }, Math.random)
    for (let y = 0; y < NOISE_H; y++) {
      for (let x = 0; x < NOISE_W; x++) {
        const u = (x / NOISE_W) * cells
        const v = (y / NOISE_W) * cells
        const i = Math.floor(u)
        const j = Math.floor(v)
        const a = smooth(u - i)
        const b = smooth(v - j)
        const knot = (dx: number, dy: number) => knots[(j + dy) * side + i + dx]!
        field[y * NOISE_W + x]! += weight * ((knot(0, 0) * (1 - a) + knot(1, 0) * a) * (1 - b) + (knot(0, 1) * (1 - a) + knot(1, 1) * a) * b)
      }
    }
  }
  noiseField = field
  return field
}

/** Emits in the card's own coordinates, from its top left corner, turned with it. */
function localEmitter(box: BreakBox, emit: EmitSprite): EmitSprite {
  return (kind, color, x, y, start, end, life, motion) => {
    const dx = x - box.w / 2
    const dy = y - box.h / 2
    emit(kind, color, box.cx + (box.rotated ? -dy : dx), box.cy + (box.rotated ? dx : dy), start, end, life, motion)
  }
}

function enterBox(ctx: CanvasRenderingContext2D, box: BreakBox): void {
  ctx.translate(box.cx, box.cy)
  if (box.rotated) ctx.rotate(Math.PI / 2)
  ctx.translate(-box.w / 2, -box.h / 2)
}

type Corner = readonly [number, number]

interface Shard {
  corners: readonly [Corner, Corner, Corner]
  cx: number
  cy: number
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  spin: number
  turn: number
  tumble: number
  reach: number
  cracked: boolean
}

function cutShards(w: number, h: number, density: number): Shard[] {
  const cols = Math.max(2, Math.round(5 * density))
  const rows = Math.max(3, Math.round(7 * density))
  const knots: Corner[] = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const wobble = (edge: boolean, cells: number) => (edge ? 0 : between(-0.33, 0.33) / cells)
      knots.push([(i / cols + wobble(i % cols === 0, cols)) * w, (j / rows + wobble(j % rows === 0, rows)) * h])
    }
  }
  const hit = { x: w * 0.52, y: h * 0.42 }
  const shards: Shard[] = []
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const at = j * (cols + 1) + i
      const [a, b, d, e] = [knots[at]!, knots[at + 1]!, knots[at + cols + 1]!, knots[at + cols + 2]!]
      for (const corners of Math.random() < 0.5 ? [[a, b, e], [a, e, d]] as const : [[a, b, d], [b, e, d]] as const) {
        const cx = (corners[0][0] + corners[1][0] + corners[2][0]) / 3
        const cy = (corners[0][1] + corners[1][1] + corners[2][1]) / 3
        const reach = Math.hypot(cx - hit.x, cy - hit.y) + 10
        const speed = between(0.2, 1.4) * w * (0.55 + reach / w)
        shards.push({
          corners, cx, cy, x: cx, y: cy, reach,
          vx: ((cx - hit.x) / reach) * speed,
          vy: ((cy - hit.y) / reach) * speed - between(0.1, 0.6) * w,
          angle: 0, spin: between(-5, 5), turn: 0, tumble: between(-9, 9), cracked: Math.random() < 0.4,
        })
      }
    }
  }
  return shards
}

const CRACK_S = 0.11
const SHATTER_S = 0.88

function shatter(picture: HTMLCanvasElement | null, box: BreakBox, emit: EmitSprite, density: number): CardBreak {
  const { w, h } = box
  const shards = cutShards(w, h, density)
  let t = 0
  let burst = false
  return {
    pieceCount: shards.length,
    step(dt) {
      t += dt
      if (t < CRACK_S) return true
      if (!burst) {
        burst = true
        const [x, y] = [w * 0.52, h * 0.42]
        emit('glow', 'fireCore', x, y, w * 0.6, w * 1.7, 0.15, { alpha: 0.8 })
        emit('glow', 'fire', x, y, w * 0.6, w * 2, 0.34, { alpha: 0.3 })
        for (let i = Math.round(9 * density); i > 0; i--) {
          const a = between(0, TAU)
          emit('puff', 'ash', x + Math.cos(a) * w * 0.2, y + Math.sin(a) * h * 0.2, w * 0.3, w * 0.75, between(0.45, 0.75), {
            vx: Math.cos(a) * 110, vy: Math.sin(a) * 100, drag: 0.92, alpha: 0.7, variant: i % 4, rot: a,
          })
        }
        for (let i = Math.round(26 * density); i > 0; i--) {
          const a = between(0, TAU)
          const v = between(60, 360)
          emit('streak', 'halo', x, y, 6, 2, between(0.3, 0.65), { vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: 600, drag: 0.95 })
        }
      }
      for (const s of shards) {
        s.vy += 4.4 * w * dt
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.angle += s.spin * dt
        s.turn += s.tumble * dt
      }
      return t < SHATTER_S
    },
    draw(ctx) {
      if (!picture) return
      ctx.save()
      enterBox(ctx, box)
      if (t < CRACK_S) {
        const u = t / CRACK_S
        ctx.translate(between(-u, u) * 2, between(-u, u) * 2)
        ctx.drawImage(picture, 0, 0, w, h)
        ctx.strokeStyle = rgba(resolveVfxRgb('light'), u)
        ctx.lineWidth = 1.2
        ctx.beginPath()
        for (const { corners, reach, cracked } of shards) {
          if (!cracked || reach > u * h) continue
          ctx.moveTo(...corners[0])
          ctx.lineTo(...corners[1])
          ctx.lineTo(...corners[2])
        }
        ctx.stroke()
      } else {
        const fade = clamp01(2.2 * (1 - (t - CRACK_S) / (SHATTER_S - CRACK_S)))
        ctx.lineWidth = 0.8
        for (const s of shards) {
          const facing = Math.cos(s.turn)
          ctx.save()
          ctx.globalAlpha = fade
          ctx.translate(s.x, s.y)
          ctx.rotate(s.angle)
          ctx.scale(facing, 1)
          ctx.beginPath()
          s.corners.forEach(([x, y], i) => (i ? ctx.lineTo(x - s.cx, y - s.cy) : ctx.moveTo(x - s.cx, y - s.cy)))
          ctx.closePath()
          ctx.strokeStyle = rgba(resolveVfxRgb('light'), 0.5)
          ctx.stroke()
          ctx.clip()
          ctx.drawImage(picture, -s.cx, -s.cy, w, h)
          if (facing < 0) {
            ctx.fillStyle = rgba(resolveVfxRgb('shade'), 0.3)
            ctx.fillRect(-w, -h, w * 2, h * 2)
          }
          ctx.restore()
        }
      }
      ctx.restore()
    },
  }
}

interface Scratch {
  mask: CanvasRenderingContext2D
  rim: CanvasRenderingContext2D
  maskData: ImageData
  rimData: ImageData
  card: CanvasRenderingContext2D
}

let scratch: Scratch | null | undefined

/** Work canvases shared by every card that is being eaten away; null where there is no 2D canvas. */
function getScratch(): Scratch | null {
  if (scratch !== undefined) return scratch
  const make = (w: number, h: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    return canvas.getContext('2d')
  }
  const mask = make(NOISE_W, NOISE_H)
  const rim = make(NOISE_W, NOISE_H)
  const card = make(1, 1)
  scratch = mask && rim && card
    ? { mask, rim, card, maskData: mask.createImageData(NOISE_W, NOISE_H), rimData: rim.createImageData(NOISE_W, NOISE_H) }
    : null
  return scratch
}

interface Eating {
  seconds: number
  /** Order in which the card goes, 0 first, by place on the card. */
  order: (x: number, y: number) => number
  rim: VfxColorKey
  rimWidth: number
  /** How brightly the edge glows; above 1 it is laid twice. */
  glow: number
  /** The blend that ages the picture as it goes. */
  age: (ctx: CanvasRenderingContext2D, w: number, h: number, u: number) => void
  throwOff: (emit: EmitSprite, x: number, y: number, w: number) => void
}

/** How far behind the front the card still shows it. */
const EDGE_REACH = 0.1
const LOOKS = 128

/** Packed pixels by distance to the front: how much of the card is left, and how its edge glows. */
function edgeLooks([r, g, b]: readonly [number, number, number], width: number): { mask: Uint32Array; rim: Uint32Array } {
  const mask = new Uint8ClampedArray(LOOKS * 4)
  const rim = new Uint8ClampedArray(LOOKS * 4)
  for (let i = 0; i < LOOKS; i++) {
    const v = (i / (LOOKS - 1)) * EDGE_REACH
    const heat = i > 0 && v < width ? 1 - v / width : 0
    mask[i * 4 + 3] = v * 24 * 255
    rim.set([r, g * (0.45 + heat * 0.55), b * (0.4 + heat * 0.6), heat * 255], i * 4)
  }
  return { mask: new Uint32Array(mask.buffer), rim: new Uint32Array(rim.buffer) }
}

/** Burning and withering: an uneven front eats the card, glowing along its edge. */
function eatenAway(picture: HTMLCanvasElement | null, box: BreakBox, emit: EmitSprite, density: number, o: Eating): CardBreak {
  const { w, h } = box
  const going = noise().map((grain, i) => grain * 0.5 + o.order((i % NOISE_W) / NOISE_W, Math.floor(i / NOISE_W) / NOISE_H) * 0.5)
  let t = 0
  const front = () => (t / o.seconds) * 1.2 - 0.1
  return {
    pieceCount: 1,
    step(dt) {
      t += dt
      for (let i = Math.round(70 * density); i > 0; i--) {
        const x = Math.floor(Math.random() * NOISE_W)
        const y = Math.floor(Math.random() * NOISE_H)
        const v = going[y * NOISE_W + x]! - front()
        if (v > 0 && v < 0.05) o.throwOff(emit, (x / NOISE_W) * w, (y / NOISE_H) * h, w)
      }
      return t < o.seconds
    },
    draw(ctx) {
      const work = getScratch()
      if (!picture || !work) return
      const looks = edgeLooks(resolveVfxRgb(o.rim), o.rimWidth)
      const edge = front()
      const mask = new Uint32Array(work.maskData.data.buffer)
      const rim = new Uint32Array(work.rimData.data.buffer)
      for (let i = 0; i < going.length; i++) {
        const v = going[i]! - edge
        const look = v <= 0 ? 0 : v >= EDGE_REACH ? LOOKS - 1 : Math.ceil((v / EDGE_REACH) * (LOOKS - 1))
        mask[i] = looks.mask[look]!
        rim[i] = looks.rim[look]!
      }
      work.mask.putImageData(work.maskData, 0, 0)
      work.rim.putImageData(work.rimData, 0, 0)
      const card = work.card
      if (card.canvas.width !== picture.width || card.canvas.height !== picture.height) {
        card.canvas.width = picture.width
        card.canvas.height = picture.height
      }
      card.globalCompositeOperation = 'copy'
      card.drawImage(picture, 0, 0)
      card.globalCompositeOperation = 'source-atop'
      o.age(card, picture.width, picture.height, t / o.seconds)
      card.globalCompositeOperation = 'destination-in'
      card.drawImage(work.mask.canvas, 0, 0, picture.width, picture.height)
      ctx.save()
      enterBox(ctx, box)
      ctx.drawImage(card.canvas, 0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      for (let glow = o.glow; glow > 0; glow--) {
        ctx.globalAlpha = Math.min(1, glow)
        ctx.drawImage(work.rim.canvas, 0, 0, w, h)
      }
      ctx.restore()
    },
  }
}

const BURN: Eating = {
  seconds: 0.8,
  order: (_x, y) => 1 - y,
  rim: 'fireCore',
  rimWidth: 0.085,
  glow: 2,
  age: (ctx, w, h, u) => {
    ctx.fillStyle = rgba(resolveVfxRgb('bark'), u * 0.75)
    ctx.fillRect(0, 0, w, h)
  },
  throwOff: (emit, x, y, w) => {
    emit('puff', 'fire', x, y, w * between(0.14, 0.26), w * 0.08, between(0.18, 0.2), {
      ramp: ['fireCore', 'fire', 'fireDeep'], additive: true, vy: between(-90, -30), vx: between(-15, 15), rot: between(0, TAU), variant: Math.floor(between(0, 4)),
    })
    if (Math.random() < 0.5) emit('streak', 'fire', x, y, 5, 1, 0.2, { vx: between(-50, 50), vy: between(-240, -90), drag: 0.98 })
    if (Math.random() < 0.2) emit('puff', 'smoke', x, y, w * 0.2, w * 0.6, 0.2, { vy: -60, alpha: 0.5 })
  },
}

const WITHER: Eating = {
  seconds: 0.82,
  order: (x, y) => x * 0.75 + y * 0.25,
  rim: 'curse',
  rimWidth: 0.045,
  glow: 0.7,
  age: (ctx, w, h, u) => {
    ctx.fillStyle = rgba(resolveVfxRgb('smoke'), Math.min(0.72, u * 2.4))
    ctx.fillRect(0, 0, w, h)
  },
  throwOff: (emit, x, y, w) => {
    emit('puff', 'ash', x, y, w * between(0.1, 0.2), w * 0.36, 0.18, { vx: between(-130, -40), vy: between(-50, 15), alpha: 0.9, rot: between(0, TAU), variant: Math.floor(between(0, 4)) })
    if (Math.random() < 0.5) emit('glow', 'curse', x, y, w * 0.13, 3, 0.18, { vx: between(-110, -20), vy: between(-60, 10) })
  },
}

const LIGHT_S = 0.92
const TILE_FLIGHT_S = 0.42

interface Tile {
  col: number
  row: number
  leaves: number
  vx: number
  vy: number
  phase: number
}

/** Exile: the card lets go of itself from the top down, in small squares that rise and turn to light. */
function intoLight(picture: HTMLCanvasElement | null, box: BreakBox, emit: EmitSprite, density: number): CardBreak {
  const { w, h } = box
  const field = noise()
  const cols = Math.max(6, Math.round(13 * density))
  const rows = Math.max(8, Math.round(18 * density))
  const tiles: Tile[] = Array.from({ length: cols * rows }, (_, i) => {
    const col = i % cols
    const row = Math.floor(i / cols)
    const grain = field[Math.floor((row / rows) * NOISE_H) * NOISE_W + Math.floor((col / cols) * NOISE_W)]!
    return { col, row, leaves: 0.1 + (row / rows) * 0.2 + grain * 0.22, vx: between(-20, 20), vy: between(-1.9, -0.8) * w, phase: between(0, TAU) }
  })
  let t = 0
  emit('glow', 'halo', w / 2, h / 2, w * 1.4, w * 2.6, 0.5, { alpha: 0.5 })
  return {
    pieceCount: tiles.length,
    step(dt) {
      for (const tile of tiles) {
        if (tile.leaves > t && tile.leaves <= t + dt && Math.random() < 0.55) {
          emit('glow', 'halo', ((tile.col + 0.5) / cols) * w, ((tile.row + 0.5) / rows) * h, 9, 2, between(0.25, 0.38), { vx: tile.vx, vy: tile.vy * 0.5 })
        }
      }
      t += dt
      return t < LIGHT_S
    },
    draw(ctx) {
      if (!picture) return
      const tw = w / cols
      const th = h / rows
      ctx.save()
      enterBox(ctx, box)
      const light = resolveVfxRgb('light')
      for (const tile of tiles) {
        const flown = t - tile.leaves
        const gone = clamp01(flown / TILE_FLIGHT_S)
        if (gone >= 1) continue
        const size = flown > 0 ? 0.9 * (1 - gone) + 0.1 : 1
        const lift = Math.max(0, flown)
        const x = tile.col * tw + tile.vx * lift + Math.sin(tile.phase + lift * 7) * 14 * lift + (tw * (1 - size)) / 2
        const y = tile.row * th + tile.vy * lift * (0.4 + lift) + (th * (1 - size)) / 2
        const seam = flown > 0 ? 0 : 0.7
        ctx.globalAlpha = 1 - gone
        ctx.drawImage(
          picture,
          (tile.col / cols) * picture.width, (tile.row / rows) * picture.height, picture.width / cols, picture.height / rows,
          x, y, tw * size + seam, th * size + seam,
        )
        if (flown > 0) {
          ctx.fillStyle = rgba(light, Math.min(1, 0.35 + flown * 2.6))
          ctx.fillRect(x, y, tw * size, th * size)
        }
      }
      ctx.restore()
    },
  }
}

/** `picture` may be null (no canvas): the card then leaves only its light and dust. */
export function createCardBreak(picture: HTMLCanvasElement | null, box: BreakBox, style: DeathStyle, emit: EmitSprite, density: number): CardBreak {
  const local = localEmitter(box, emit)
  if (style === 'burn') return eatenAway(picture, box, local, density, BURN)
  if (style === 'wither') return eatenAway(picture, box, local, density, WITHER)
  if (style === 'light') return intoLight(picture, box, local, density)
  return shatter(picture, box, local, density)
}

/** Colour of the wisp that carries a dead card to its pile. */
export const WISP_COLOR: Record<DeathStyle, VfxColorKey> = { shatter: 'halo', burn: 'fire', wither: 'curse', light: 'light' }

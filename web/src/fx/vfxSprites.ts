import { resolveVfxRgb, rgba, type RgbTriplet, type VfxColorKey } from './vfxPalette'

export type SpriteKind = 'glow' | 'streak' | 'puff' | 'ring' | 'leaf' | 'shard' | 'petal' | 'drop' | 'beam'

const SIZE = 128
const RING_SIZE = 256
const WHITE: RgbTriplet = [255, 255, 255]

const cache = new Map<string, HTMLCanvasElement>()

function softBlob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: RgbTriplet, alpha: number): void {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, rgba(rgb, alpha))
  grad.addColorStop(0.45, rgba(rgb, alpha * 0.45))
  grad.addColorStop(1, rgba(rgb, 0))
  ctx.fillStyle = grad
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

/** Overlapping soft lobes with bites taken out, so no puff reads as a circle. */
function paintPuff(ctx: CanvasRenderingContext2D, rgb: RgbTriplet): void {
  const scatter = (count: number, near: number, far: number, small: number, big: number, alpha: number) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const reach = SIZE * (near + Math.random() * (far - near))
      const radius = SIZE * (small + Math.random() * (big - small))
      softBlob(ctx, SIZE / 2 + Math.cos(angle) * reach, SIZE / 2 + Math.sin(angle) * reach, radius, rgb, alpha)
    }
  }
  scatter(22, 0, 0.24, 0.09, 0.23, 0.22)
  ctx.globalCompositeOperation = 'destination-out'
  scatter(9, 0.12, 0.42, 0.05, 0.13, 0.65)
}

function paintStreak(ctx: CanvasRenderingContext2D, rgb: RgbTriplet): void {
  ctx.translate(SIZE / 2, SIZE / 2)
  ctx.scale(1, 0.13)
  softBlob(ctx, 0, 0, SIZE / 2, rgb, 1)
  softBlob(ctx, SIZE * 0.14, 0, SIZE * 0.3, WHITE, 1)
}

function paintRing(ctx: CanvasRenderingContext2D, rgb: RgbTriplet): void {
  const c = RING_SIZE / 2
  const grad = ctx.createRadialGradient(c, c, c * 0.6, c, c, c)
  grad.addColorStop(0, rgba(rgb, 0))
  grad.addColorStop(0.72, rgba(rgb, 0.5))
  grad.addColorStop(0.82, rgba(WHITE, 0.85))
  grad.addColorStop(1, rgba(rgb, 0))
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, RING_SIZE, RING_SIZE)
}

/** Shapes drawn pointing right, so a rotation of 0 flies them head first. */
function paintBlade(ctx: CanvasRenderingContext2D, rgb: RgbTriplet, belly: number, waist: number, edge: number): void {
  const c = SIZE / 2
  const grad = ctx.createLinearGradient(0, c, SIZE, c)
  grad.addColorStop(0, rgba(WHITE, 1))
  grad.addColorStop(edge, rgba(rgb, 1))
  grad.addColorStop(1, rgba(rgb, 0.85))
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.moveTo(SIZE * 0.05, c)
  ctx.quadraticCurveTo(SIZE * waist, c - SIZE * belly, SIZE * 0.95, c)
  ctx.quadraticCurveTo(SIZE * waist, c + SIZE * belly, SIZE * 0.05, c)
  ctx.fill()
  ctx.strokeStyle = rgba(WHITE, 0.55)
  ctx.lineWidth = SIZE * 0.02
  ctx.beginPath()
  ctx.moveTo(SIZE * 0.05, c)
  ctx.lineTo(SIZE * 0.95, c)
  ctx.stroke()
}

function paintDrop(ctx: CanvasRenderingContext2D, rgb: RgbTriplet): void {
  const c = SIZE / 2
  const grad = ctx.createRadialGradient(SIZE * 0.4, SIZE * 0.38, 2, c, c, SIZE * 0.4)
  grad.addColorStop(0, rgba(WHITE, 1))
  grad.addColorStop(0.4, rgba(rgb, 0.85))
  grad.addColorStop(1, rgba(rgb, 0.1))
  ctx.fillStyle = grad
  ctx.beginPath()
  ctx.arc(c, c, SIZE * 0.4, 0, Math.PI * 2)
  ctx.fill()
}

/** A column of light: soft at the sides, faded at the top and at the foot. */
function paintBeam(ctx: CanvasRenderingContext2D, rgb: RgbTriplet): void {
  const across = ctx.createLinearGradient(0, 0, SIZE, 0)
  across.addColorStop(0, rgba(rgb, 0))
  across.addColorStop(0.35, rgba(rgb, 0.55))
  across.addColorStop(0.5, rgba(WHITE, 1))
  across.addColorStop(0.65, rgba(rgb, 0.55))
  across.addColorStop(1, rgba(rgb, 0))
  ctx.fillStyle = across
  ctx.fillRect(0, 0, SIZE, SIZE)
  const along = ctx.createLinearGradient(0, 0, 0, SIZE)
  along.addColorStop(0, rgba(WHITE, 0))
  along.addColorStop(0.45, rgba(WHITE, 1))
  along.addColorStop(0.86, rgba(WHITE, 1))
  along.addColorStop(1, rgba(WHITE, 0))
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = along
  ctx.fillRect(0, 0, SIZE, SIZE)
}

/** Pre-rendered particle texture, or null where there is no 2D canvas. */
export function getSprite(kind: SpriteKind, color: VfxColorKey, variant = 0): HTMLCanvasElement | null {
  const key = `${kind}:${color}:${variant}`
  const cached = cache.get(key)
  if (cached) return cached
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = kind === 'ring' ? RING_SIZE : SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const rgb = resolveVfxRgb(color)
  if (kind === 'glow') softBlob(ctx, SIZE / 2, SIZE / 2, SIZE / 2, rgb, 1)
  else if (kind === 'puff') paintPuff(ctx, rgb)
  else if (kind === 'streak') paintStreak(ctx, rgb)
  else if (kind === 'leaf') paintBlade(ctx, rgb, 0.32, 0.5, 0.12)
  else if (kind === 'shard') paintBlade(ctx, rgb, 0.2, 0.35, 0.6)
  else if (kind === 'petal') paintBlade(ctx, rgb, 0.45, 0.6, 0.5)
  else if (kind === 'drop') paintDrop(ctx, rgb)
  else if (kind === 'beam') paintBeam(ctx, rgb)
  else paintRing(ctx, rgb)
  cache.set(key, canvas)
  return canvas
}

export function clearSpriteCache(): void {
  cache.clear()
}

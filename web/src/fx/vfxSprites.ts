import { resolveVfxRgb, rgba, type RgbTriplet, type VfxColorKey } from './vfxPalette'

export type SpriteKind = 'glow' | 'streak' | 'puff' | 'ring'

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
  else paintRing(ctx, rgb)
  cache.set(key, canvas)
  return canvas
}

export function clearSpriteCache(): void {
  cache.clear()
}

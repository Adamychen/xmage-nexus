const FULL_WEIGHT_DAMAGE = 10

/** How heavy a hit looks: 0 for no known damage, 1 from ten damage up. */
export function hitWeight(damage: number | string | null | undefined): number {
  const amount = typeof damage === 'number' ? damage : parseInt(String(damage ?? ''), 10)
  if (!Number.isFinite(amount) || amount <= 0) return 0
  return Math.min(1, amount / FULL_WEIGHT_DAMAGE)
}

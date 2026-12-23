const WUBRG = ['W', 'U', 'B', 'R', 'G'] as const

/** The colours of a spell as letters in WUBRG order, without repeats; `C` when it has none. */
export function spellIdentity(colors: readonly string[]): string {
  const present = new Set(colors.map((c) => c.toUpperCase()))
  return WUBRG.filter((c) => present.has(c)).join('') || 'C'
}

/** The 32 colour identities, from fewest colours to most. */
export const ALL_IDENTITIES: string[] = Array.from({ length: 32 }, (_, mask) =>
  spellIdentity(WUBRG.filter((_c, bit) => mask & (1 << bit))),
).sort((a, b) => Number(b === 'C') - Number(a === 'C') || a.length - b.length)

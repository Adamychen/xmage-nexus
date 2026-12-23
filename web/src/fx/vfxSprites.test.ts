import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearVfxPaletteCache } from './vfxPalette'
import { clearSpriteCache, getSprite } from './vfxSprites'

function stubContext(available: boolean) {
  const gradient = { addColorStop: () => {} }
  const ctx = new Proxy({}, { get: (_, key) => (key === 'createRadialGradient' ? () => gradient : () => {}), set: () => true })
  return vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue((available ? ctx : null) as never)
}

describe('vfxSprites', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    clearSpriteCache()
  })

  it('returns the same canvas for the same key and a new one after the palette changes', () => {
    stubContext(true)
    const puff = getSprite('puff', 'ash', 1)
    expect(puff).toBeInstanceOf(HTMLCanvasElement)
    expect(getSprite('puff', 'ash', 1)).toBe(puff)
    expect(getSprite('puff', 'ash', 2)).not.toBe(puff)
    expect(getSprite('glow', 'ash', 1)).not.toBe(puff)
    clearVfxPaletteCache()
    expect(getSprite('puff', 'ash', 1)).not.toBe(puff)
  })

  it('gives null without a 2D context', () => {
    stubContext(false)
    expect(getSprite('streak', 'gold')).toBeNull()
  })
})

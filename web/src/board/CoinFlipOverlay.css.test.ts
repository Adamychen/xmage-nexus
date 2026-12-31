// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('./CoinFlipOverlay.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

describe('CoinFlipOverlay.css', () => {
  it('FX-9: animates nothing: the timeline alone moves the coin', () => {
    expect(css).toContain('.coin-body')
    expect(css).not.toMatch(/animation|@keyframes|transition/)
  })
})

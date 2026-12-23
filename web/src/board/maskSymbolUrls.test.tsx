import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CounterGlyph from './CounterGlyph'
import KeywordGlyph from './KeywordGlyph'

/** The desktop build serves its stylesheets from here (`base: './'` in vite.config.ts). */
const STYLESHEET = new URL('assets/index.css', document.baseURI).href

/** Where the browser looks for a `url()` that reaches a stylesheet through a custom property. */
function requestedFrom(stylesheet: string, el: HTMLElement | null, property: string): string {
  const value = el?.style.getPropertyValue(property) ?? ''
  const url = /^url\("(.*)"\)$/.exec(value)?.[1]
  if (!url) throw new Error(`${property} holds no url(): "${value}"`)
  return new URL(url, stylesheet).href
}

describe.each(['./', '/'])('symbols painted through a mask, built with base "%s"', (base) => {
  beforeEach(() => {
    vi.stubEnv('BASE_URL', base)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllEnvs()
  })

  it('BRD-47: a keyword symbol is requested from the page, not from the folder of the stylesheet', () => {
    const { container } = render(<KeywordGlyph id="flying" category="evasion" />)
    expect(requestedFrom(STYLESHEET, container.querySelector('.kw-art'), '--kw-art')).toBe(
      new URL('symbols/abilities/flying.svg', document.baseURI).href,
    )
  })

  it('BRD-53: a counter symbol is requested from the page, not from the folder of the stylesheet', () => {
    const { container } = render(<CounterGlyph name="charge" />)
    expect(requestedFrom(STYLESHEET, container.querySelector('.counter-art'), '--counter-art')).toBe(
      new URL('symbols/counters/charge.svg', document.baseURI).href,
    )
  })
})

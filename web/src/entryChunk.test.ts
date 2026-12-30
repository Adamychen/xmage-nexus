// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { MTG_KEYWORDS } from './data/mtgKeywords'

const SRC = fileURLToPath(new URL('.', import.meta.url))
const STATIC_IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?'(\.[^']+)'/gm

function resolveModule(from: string, specifier: string): string | null {
  const base = resolve(dirname(from), specifier)
  return [base, `${base}.ts`, `${base}.tsx`, resolve(base, 'index.ts')].find((f) => /\.\w+$/.test(f) && existsSync(f)) ?? null
}

/** Every module that loads with `entry`: what it imports, without the `import()` ones. */
function loadedWith(entry: string): Set<string> {
  const seen = new Set<string>()
  const pending = [resolve(SRC, entry)]
  for (let file = pending.pop(); file; file = pending.pop()) {
    if (seen.has(file)) continue
    seen.add(file)
    if (!/\.tsx?$/.test(file)) continue
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) {
      const next = resolveModule(file, specifier)
      if (next) pending.push(next)
    }
  }
  return new Set([...seen].map((f) => relative(SRC, f).split('\\').join('/')))
}

const page = loadedWith('main.tsx')

describe('what the page opens with', () => {
  it('TST-11: the token table and the deck catalogue are not in it, and the starter decks are', () => {
    expect(page.size).toBeGreaterThan(200)
    expect([...page]).toContain('decks/starterDeckCatalog.ts')
    expect([...page]).not.toContain('data/tokenImages.generated.json')
    expect([...page]).not.toContain('decks/metaDeckCatalog.ts')
  })

  it('TST-11: the keyword catalogue carries only what the client reads', () => {
    const fields = new Set(MTG_KEYWORDS.flatMap((k) => Object.keys(k)))
    expect([...fields].sort()).toEqual(['category', 'icon', 'id', 'name', 'parameterRegex', 'ruleSnippet', 'type'])
  })

  it('CRD-21: the game brings the token table with it, and nothing loads its screen without the table', () => {
    const game = loadedWith('game/gameChunk.ts')
    expect([...game]).toContain('game/GameScreen.tsx')
    expect([...game]).toContain('data/tokenImages.generated.json')
    const app = readFileSync(resolve(SRC, 'App.tsx'), 'utf8')
    expect(app).toContain("lazy(() => import('./game/gameChunk'))")
    expect(app).not.toContain("import('./game/GameScreen')")
  })
})

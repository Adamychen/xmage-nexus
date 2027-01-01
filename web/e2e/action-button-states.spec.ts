import { test, expect } from './fixtures'
import { fakeOnly } from './support/fake-mode'
import { dismissSetupWizard } from './support/start-game'
import { richCommanderGame, showGame } from './support/rich-game'
import { de } from '../src/i18n/locales/de'
import { en } from '../src/i18n/locales/en'
import { es } from '../src/i18n/locales/es'
import { fr } from '../src/i18n/locales/fr'
import { it as itLocale } from '../src/i18n/locales/it'
import { ja } from '../src/i18n/locales/ja'
import { pt } from '../src/i18n/locales/pt'
import { ru } from '../src/i18n/locales/ru'
import { zhs } from '../src/i18n/locales/zhs'

fakeOnly()

const SETTINGS = { gameUi: 'v1', boardLayout: 'arena', boardLayoutManual: true, smartStops: false, musicEnabled: false }
const LOCALES = { en, es, de, fr, it: itLocale, pt, ru, ja, zhs }
const LONG_NAME = 'WWWWWWWWWWWWWW'

type Raw = Record<string, any>
const FIGHT = [{ attackers: { 'adam-korvold': { id: 'adam-korvold', name: 'Korvold, Fae-Cursed King' } }, blockers: {}, isBlocked: false, defenderId: 'p-mira', defenderName: 'Mira' }]
const STACK = [
  { id: 's-1', name: 'Korvold, Fae-Cursed King', controllerId: 'p-adam' },
  { id: 's-2', name: 'Lightning Bolt', controllerId: 'p-mira' },
]

const own = (step: string, extra: Raw = {}): Raw => ({ ...richCommanderGame({ step }), ...extra })
function theirs(step: string, name: string, extra: Raw = {}): Raw {
  const game = richCommanderGame({ step }) as Raw
  game.players.find((p: Raw) => p.controlled).isActive = false
  const mira = game.players.find((p: Raw) => p.playerId === 'p-mira')
  mira.isActive = true
  mira.name = name
  return { ...game, activePlayerId: 'p-mira', activePlayerName: name, ...extra }
}
function skipping(): Raw {
  const game = own('PRECOMBAT_MAIN')
  game.players.find((p: Raw) => p.controlled).passedUntilEndOfTurn = true
  return game
}
function miraActs(controlled: boolean): Raw {
  const game = theirs('PRECOMBAT_MAIN', LONG_NAME, { priorityPlayerName: LONG_NAME, opponentHands: controlled ? { [LONG_NAME]: {} } : {} })
  game.players.find((p: Raw) => p.controlled).hasPriority = false
  const mira = game.players.find((p: Raw) => p.playerId === 'p-mira')
  mira.hasPriority = true
  mira.priorityTimeLeftSecs = 433
  return game
}

const STATES: Array<[string, Raw]> = [
  ['own, upkeep of turn 1', own('UPKEEP', { turn: 1 })],
  ['own, upkeep', own('UPKEEP')],
  ['own, draw', own('DRAW')],
  ['own, main 1', own('PRECOMBAT_MAIN')],
  ['own, begin combat', own('BEGIN_COMBAT')],
  ['own, attackers', own('DECLARE_ATTACKERS', { combat: FIGHT })],
  ['own, blockers', own('DECLARE_BLOCKERS', { combat: FIGHT })],
  ['own, first strike', own('FIRST_COMBAT_DAMAGE', { combat: FIGHT })],
  ['own, damage', own('COMBAT_DAMAGE', { combat: FIGHT })],
  ['own, end of combat', own('END_COMBAT')],
  ['own, main 2', own('POSTCOMBAT_MAIN')],
  ['stack', richCommanderGame({ stack: STACK }) as Raw],
  ...['UPKEEP', 'DRAW', 'PRECOMBAT_MAIN', 'BEGIN_COMBAT', 'DECLARE_ATTACKERS', 'DECLARE_BLOCKERS', 'COMBAT_DAMAGE', 'END_COMBAT', 'END_TURN']
    .map((step): [string, Raw] => [`theirs, ${step}`, theirs(step, LONG_NAME)]),
  ['active skip', skipping()],
  ['controlled turn', miraActs(true)],
  ['waiting', miraActs(false)],
]

async function layout(page: import('@playwright/test').Page) {
  return page.evaluate(() => {
    const btn = document.querySelector<HTMLElement>('.action-button-container .big-action-btn')!
    const b = btn.getBoundingClientRect()
    // A name or a line cut with an ellipsis counts as its box: the text it hides is not drawn.
    const textRects = (el: Element): DOMRect[] => {
      if (getComputedStyle(el).textOverflow === 'ellipsis') return [el.getBoundingClientRect()]
      return [...el.childNodes].flatMap((node) => {
        if (node instanceof Element) return textRects(node)
        const range = document.createRange()
        range.selectNodeContents(node)
        return [...range.getClientRects()]
      }).filter((r) => r.width > 0 && r.height > 0)
    }
    const linesOf = (el: Element) => {
      let lines = 0
      let bottom = -Infinity
      for (const r of textRects(el).sort((a, z) => a.top - z.top)) {
        if (r.top >= bottom - 2) lines++
        bottom = Math.max(bottom, r.bottom)
      }
      return lines
    }
    const label = btn.querySelector('.action-btn-label')!
    const sub = btn.querySelector('.action-btn-sublabel')
    const name = sub?.querySelector<HTMLElement>('.action-btn-name') ?? null
    const cap = btn.querySelector('.action-btn-shortcut')!.getBoundingClientRect()
    const labelRects = textRects(label)
    const right = Math.max(...labelRects.map((r) => r.right))
    const all = [...labelRects, ...(sub ? textRects(sub) : [])]
    return {
      text: btn.innerText.replace(/\n/g, ' | '),
      size: `${Math.round(b.width)}x${Math.round(b.height * 10) / 10}`,
      labelLines: linesOf(label),
      overCap: cap.width > 0 && right > cap.left + 0.5,
      outside: all.filter((r) => r.right > b.right - 4 || r.left < b.left || r.top < b.top + 2 || r.bottom > b.bottom - 2)
        .map((r) => [r.left - b.left, r.top - b.top, b.right - r.right, b.bottom - r.bottom].map(Math.round).join(',')),
      nameWidth: name ? name.getBoundingClientRect().width : null,
      subLines: sub && !sub.classList.contains('action-waiting-clock') ? linesOf(sub) : 1,
    }
  })
}

for (const vp of [{ label: 'desktop', width: 1600, height: 900 }, { label: 'phone', width: 390, height: 844 }]) {
  test.describe(`action button on the ${vp.label}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    for (const lang of Object.keys(LOCALES)) {
      test(`PRM-25: the action button keeps its size and fits its text in every state (${lang}, ${vp.width}px) @gameui`, async ({ page }) => {
        test.setTimeout(60_000)
        await page.addInitScript((l) => localStorage.setItem('nexus_lang', l), lang)
        await page.goto('/')
        await dismissSetupWizard(page)
        const sizes = new Map<string, string>()
        const problems: string[] = []
        let last = ''
        for (const [name, game] of STATES) {
          await showGame(page, game, SETTINGS)
          const btn = page.locator('.action-button-container .big-action-btn')
          await expect(btn).toBeVisible({ timeout: 10_000 })
          await expect.poll(() => btn.innerText(), { message: `${name} is drawn` }).not.toBe(last)
          last = await btn.innerText()
          const fit = await layout(page)
          sizes.set(name, fit.size)
          const at = `${name}: "${fit.text}"`
          if (fit.labelLines > 2) problems.push(`label on ${fit.labelLines} lines, ${at}`)
          if (fit.subLines > 1) problems.push(`second line wraps, ${at}`)
          if (fit.overCap) problems.push(`label under the key cap, ${at}`)
          if (fit.outside.length) problems.push(`text past the edge (${fit.outside.join(' ')}), ${at}`)
          if (fit.nameWidth != null && fit.nameWidth < 24) problems.push(`no room for the name (${fit.nameWidth}px), ${at}`)
        }
        expect(problems).toEqual([])
        expect([...new Set(sizes.values())], JSON.stringify([...sizes])).toHaveLength(1)
      })
    }
  })
}

test('PRM-25: an added combat leads to "Next phase", and the phase after it is named again @gameui', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('nexus_lang', 'en'))
  await page.goto('/')
  await dismissSetupWizard(page)
  const label = page.locator('.big-action-btn .action-btn-label')
  const walk: Array<[string, string]> = [
    ['END_COMBAT', en.game.go_main2],
    ['POSTCOMBAT_MAIN', en.game.go_end_turn],
    ['BEGIN_COMBAT', en.game.go_attackers],
    ['END_COMBAT', en.game.go_next],
    ['POSTCOMBAT_MAIN', en.game.go_end_turn],
  ]
  for (const [step, text] of walk) {
    await showGame(page, own(step), SETTINGS)
    await expect(label).toHaveText(text)
  }
})

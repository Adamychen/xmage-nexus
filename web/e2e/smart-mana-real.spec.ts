import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { FAKE_MODE } from './dual'
import { startGame } from './support/start-game'
import { framesOf, lastGameView, myBattlefield, opponentPlayer, parseFrames, parseSent, parsedLen, playableInView, sentOf, waitFrame, waitOppLife } from './support/frames'
import { targetOpponent, waitPlayable } from './support/game-screen'
import { DECK } from '../fixtures/deck-names'

test.skip(FAKE_MODE, 'Real only: validates smart mana payment against the GAME_PLAY_MANA prompts the XMage engine actually sends.')

test.setTimeout(240_000)

test('MNA-7: smart mana payment pays a two-color spell without manual clicks (real engine) @real', { tag: '@smart-mana-real' }, async ({ page }) => {
  const { frames, pageErrors, helper } = await startGame(page, { prefix: 'sm', deck: DECK.advanced, simDeck: DECK.aiLands })
  await page.evaluate(() => {
    const store = (globalThis as any).__mageStore
    store.setSetting('manaPayment', { ...store.getState().settings.manaPayment, smart: true })
  })

  const borosId = await waitPlayable(page, 'Boros Charm', { timeoutMs: 60_000, minUntapped: 2, needPlains: true })
  if (!borosId) throw new Error('Boros Charm was not castable in 60s (no untapped Mountain + Plains)')

  const cursor = parsedLen(page)
  const sentBefore = sentOf(page).length
  expect(await helper.playCard(borosId), 'Boros Charm should be cast over WS').toBeTruthy()
  await waitFrame(page, (f) => f.method === 'GAME_CHOOSE_ABILITY', 'GAME_CHOOSE_ABILITY for the Boros Charm mode', 15_000, cursor)
  const modeButton = page.locator('.feedback-dialog .feedback-options').getByRole('button', { name: /4 damage|4 daño|deals 4/i }).first()
  await expect(modeButton, 'Boros Charm "4 damage" mode').toBeVisible({ timeout: 15_000 })
  await modeButton.click()
  const target = await waitFrame(
    page,
    (f) => f.method === 'GAME_TARGET' && !/discard/i.test(String(f.data?.message ?? '')),
    'GAME_TARGET for Boros Charm',
    15_000,
    cursor,
  )
  const lifeBefore = opponentPlayer(lastGameView(parseFrames(framesOf(page))))?.life ?? 20
  await targetOpponent(page, target, 'Boros Charm target', helper)

  await waitOppLife(page, lifeBefore - 4, 'Boros Charm resolved without manual mana clicks', 30_000)

  const view = lastGameView(parseFrames(framesOf(page)))
  const battlefield = myBattlefield(view)
  const tapped = parseSent(sentOf(page).slice(sentBefore))
    .filter((f) => f.action === 'sendPlayerUUID')
    .map((f) => battlefield[String(f.args?.value)]?.name)
  expect(tapped.sort(), 'the client itself should have tapped exactly one Mountain and one Plains').toEqual(['Mountain', 'Plains'])
  expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
  await test.info().attach('ws-frames', { body: frames.map((f) => JSON.stringify(f)).join('\n'), contentType: 'text/plain' })
})

/** Nothing here can be played, so the only sources are the ones each test puts on the table. */
const NO_PLAYS = {
  name: 'Smart mana sources',
  cards: [{ cardName: 'Craw Wurm', setCode: 'M10', cardNumber: '173', amount: 60 }],
  sideboard: [],
}

interface Scenario {
  spell: string
  battlefield: string[]
  graveyard?: string[]
  /** Names of what smart payment has to tap, or an empty list when the payment is the player's. */
  taps: string[]
}

async function pays(page: Page, { spell, battlefield, graveyard, taps }: Scenario): Promise<void> {
  await page.addInitScript((deck) => localStorage.setItem('mage_decks_v2', JSON.stringify([deck])), NO_PLAYS)
  const { helper, pageErrors } = await startGame(page, { prefix: 'sms', deck: NO_PLAYS.name })
  await page.evaluate(() => {
    const store = (globalThis as any).__mageStore
    store.setSetting('manaPayment', { ...store.getState().settings.manaPayment, smart: true })
  })
  const view = () => lastGameView(parseFrames(framesOf(page)))
  const mainPhase = () => {
    const now = view()
    const mine = ((now?.players ?? []) as { controlled?: boolean; isActive?: boolean }[]).find((p) => p.controlled)?.isActive
    return mine === true && /_MAIN$/.test(String(now?.phase))
  }
  // The cheat freezes a game that is still starting, or one where it is the other player's turn.
  await expect.poll(() => Number(view()?.turn) > 1 && mainPhase(), { timeout: 60_000, intervals: [100] }).toBe(true)
  helper.paused = true
  const gameId = parseFrames(framesOf(page)).filter((f) => f.method.startsWith('GAME_') && f.objectId).at(-1)?.objectId
  const playerId = ((view()?.players ?? []) as { controlled?: boolean; playerId?: string }[]).find((p) => p.controlled)?.playerId
  expect(await helper.raw('cheatSetup', { gameId, playerId, zones: { battlefield, graveyard: graveyard ?? [], hand: [spell] } })).toBe(true)

  // The view that lists the card comes with the next priority, so the test passes until it does.
  let card = ''
  await expect
    .poll(async () => {
      card = mainPhase() ? playableInView(view(), spell) ?? '' : ''
      if (!card) await helper.passPriority()
      return card
    }, { timeout: 60_000, intervals: [400] })
    .toBeTruthy()

  const sentBefore = sentOf(page).length
  const sources = myBattlefield(view())
  await helper.playCard(card)
  const tapped = () =>
    parseSent(sentOf(page).slice(sentBefore))
      .filter((f) => f.action === 'sendPlayerUUID')
      .map((f) => sources[String(f.args?.value)]?.name)
      .sort()
  const paying = () => page.evaluate(() => (globalThis as any).__mageStore.getState().feedback?.mode === 'mana')
  if (taps.length > 0) {
    await expect.poll(tapped, { timeout: 20_000 }).toEqual(taps)
    // Paid for: the engine has stopped asking and the card is no longer in the hand.
    await expect
      .poll(async () => (await paying()) || Object.values((view()?.myHand ?? {}) as Record<string, { name?: string }>).some((c) => c.name === spell), { timeout: 10_000 })
      .toBe(false)
  } else {
    await expect.poll(paying, { timeout: 15_000 }).toBe(true)
    await page.waitForTimeout(1_500)
  }
  expect(tapped()).toEqual(taps)
  expect(pageErrors, `pageerrors: ${pageErrors.map(String).join(' | ')}`).toEqual([])
}

test('MNA-16: a Signet pays its own cost in the middle (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Divination', battlefield: ['Mountain', 'Forest', 'Dimir Signet'], taps: ['Dimir Signet', 'Forest', 'Mountain'] }))

test('MNA-16: one Signet pays for another (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Divination', battlefield: ['Mountain', 'Azorius Signet', 'Dimir Signet'], taps: ['Azorius Signet', 'Dimir Signet', 'Mountain'] }))

test('MNA-7: goes on when a tap adds more than the land says (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Hill Giant', battlefield: ['Heartbeat of Spring', 'Mountain', 'Mountain'], taps: ['Mountain', 'Mountain'] }))

test('MNA-8: leaves out a land that cannot be used yet (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Hill Giant', battlefield: ['Mountain', 'Temple of the False God', 'Sol Ring', 'Forest'], taps: ['Forest', 'Mountain', 'Sol Ring'] }))

test('MNA-7: {2/W} with its color and with two of anything (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Spectral Procession', battlefield: ['Mountain', 'Plains', 'Plains', 'Forest'], taps: ['Forest', 'Mountain', 'Plains', 'Plains'] }))

test('MNA-7: {S} with a snow land and nothing else (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Icehide Golem', battlefield: ['Mountain', 'Snow-Covered Forest'], taps: ['Snow-Covered Forest'] }))

test('MNA-17: delve is the player\'s (real engine) @real', { tag: '@smart-mana-real' }, ({ page }) => pays(page, { spell: 'Treasure Cruise', battlefield: Array(8).fill('Island'), graveyard: ['Hill Giant'], taps: [] }))

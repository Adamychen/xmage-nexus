import { test, expect, type Locator, type Page } from '@playwright/test'
import { fakeOnly } from './support/fake-mode'
import { withFakeServer } from './support/fake-backend'
import { login } from './support/start-game'
import { makeBaseScenario, makeTable, type Scenario } from '../fixtures/fake'
import { playerGameView } from '../src/__fixtures__/gameViews'
import type { TableView, UsersView } from '../src/net/types'

fakeOnly()

function user(userName: string, infoGames = 'not active'): UsersView {
  return {
    userName,
    flagName: '',
    infoGames,
    infoPing: '',
    matchHistory: '',
    matchQuitRatio: 0,
    tourneyHistory: '',
    tourneyQuitRatio: 0,
    generalRating: 1500,
    constructedRating: 1500,
    limitedRating: 1500,
  }
}

function table(id: string, tableName: string, players: string[], tableState: string): TableView {
  return {
    ...makeTable({
      tableId: id,
      tableName,
      gameId: `game-${id}`,
      controllerName: players[0],
      seats: [0, 1].map((seatIndex) => ({ playerName: players[seatIndex] ?? '', seatIndex, playerType: 'HUMAN' })),
    }),
    tableState,
  }
}

function friendsScenario(username: string): Scenario {
  const tables = [
    table('friends-waiting', 'Bora waits', ['Bora'], 'WAITING'),
    table('friends-other', 'Chen waits', ['Chen'], 'WAITING'),
    table('friends-playing', 'Dara plays Bora', ['Dara', 'Bora'], 'DUELING'),
  ]
  const users = [user(username), user('Bora'), user('Chen'), user('Dara', 'Match: 1')]
  return makeBaseScenario({
    tableId: 'friends-waiting',
    tableName: 'Bora waits',
    gameId: 'game-friends-waiting',
    gameView: playerGameView,
    onRequest: (conn, action, _args, requestId) => {
      if (action !== 'connect') return false
      conn.username = username
      conn.ok(requestId, action, {})
      conn.lobby(tables, users)
      return true
    },
  })
}

const card = (page: Page, name: string) => page.locator('.table-card', { hasText: name })
const player = (page: Page, name: string) => page.locator('.user-list-item', { hasText: name })
const players = (page: Page) => page.locator('.user-list-item .user-name-text')

async function openPlayers(page: Page, press: (target: Locator) => Promise<void>): Promise<void> {
  await press(page.locator('[data-testid="open-chat"], .lobby-mobile-bottom-nav .mobile-nav-btn:last-child').filter({ visible: true }))
  await press(page.locator('.floating-chat-tabs [role="tab"]').nth(1))
}

for (const device of [
  { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
  { name: 'phone', use: { viewport: { width: 360, height: 740 }, hasTouch: true } },
]) {
  test.describe(`friends on ${device.name}`, () => {
    test.use(device.use)

    test(`LBY-36, LBY-37, LBY-38: a friend is added from the player menu, found, filtered and ignored on ${device.name}`, { tag: '@lobby' }, async ({ page }) => {
      const press = (target: Locator) => (device.name === 'phone' ? target.tap() : target.click())
      const username = `fr-${device.name}`
      await withFakeServer(() => friendsScenario(username), async () => {
        await login(page, username)
        await expect(page.locator('.friend-mark')).toHaveCount(0)

        await openPlayers(page, press)
        await press(player(page, 'Bora'))
        await press(page.getByRole('button', { name: 'Añadir a amigos' }))
        await expect(player(page, 'Bora').locator('.friend-mark')).toBeVisible()
        await expect(player(page, 'Chen').locator('.friend-mark')).toHaveCount(0)

        await press(page.locator('.floating-users-filter').getByRole('button', { name: /^Amigos/ }))
        await expect(players(page)).toHaveText(['Bora'])
        await press(page.locator('.floating-chat-actions button').last())
        await expect(players(page)).toHaveCount(0)

        const headerButton = page.getByRole('button', { name: 'Amigos conectados: 1' })
        await press(headerButton)
        await expect(players(page)).toHaveText(['Bora'])
        const [brand, actions, heart] = await Promise.all(
          [page.locator('.lobby-brand-titles'), page.locator('.lobby-user-actions'), headerButton].map((l) => l.boundingBox()),
        )
        expect(await page.locator('.lobby-brand-titles').evaluate((el) => el.scrollWidth <= el.clientWidth), 'the brand name is whole').toBe(true)
        expect(brand!.x + brand!.width, 'the header buttons stay clear of the name').toBeLessThanOrEqual(actions!.x)
        expect(actions!.x + actions!.width, 'the header buttons stay on screen').toBeLessThanOrEqual(device.use.viewport.width)
        expect(heart!.width).toBeGreaterThanOrEqual(32)
        await press(headerButton)
        await expect(players(page)).toHaveCount(0)

        await expect(card(page, 'Bora waits').locator('.table-friends')).toBeVisible()
        await expect(card(page, 'Dara plays Bora').locator('.table-friends')).toBeVisible()
        await expect(card(page, 'Dara plays Bora').locator('.table-friends')).toHaveText('Bora')
        await expect(card(page, 'Chen waits').locator('.table-friends')).toHaveCount(0)

        await press(page.locator('.tfb-advanced-trigger'))
        await press(page.getByText('Con amigos'))
        await expect(card(page, 'Chen waits')).toHaveCount(0)
        await expect(page.locator('.table-card')).toHaveCount(2)

        await page.reload()
        await expect(card(page, 'Bora waits').locator('.table-friends')).toBeVisible({ timeout: 20_000 })
        await expect(page.locator('.table-card')).toHaveCount(2)

        await press(card(page, 'Bora waits').locator('.tc-open'))
        const seat = page.getByTestId('table-details').locator('.seat-badge.interactive')
        await expect(seat.locator('.friend-mark')).toBeVisible()
        await press(seat)
        await press(page.getByRole('button', { name: /^Ignorar/ }))
        await expect(page.locator('.table-card')).toHaveCount(0)

        await press(page.getByTestId('open-profile'))
        await expect(page.getByText('Amigos (0)')).toBeVisible()
        await expect(page.locator('.profile-ignored-item')).toHaveText(/Bora/)
        await page.getByLabel('Nombre del jugador').fill('bora')
        await press(page.getByRole('button', { name: 'Añadir amigo' }))
        await expect(page.getByText('Amigos (1)')).toBeVisible()
        await expect(page.locator('.profile-friends-box .profile-ignored-item')).toHaveText(/bora/)
        await expect(page.locator('.profile-ignored-item')).toHaveCount(1)

        const name = page.getByLabel('Nombre del jugador')
        await name.fill('WWWWWWWWWWWWWW')
        await press(page.getByRole('button', { name: 'Añadir amigo' }))
        await name.fill('Wilhelmina_XIV')
        expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), 'a 14-character name fits the field').toBe(true)
        const outside = await page.locator('.profile-friends-box').evaluate((box) => {
          const right = box.getBoundingClientRect().right - parseFloat(getComputedStyle(box).paddingRight)
          return Array.from(box.querySelectorAll('*')).filter((el) => el.getBoundingClientRect().right > right + 0.5).length
        })
        expect(outside, 'nothing leaves the box').toBe(0)
      })
    })
  })
}

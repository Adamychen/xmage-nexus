import type { Page } from '@playwright/test'
import { test, expect } from './fixtures'
import { dismissSetupWizard } from './support/start-game'

/**
 * Points of the list's bounding box that its rounded outline leaves out, where the browser still
 * finds an option. Hit testing follows border radii and clipping, so it sees what is painted.
 */
async function spills(page: Page, screen: 'setup' | 'login'): Promise<string[]> {
  return page.getByTestId(`${screen}-server`).locator('.server-options').evaluate((list) => {
    list.scrollIntoView({ block: 'center' })
    const box = list.getBoundingClientRect()
    const radius = Math.min(parseFloat(getComputedStyle(list).borderTopLeftRadius), box.width / 2, box.height / 2)
    const found: string[] = []
    for (const option of list.querySelectorAll('button')) {
      const r = option.getBoundingClientRect()
      if (r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.top < box.top - 0.5 || r.bottom > box.bottom + 0.5) {
        found.push(`${option.textContent}: box outside the list`)
      }
      if (option.scrollWidth > option.clientWidth) found.push(`${option.textContent}: text wider than the option`)
    }
    for (let dx = 0.5; dx < radius; dx++) {
      for (let dy = 0.5; dy < radius; dy++) {
        if (Math.hypot(radius - dx, radius - dy) <= radius + 1) continue
        for (const [x, y] of [
          [box.left + dx, box.top + dy], [box.right - dx, box.top + dy],
          [box.left + dx, box.bottom - dy], [box.right - dx, box.bottom - dy],
        ]) {
          const hit = document.elementFromPoint(x, y)?.closest('.server-options button')
          if (hit) found.push(`${hit.textContent}: painted past the corner at ${x.toFixed(1)}, ${y.toFixed(1)}`)
        }
      }
    }
    return found
  })
}

for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }, { width: 320, height: 640 }]) {
  test.describe(`login server at ${viewport.width} px`, () => {
    test.use({ viewport })

    test(`LBY-39: at ${viewport.width} px no server option leaves its list, in the wizard and in the login`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      await expect(page.getByTestId('setup-wizard')).toBeVisible({ timeout: 15_000 })
      await page.getByTestId('setup-next').click()
      await page.getByTestId('setup-next').click()
      await expect(page.getByTestId('setup-preset-official')).toBeVisible()
      expect(await spills(page, 'setup')).toEqual([])

      await dismissSetupWizard(page)
      expect(await spills(page, 'login')).toEqual([])
      await page.getByTestId('login-server-current').click()
      await expect(page.getByTestId('login-preset-official')).toBeVisible()
      expect(await spills(page, 'login')).toEqual([])
    })

    test(`LBY-3: at ${viewport.width} px the password field comes and goes with the server, with no gap and in Tab order`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')
      await expect(page.getByTestId('setup-wizard')).toBeVisible({ timeout: 15_000 })
      await page.getByTestId('setup-next').click()
      for (const [server, count] of [['official', 0], ['xdhs', 1]] as const) {
        await page.getByTestId('setup-next').click()
        await page.getByTestId(`setup-preset-${server}`).click()
        await page.getByTestId('setup-back').click()
        await expect(page.getByTestId('setup-password')).toHaveCount(count)
        const unused = await page.locator('.setup-identity-fields').evaluate((fields) =>
          fields.parentElement!.getBoundingClientRect().right - fields.getBoundingClientRect().right)
        expect(unused, `${server}: the wizard fields use the whole width`).toBeLessThanOrEqual(1)
      }

      await dismissSetupWizard(page)
      for (const [server, count] of [['official', 0], ['xdhs', 1], ['official', 0]] as const) {
        await page.getByTestId('login-server-current').click()
        await page.getByTestId(`login-preset-${server}`).click()
        await expect(page.getByTestId('login-server-current')).toBeFocused()
        await expect(page.getByTestId('login-password')).toHaveCount(count)
        await page.getByTestId('login-flag').focus()
        await page.keyboard.press('Tab')
        await expect(count ? page.getByTestId('login-password') : page.getByTestId('login-server-current')).toBeFocused()
        const spare = await page.locator('.login-user-section').evaluate((section) => {
          const style = getComputedStyle(section)
          const bottoms = [...section.querySelectorAll('input, .ui-select-trigger, .user-avatar-preview')].map((el) => el.getBoundingClientRect().bottom)
          return section.getBoundingClientRect().bottom - parseFloat(style.paddingBottom) - Math.max(...bottoms)
        })
        expect(spare, `${server}: no empty row under the identity fields`).toBeLessThanOrEqual(2)
      }
    })
  })
}

test('LBY-39: another server takes a pasted host:port and gets the cursor', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await dismissSetupWizard(page)
  await page.getByTestId('login-server-current').click()
  await page.getByTestId('login-preset-custom').click()
  await expect(page.getByTestId('login-server-host')).toBeFocused()
  await page.evaluate(() => navigator.clipboard.writeText('mage.example.com:13370'))
  await page.keyboard.press('ControlOrMeta+V')
  await expect(page.getByTestId('login-server-host')).toHaveValue('mage.example.com')
  await expect(page.getByTestId('login-port')).toHaveValue('13370')
})

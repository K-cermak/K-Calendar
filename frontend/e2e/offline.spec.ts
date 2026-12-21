import { createEvent } from './api'
import { MONDAY, eventBlock, expect, openGrid, test } from './helpers'

test('offline, the loaded calendar stays readable and editing is off', async ({
  page,
  context,
  isMobile,
}) => {
  await createEvent(page, {
    title: 'Train to Vienna',
    start: `${MONDAY}T07:00:00`,
    end: `${MONDAY}T09:00:00`,
  })
  await openGrid(page, isMobile, MONDAY)
  await page.evaluate(() => navigator.serviceWorker.ready)
  // Load once more under the service worker, so it has the app and the occurrences cached.
  await page.reload()
  await expect(eventBlock(page, 'Train to Vienna')).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByTestId('offline-banner')).toBeVisible()
  await expect(eventBlock(page, 'Train to Vienna')).toBeVisible()
  await expect(page.getByTestId(isMobile ? 'fab' : 'new-event')).toHaveCount(0)

  await eventBlock(page, 'Train to Vienna').click()
  await expect(page.getByTestId('event-detail')).toContainText('Train to Vienna')
  await expect(page.getByTestId('detail-edit')).toHaveCount(0)

  await context.setOffline(false)
  await expect(page.getByTestId('offline-banner')).toHaveCount(0)
})

test('a server out of reach counts as offline until it answers again', async ({
  page,
  context,
  isMobile,
}) => {
  await createEvent(page, {
    title: 'Ferry to Hel',
    start: `${MONDAY}T11:00:00`,
    end: `${MONDAY}T12:00:00`,
  })
  await openGrid(page, isMobile, MONDAY)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect(eventBlock(page, 'Ferry to Hel')).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  // The device keeps its network; only the server is gone.
  await context.route('**/api/**', (route) => route.abort('connectionrefused'))
  await page.reload()
  const banner = page.getByTestId('offline-banner')
  await expect(banner).toContainText('The server cannot be reached')
  await expect(eventBlock(page, 'Ferry to Hel')).toBeVisible()
  await expect(page.getByTestId(isMobile ? 'fab' : 'new-event')).toHaveCount(0)

  await context.unroute('**/api/**')
  await expect(banner).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByTestId(isMobile ? 'fab' : 'new-event')).toBeVisible()
})

test('an app started offline shows the profile as last changed', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByTestId('calendar-area')).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await page.getByTestId('account-menu').click()
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/me') && response.request().method() === 'PATCH',
  )
  await page.getByTestId('theme-dark').click()
  await saved
  // Only what the server keeps counts: the theme this device remembers is gone.
  await page.evaluate(() => localStorage.removeItem('theme'))

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByTestId('calendar-area')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

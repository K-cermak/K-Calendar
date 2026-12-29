import { createEvent } from './api'
import { MONDAY, addDays, expect, test } from './helpers'

test('leaving settings does not leave settings pages to go back to', async ({ page }) => {
  await page.goto('/agenda')
  await expect(page.getByTestId('range-title')).toBeVisible()
  await page.getByTestId('account-menu').click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  await expect(page).toHaveURL(/\/settings\/profile$/)
  for (const section of ['security', 'tokens', 'device']) {
    await page.getByTestId(`settings-${section}`).click()
    await expect(page).toHaveURL(new RegExp(`/settings/${section}$`))
  }
  await page.getByTestId('page-back').click()
  await expect(page).toHaveURL(/\/agenda$/)
  await page.goBack()
  await expect(page).not.toHaveURL(/\/settings/)
})

test('the back arrow of a settings page opened directly goes to the calendar', async ({ page }) => {
  await page.goto('/settings/device')
  await page.getByTestId('page-back').click()
  await expect(page.getByTestId('range-title')).toBeVisible()
  await expect(page).not.toHaveURL(/\/settings/)
})

test('with a mouse the sign-in form starts in the e-mail field', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A touch screen keeps the keyboard down until a field is tapped.')
  await page.context().clearCookies()
  await page.goto('/login')
  await expect(page.getByLabel('E-mail')).toBeFocused()
})

test('the agenda title follows the week in view', async ({ page }) => {
  // Enough weeks after the one scrolled to that the list can bring it to the top.
  const days = Array.from({ length: 10 }, (_, week) => addDays(MONDAY, week * 7))
  for (const day of days) {
    for (const hour of ['08', '10', '12', '14', '16']) {
      await createEvent(page, {
        title: `Busy ${day} ${hour}`,
        start: `${day}T${hour}:00:00`,
        end: `${day}T${hour}:30:00`,
      })
    }
  }
  const later = addDays(MONDAY, 14)
  // The day of the month on its own, not inside the year.
  const laterDay = new RegExp(`\\b${Number(later.slice(8))}\\b`)
  await page.goto(`/agenda/${MONDAY}`)
  const title = page.getByTestId('range-title')
  await expect(page.getByText(`Busy ${MONDAY} 08`)).toBeVisible()
  const first = await title.textContent()
  // The list may first have to load further before that day can scroll to the top.
  await expect
    .poll(async () => {
      await page.getByTestId('agenda').evaluate((list, later) => {
        const day = list.querySelector(`section[data-day="${later}"]`) as HTMLElement
        list.scrollTop += day.getBoundingClientRect().top - list.getBoundingClientRect().top + 2
      }, later)
      return title.textContent()
    })
    .toMatch(laterDay)
  expect(first).not.toMatch(laterDay)
})

test('a larger text size enlarges the text and the grid rows, and stays on the device', async ({
  page,
  isMobile,
}) => {
  const slot = page.locator('.cal-fc-slot-header__inner').nth(10)
  await page.goto(`/${isMobile ? 'day' : 'week'}/${MONDAY}`)
  const before = (await slot.boundingBox())?.height ?? 0
  await page.goto('/settings/device')
  await page.getByTestId('device-text-size').selectOption('xl')
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).fontSize))
    .toBe('17.5px')
  await page.goto(`/${isMobile ? 'day' : 'week'}/${MONDAY}`)
  await page.reload()
  await expect(slot).toBeVisible()
  expect((await slot.boundingBox())?.height ?? 0).toBeGreaterThan(before)
  expect(await page.evaluate(() => getComputedStyle(document.body).fontSize)).toBe('17.5px')
})

test('the now line waits for the server clock, and the grid scrolls to it', async ({
  page,
  isMobile,
}) => {
  let now = ''
  await page.route('**/api/v1/me/clock*', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    const response = await route.fetch()
    now = ((await response.json()) as { now: string }).now
    await route.fulfill({ response })
  })
  // With a date in the address the grid opens at once, before the clock has answered.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date())
  await page.goto(`/${isMobile ? 'day' : 'week'}/${today}`)
  await expect(page.locator('.cal-fc-lane').first()).toBeVisible()
  // Until then, a browser clock read in UTC would put the line at the wrong hour.
  await expect(page.locator('.cal-fc-now-line')).toHaveCount(0)
  const line = page.locator('.cal-fc-now-line').first()
  await expect(line).toBeInViewport()
  const hour = Number(now.slice(11, 13))
  const label = (h: number) =>
    page.locator('.cal-fc-slot-header').filter({ hasText: `${String(h).padStart(2, '0')}:00` })
  const lineY = (await line.boundingBox())!.y
  expect(lineY).toBeGreaterThanOrEqual((await label(hour).boundingBox())!.y - 2)
  if (hour < 23) expect(lineY).toBeLessThanOrEqual((await label(hour + 1).boundingBox())!.y + 2)
})

test('the range title fits the top bar', async ({ page, isMobile }) => {
  // A day of this year, whose title can leave the year out, far from its turn.
  const day = `${new Date().getFullYear()}-06-10`
  for (const width of isMobile ? [320] : [820, 1024]) {
    await page.setViewportSize({ width, height: 800 })
    for (const view of ['day', 'week', 'month', 'agenda']) {
      await page.goto(`/${view}/${day}`)
      const title = page.getByTestId('range-title')
      await expect(title).toBeVisible()
      // The title starts in full and turns brief once it has measured that the full one overflows.
      const fits = () =>
        title.evaluate((heading) => {
          const shown = heading.querySelector('span:not(.sr-only)') ?? heading
          return shown.clientWidth > 0 && shown.scrollWidth <= shown.clientWidth
        })
      await expect.poll(fits, { message: `${view} at ${width} px` }).toBe(true)
    }
  }
})

test('focus rings follow the keyboard, not taps', async ({ page }) => {
  await page.goto('/agenda')
  const menu = page.getByTestId('menu-button')
  await expect(menu).toBeVisible()
  const ring = () =>
    page.evaluate(() => {
      const focused = document.activeElement
      return focused ? getComputedStyle(focused).outlineStyle : 'none'
    })
  // A focus a script moves after a tap, as Reka does, shows no ring.
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerdown')))
  await menu.evaluate((element) => element.focus({ focusVisible: true }))
  expect(await ring()).toBe('none')
  await page.keyboard.press('Tab')
  expect(await ring()).toBe('solid')
})

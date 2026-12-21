import type { Locator, Page } from '@playwright/test'
import { createEvent } from './api'
import { MONDAY, expect, test } from './helpers'

// Touch-screen behaviour that only a phone has: the floating button, sheets, the system Back.
test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, 'Phone behaviour')
})

async function boxOf(
  locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await locator.boundingBox()
  if (!found) throw new Error(`${String(locator)} is not visible`)
  return found
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

async function openAgendaEvent(page: Page, title: string): Promise<void> {
  await page.goto(`/agenda/${MONDAY}`)
  await page.locator('[data-testid^="agenda-"]').filter({ hasText: title }).click()
  await expect(page.getByTestId('event-detail')).toBeVisible()
}

test('the floating button moves up above a toast', async ({ page }) => {
  await createEvent(page, {
    title: 'Dentist',
    start: `${MONDAY}T08:30:00`,
    end: `${MONDAY}T09:00:00`,
  })
  await openAgendaEvent(page, 'Dentist')
  await page.getByTestId('detail-delete').click()
  const toast = page.getByTestId('toast')
  await expect(toast).toBeVisible()
  const fab = page.getByTestId('fab')
  await expect.poll(async () => overlaps(await boxOf(toast), await boxOf(fab))).toBe(false)
  await fab.click()
  await expect(page.getByTestId('event-editor')).toBeVisible()
})

test('search results stay on the screen', async ({ page }) => {
  await createEvent(page, {
    title: 'Stand-up',
    start: `${MONDAY}T09:00:00`,
    end: `${MONDAY}T09:15:00`,
  })
  await page.goto(`/agenda/${MONDAY}`)
  await page.getByTestId('search-open').click()
  await page.getByTestId('search-input').fill('stand')
  const results = page.getByTestId('search-results')
  await expect(results.getByRole('option')).toHaveCount(1)
  const box = await boxOf(results)
  const width = page.viewportSize()?.width ?? 0
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
  // Closing the keyboard leaves the results to scroll through.
  await page.getByTestId('search-input').blur()
  await expect(results.getByRole('option')).toHaveCount(1)
  await results.getByRole('option').click()
  await expect(page.getByTestId('event-detail')).toBeVisible()
})

test('search closes with a touch beside it', async ({ page }) => {
  await page.goto(`/agenda/${MONDAY}`)
  await page.getByTestId('search-open').click()
  await page.getByTestId('search-input').fill('nothing like it')
  await page.getByTestId('search-input').blur()
  await expect(page.getByTestId('search-results')).toBeVisible()
  const area = await boxOf(page.getByTestId('calendar-area'))
  await page.touchscreen.tap(area.x + area.width / 2, area.y + area.height - 40)
  await expect(page.getByTestId('search-results')).toHaveCount(0)
  await expect(page.getByTestId('search-open')).toBeVisible()
})

/** Waits until the history has an entry for each open layer, so Back has one to take. */
async function layers(page: Page, count: number): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => (history.state as { layer?: number } | null)?.layer ?? 0))
    .toBe(count)
}

/** The day view, then the agenda through the drawer: a page inside the app to go back to. */
async function agendaAfterDay(page: Page): Promise<void> {
  await page.goto(`/day/${MONDAY}`)
  await page.getByTestId('menu-button').click()
  await page.getByTestId('drawer').getByRole('radio', { name: 'Agenda' }).click()
  await expect(page).toHaveURL(/\/agenda\//)
  await expect(page.getByTestId('drawer')).toHaveCount(0)
}

test('Back closes the drawer before it leaves the page', async ({ page }) => {
  await agendaAfterDay(page)
  const url = page.url()
  await page.getByTestId('menu-button').click()
  await expect(page.getByTestId('drawer')).toBeVisible()
  await layers(page, 1)
  await page.goBack()
  await expect(page.getByTestId('drawer')).toHaveCount(0)
  expect(page.url()).toBe(url)
  await layers(page, 0)
  await page.goBack()
  await expect(page).toHaveURL(/\/day\//)
})

test('Back closes the event detail, and a detail closed by hand leaves nothing behind', async ({
  page,
}) => {
  await createEvent(page, { title: 'Gym', start: `${MONDAY}T07:00:00`, end: `${MONDAY}T08:00:00` })
  await agendaAfterDay(page)
  const url = page.url()
  const gym = page.locator('[data-testid^="agenda-"]').filter({ hasText: 'Gym' })
  await gym.click()
  await expect(page.getByTestId('event-detail')).toBeVisible()
  await layers(page, 1)
  await page.goBack()
  await expect(page.getByTestId('event-detail')).toHaveCount(0)
  expect(page.url()).toBe(url)

  await gym.click()
  await expect(page.getByTestId('event-detail')).toBeVisible()
  await page.getByTestId('event-detail').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByTestId('event-detail')).toHaveCount(0)
  await layers(page, 0)
  await page.goBack()
  await expect(page).toHaveURL(/\/day\//)
})

test('Back on an editor with changes asks first', async ({ page }) => {
  await agendaAfterDay(page)
  await page.getByTestId('fab').click()
  const editor = page.getByTestId('event-editor')
  await editor.locator('#event-title').fill('Something typed')
  await layers(page, 1)
  await page.goBack()
  const question = page.getByTestId('unsaved-dialog')
  await expect(question).toBeVisible()
  await expect(page).toHaveURL(/\/agenda\//)
  await layers(page, 2)
  // Back from the question returns to the editor, with what was typed.
  await page.goBack()
  await expect(question).toHaveCount(0)
  await expect(editor.locator('#event-title')).toHaveValue('Something typed')
  await layers(page, 1)
  await page.goBack()
  await expect(question).toBeVisible()
  await layers(page, 2)
  await question.getByRole('button', { name: 'Discard' }).click()
  await expect(editor).toHaveCount(0)
  await expect(page).toHaveURL(/\/agenda\//)
  await layers(page, 0)
  await page.goBack()
  await expect(page).toHaveURL(/\/day\//)
})

test('swiping through days does not fill the history', async ({ page }) => {
  await agendaAfterDay(page)
  await page.getByTestId('menu-button').click()
  await page.getByTestId('drawer').getByRole('radio', { name: 'Day' }).click()
  await expect(page).toHaveURL(/\/day\//)
  // The drawer's backdrop takes touches until it has faded out.
  await expect(page.getByTestId('drawer')).toHaveCount(0)
  await expect(page.locator('.cal-fc-lane').first()).toBeVisible()
  const before = await page.evaluate(() => history.length)
  const area = page.getByTestId('calendar-area')
  const box = await boxOf(area)
  const cdp = await page.context().newCDPSession(page)
  for (let i = 0; i < 3; i++) {
    const y = box.y + box.height / 2
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width - 40, y }],
    })
    for (let step = 1; step <= 2; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: box.x + box.width - 40 - step * 120, y }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page).toHaveURL(new RegExp(`/day/2027-02-0${i + 2}`))
  }
  expect(await page.evaluate(() => history.length)).toBe(before)
  // The finger lifting over the grid at the end of a swipe is not a tap on an empty time.
  await expect(page.getByTestId('event-editor')).toHaveCount(0)
})

test('menus rise from the bottom and close beside them, by a drag down and by Back', async ({
  page,
}) => {
  await page.goto(`/agenda/${MONDAY}`)
  const menu = page.getByRole('menu')
  const height = page.viewportSize()?.height ?? 0

  await page.getByTestId('account-menu').click()
  await expect(menu).toBeVisible()
  // Once it has risen, it lies along the bottom edge at the full width.
  const risen = () =>
    expect
      .poll(async () => {
        const box = await boxOf(menu)
        return [box.x, Math.round(box.y + box.height)]
      })
      .toEqual([0, height])
  await risen()
  await page.getByTestId('sheet-backdrop').click({ position: { x: 20, y: 20 } })
  await expect(menu).toHaveCount(0)

  await page.getByTestId('account-menu').click()
  await expect(menu).toBeVisible()
  await layers(page, 1)
  await page.goBack()
  await expect(menu).toHaveCount(0)
  await expect(page).toHaveURL(/\/agenda\//)

  await page.getByTestId('account-menu').click()
  await risen()
  const handle = await boxOf(page.getByTestId('sheet-handle'))
  const cdp = await page.context().newCDPSession(page)
  const x = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let step = 1; step <= 6; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + step * 40 }],
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(menu).toHaveCount(0)
})

test.describe('in Safari on an iPhone', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1',
  })

  test('the Home Screen hint comes before signing in, and once dismissed stays away', async ({
    page,
    user,
  }) => {
    await page.goto(`/agenda/${MONDAY}`)
    await expect(page.getByTestId('install-hint')).toBeVisible()

    await page.context().clearCookies()
    await page.goto('/login')
    const hint = page.getByTestId('install-hint')
    await expect(hint).toContainText('Home Screen')
    await hint.getByRole('button', { name: 'Got it' }).click()
    await expect(hint).toHaveCount(0)

    await page.getByLabel('E-mail').fill(user.email)
    await page.getByLabel('Password').fill(user.password)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByTestId('range-title')).toBeVisible()
    await expect(page.getByTestId('install-hint')).toHaveCount(0)
  })
})

test('the sign-in form leaves the keyboard down and its button in the upper half', async ({
  page,
}) => {
  await page.context().clearCookies()
  await page.goto('/login')
  const button = page.getByRole('button', { name: 'Sign in' })
  await expect(button).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
  const box = await boxOf(button)
  expect(box.y + box.height).toBeLessThan((page.viewportSize()?.height ?? 0) / 2)
})

test('the top bar goes back to today and to any date', async ({ page }) => {
  await page.goto(`/day/${MONDAY}`)
  await page.getByTestId('pick-date').click()
  const picker = page.getByTestId('date-picker')
  await expect(picker).toBeVisible()
  await picker.getByRole('button', { name: /10 February 2027|February 10, 2027/ }).click()
  await expect(picker).toHaveCount(0)
  await expect(page).toHaveURL(/\/day\/2027-02-10$/)
  await page.getByTestId('today').click()
  await expect(page).toHaveURL(/\/day$/)
})

test('a swipe moves the agenda by a week', async ({ page }) => {
  await page.goto(`/agenda/${MONDAY}`)
  await expect(page.getByTestId('range-title')).toBeVisible()
  const area = await boxOf(page.getByTestId('calendar-area'))
  const cdp = await page.context().newCDPSession(page)
  const y = area.y + area.height / 2
  // Clear of the left quarter, which opens the drawer.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 140, y }] })
  for (let step = 1; step <= 2; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: 140 + step * 120, y }],
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page).toHaveURL(/\/agenda\/2027-01-25$/)
})

async function swipe(page: Page, from: number, to: number, y: number, ms = 0): Promise<void> {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] })
  for (let step = 1; step <= 4; step++) {
    if (ms) await page.waitForTimeout(ms / 4)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from + ((to - from) * step) / 4, y }],
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

test('a slow swipe that starts on an event does not move it', async ({ page }) => {
  await createEvent(page, {
    title: 'Advent concert',
    start: `${MONDAY}T10:00:00`,
    end: `${MONDAY}T11:30:00`,
  })
  await page.goto(`/day/${MONDAY}`)
  const block = page.locator('.cal-event').filter({ hasText: 'Advent concert' })
  await block.scrollIntoViewIfNeeded()
  const from = await boxOf(block)
  const y = from.y + from.height / 2
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: from.x + 20, y }],
  })
  // 200 px in 700 ms: the long press would pick the event up halfway through.
  for (let step = 1; step <= 7; step++) {
    await page.waitForTimeout(100)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: from.x + 20 + step * 28, y }],
    })
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.waitForTimeout(500)
  await expect(page.getByTestId('toast')).toHaveCount(0)
  const events = (await (
    await page.request.get(`/api/v1/occurrences?start=${MONDAY}&end=2027-02-08&tz=Europe/Prague`)
  ).json()) as { items: { title: string; start: string }[] }
  expect(events.items.find((o) => o.title === 'Advent concert')?.start).toBe(`${MONDAY}T10:00:00`)
})

test('a swipe from the left edge opens the drawer, and one back closes it', async ({ page }) => {
  await page.goto(`/day/${MONDAY}`)
  await expect(page.locator('.cal-fc-lane').first()).toBeVisible()
  await swipe(page, 10, 250, 400)
  const drawer = page.getByTestId('drawer')
  await expect(drawer).toBeVisible()
  // The edge belongs to the drawer, so the day did not change.
  await expect(page).toHaveURL(new RegExp(`/day/${MONDAY}$`))
  await page.waitForTimeout(300)
  await swipe(page, 250, 20, 400)
  await expect(drawer).toHaveCount(0)
})

test('the drawer follows the finger that pulls it out', async ({ page }) => {
  await page.goto(`/day/${MONDAY}`)
  await expect(page.locator('.cal-fc-lane').first()).toBeVisible()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 10, y: 400 }],
  })
  for (const x of [30, 60, 110]) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: 400 }] })
  }
  const drawer = page.getByTestId('drawer')
  // Part of it is out while the finger is still down.
  const midway = await boxOf(drawer)
  expect(midway.x).toBeLessThan(0)
  expect(midway.x + midway.width).toBeGreaterThan(60)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(async () => Math.round((await boxOf(drawer)).x)).toBe(0)
})

test('a swipe from the left quarter opens the drawer, and one further right moves the day, however slow', async ({
  page,
}) => {
  await page.goto(`/day/${MONDAY}`)
  await expect(page.locator('.cal-fc-lane').first()).toBeVisible()
  const quarter = (page.viewportSize()?.width ?? 0) / 4
  await swipe(page, quarter - 10, quarter + 200, 400, 800)
  const drawer = page.getByTestId('drawer')
  await expect(drawer).toBeVisible()
  await expect(page).toHaveURL(new RegExp(`/day/${MONDAY}$`))
  await page.waitForTimeout(300)
  await swipe(page, 250, 20, 400)
  await expect(drawer).toHaveCount(0)
  await swipe(page, quarter + 20, quarter + 220, 400, 800)
  await expect(page).toHaveURL(/\/day\/2027-01-31$/)
  await expect(drawer).toHaveCount(0)
})

test('the phone month leaves naming and moving the month to the top bar and swipes', async ({
  page,
}) => {
  await page.goto(`/month/${MONDAY}`)
  const month = page.getByTestId('month-dots')
  await expect(month).toBeVisible()
  await expect(month.getByRole('button', { name: 'Previous month' })).toHaveCount(0)
  await expect(page.getByTestId('range-title')).toContainText('February 2027')
  await swipe(page, 300, 60, 300)
  await expect(page.getByTestId('range-title')).toContainText('March 2027')
})

test('pulling the agenda down loads it again', async ({ page }) => {
  await createEvent(page, { title: 'Gym', start: `${MONDAY}T07:00:00`, end: `${MONDAY}T08:00:00` })
  await page.goto(`/agenda/${MONDAY}`)
  await expect(page.getByText('Gym')).toBeVisible()
  // Added elsewhere, as from another device; the agenda does not know of it yet.
  await createEvent(page, {
    title: 'Dentist',
    start: `${MONDAY}T09:00:00`,
    end: `${MONDAY}T10:00:00`,
  })
  const list = await boxOf(page.getByTestId('agenda'))
  const cdp = await page.context().newCDPSession(page)
  const x = list.x + list.width / 2
  const y = list.y + 60
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let step = 1; step <= 8; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + step * 30 }],
    })
  }
  await expect(page.getByTestId('pull-to-refresh')).toHaveAttribute('data-phase', 'pulling')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.getByText('Dentist')).toBeVisible()
  await expect(page.getByTestId('pull-to-refresh')).toHaveCount(0)
})

test('the drawer has no close button and closes with a tap beside it', async ({ page }) => {
  await page.goto(`/agenda/${MONDAY}`)
  await page.getByTestId('menu-button').click()
  const drawer = page.getByTestId('drawer')
  await expect(drawer).toBeVisible()
  await expect(drawer.getByRole('button', { name: 'Close' })).toHaveCount(0)
  await page.mouse.click(370, 400)
  await expect(drawer).toHaveCount(0)
})

test('the drawer leaves new events to the floating button and leads to settings', async ({
  page,
}) => {
  await page.goto(`/agenda/${MONDAY}`)
  await page.getByTestId('menu-button').click()
  const drawer = page.getByTestId('drawer')
  await expect(drawer.getByTestId('new-event')).toHaveCount(0)
  const settings = drawer.getByTestId('drawer-settings')
  const panel = await boxOf(drawer)
  const link = await boxOf(settings)
  expect(link.y + link.height).toBeGreaterThan(panel.y + panel.height - 60)
  await settings.click()
  await expect(page).toHaveURL(/\/settings\//)
  await page.goBack()
  await expect(page).toHaveURL(/\/agenda\//)
  await expect(drawer).toHaveCount(0)
})

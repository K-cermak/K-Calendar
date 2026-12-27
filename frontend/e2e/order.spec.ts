import type { Locator, Page } from '@playwright/test'
import { createEvent } from './api'
import { MONDAY, eventBlock, expect, openGrid, test } from './helpers'

// Calendars and tags keep the order the user gives them (SPEC 7).

async function boxOf(locator: Locator): Promise<{ x: number; y: number; height: number }> {
  const found = await locator.boundingBox()
  if (!found) throw new Error(`${String(locator)} is not visible`)
  return found
}

async function addCalendars(page: Page, names: string[]): Promise<void> {
  for (const name of names) {
    const response = await page.request.post('/api/v1/calendars', { data: { name, color: 'teal' } })
    expect(response.status()).toBe(201)
  }
}

async function namesFromApi(page: Page, path: string): Promise<string[]> {
  const list = (await (await page.request.get(path)).json()) as { name: string }[]
  return list.map((item) => item.name)
}

function rows(scope: Page | Locator, list: 'calendar-list' | 'tag-list'): Locator {
  return scope.getByTestId(list).locator('li')
}

function row(scope: Page | Locator, list: 'calendar-list' | 'tag-list', name: string): Locator {
  return rows(scope, list).filter({ hasText: name })
}

test.describe('with a mouse', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'Dragging with a mouse')
  })

  test('calendars and tags are dragged into a new order, which events follow', async ({ page }) => {
    await addCalendars(page, ['Work', 'Family'])
    await createEvent(page, {
      title: 'Packing',
      start: `${MONDAY}T09:00:00`,
      end: `${MONDAY}T10:00:00`,
      tags: ['alpha', 'beta', 'gamma'],
    })
    await openGrid(page, false, MONDAY)
    await expect(rows(page, 'calendar-list')).toHaveText(['Personal', 'Work', 'Family'])

    const from = await boxOf(row(page, 'calendar-list', 'Family'))
    const to = await boxOf(row(page, 'calendar-list', 'Personal'))
    await page.mouse.move(from.x + 60, from.y + from.height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 6; step++) {
      const y = from.y + from.height / 2 + ((to.y + 4 - from.y - from.height / 2) * step) / 6
      await page.mouse.move(from.x + 60, y)
    }
    await page.mouse.up()
    await expect(rows(page, 'calendar-list')).toHaveText(['Family', 'Personal', 'Work'])
    await expect
      .poll(() => namesFromApi(page, '/api/v1/calendars'))
      .toEqual(['Family', 'Personal', 'Work'])
    // The press that ended the drag did not hide the calendar.
    const calendars = (await (await page.request.get('/api/v1/calendars')).json()) as {
      is_visible: boolean
    }[]
    expect(calendars.every((c) => c.is_visible)).toBe(true)

    const alpha = await boxOf(row(page, 'tag-list', 'alpha'))
    const gamma = await boxOf(row(page, 'tag-list', 'gamma'))
    await page.mouse.move(alpha.x + 60, alpha.y + alpha.height / 2)
    await page.mouse.down()
    for (let step = 1; step <= 6; step++) {
      const y =
        alpha.y +
        alpha.height / 2 +
        ((gamma.y + gamma.height - 4 - alpha.y - alpha.height / 2) * step) / 6
      await page.mouse.move(alpha.x + 60, y)
    }
    await page.mouse.up()
    await expect(rows(page, 'tag-list')).toHaveText(['beta', 'gamma', 'alpha'])
    await expect(row(page, 'tag-list', 'alpha').getByRole('button', { pressed: true })).toHaveCount(
      0,
    )
    // The list moves before the server has the order; an event opened before then shows the old one.
    await expect.poll(() => namesFromApi(page, '/api/v1/tags')).toEqual(['beta', 'gamma', 'alpha'])
    await page.waitForLoadState('networkidle')

    await eventBlock(page, 'Packing').click()
    await expect(page.getByTestId('event-detail').locator('.cal-tag')).toHaveText([
      'beta',
      'gamma',
      'alpha',
    ])
    await page.reload()
    await expect(rows(page, 'tag-list')).toHaveText(['beta', 'gamma', 'alpha'])
  })

  test('a row moves one place from its menu, and Escape drops nothing', async ({ page }) => {
    await addCalendars(page, ['Work'])
    await openGrid(page, false, MONDAY)
    const work = row(page, 'calendar-list', 'Work')
    await work.hover()
    await work.getByRole('button', { name: /Work/ }).click()
    await expect(page.getByTestId('move-down')).toHaveCount(0)
    await page.getByTestId('move-up').click()
    await expect(rows(page, 'calendar-list')).toHaveText(['Work', 'Personal'])
    await expect.poll(() => namesFromApi(page, '/api/v1/calendars')).toEqual(['Work', 'Personal'])

    const from = await boxOf(row(page, 'calendar-list', 'Work'))
    await page.mouse.move(from.x + 60, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + 60, from.y + from.height * 1.8, { steps: 4 })
    await expect(row(page, 'calendar-list', 'Work')).toHaveAttribute('data-lifted', 'true')
    await page.keyboard.press('Escape')
    await page.mouse.up()
    await expect(rows(page, 'calendar-list')).toHaveText(['Work', 'Personal'])
  })
})

test.describe('on a touch screen', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(!isMobile, 'A long press in the drawer')
  })

  test('a long press lifts a row in the drawer, a swipe only scrolls', async ({ page }) => {
    await addCalendars(page, ['Work', 'Family'])
    await page.goto(`/agenda/${MONDAY}`)
    await page.getByTestId('menu-button').click()
    const drawer = page.getByTestId('drawer')
    await expect(rows(drawer, 'calendar-list')).toHaveText(['Personal', 'Work', 'Family'])
    // Measured once it has slid all the way in.
    await expect.poll(async () => (await boxOf(drawer)).x).toBe(0)
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove', x: number, y: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y }] })
    const lift = () => cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    const from = await boxOf(row(drawer, 'calendar-list', 'Family'))
    const to = await boxOf(row(drawer, 'calendar-list', 'Personal'))
    const x = from.x + 80
    const y = from.y + from.height / 2

    // Straight away, the finger scrolls: nothing moves.
    await touch('touchStart', x, y)
    for (let step = 1; step <= 4; step++) await touch('touchMove', x, y - step * 25)
    await lift()
    await expect(rows(drawer, 'calendar-list')).toHaveText(['Personal', 'Work', 'Family'])

    // After a long press it carries the row, even when it first goes sideways, the way that
    // would close the drawer.
    await touch('touchStart', x, y)
    await page.waitForTimeout(600)
    await expect(row(drawer, 'calendar-list', 'Family')).toHaveAttribute('data-lifted', 'true')
    await touch('touchMove', x - 40, y)
    for (let step = 1; step <= 6; step++) {
      await touch('touchMove', x - 40, y + ((to.y + 4 - y) * step) / 6)
    }
    await lift()
    await expect(drawer).toBeVisible()
    await expect(rows(drawer, 'calendar-list')).toHaveText(['Family', 'Personal', 'Work'])
    await expect
      .poll(() => namesFromApi(page, '/api/v1/calendars'))
      .toEqual(['Family', 'Personal', 'Work'])
  })
})

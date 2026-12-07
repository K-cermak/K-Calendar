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

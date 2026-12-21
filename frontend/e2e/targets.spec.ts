import type { Locator } from '@playwright/test'
import { expect, test } from './helpers'

/**
 * Points 21 px out from a control's centre, along each side shorter than 44 px, that do not reach
 * it. A tap target is at least 44 px even where the control looks smaller (SPEC 11).
 */
async function misses(control: Locator): Promise<number> {
  await control.scrollIntoViewIfNeeded()
  return control.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const x = box.left + box.width / 2
    const y = box.top + box.height / 2
    const points: [number, number][] = []
    if (box.height < 44) points.push([x, y - 21], [x, y + 21])
    if (box.width < 44) points.push([x - 21, y], [x + 21, y])
    return points.filter(([px, py]) => {
      const hit = document.elementFromPoint(px, py)
      const label = hit?.closest('label')
      return !(
        hit &&
        (element.contains(hit) || (label && (label.control === element || label.contains(element))))
      )
    }).length
  })
}

test('small controls in the settings take a finger', async ({ page, isMobile, browser, user }) => {
  test.skip(!isMobile, 'Tap targets are for touch screens.')
  await page.goto('/settings/profile')
  await expect(page.getByTestId('working-hours')).toBeVisible()
  const workingHours = page.getByTestId('working-hours-enabled')
  expect(await misses(workingHours)).toBe(0)
  await workingHours.click()
  expect(await misses(page.getByRole('button', { name: 'Add time' }).first())).toBe(0)

  await page.goto('/settings/tokens')
  for (const name of ['Read', 'Read and write']) {
    expect(await misses(page.getByRole('radio', { name, exact: true }))).toBe(0)
  }

  // A second session, to have one to sign out.
  const other = await browser.newContext()
  await other.request.post(`${new URL(page.url()).origin}/api/v1/auth/login`, {
    data: { email: user.email, password: user.password },
  })
  await page.goto('/settings/security')
  for (const name of ['Sign out', 'Sign out everywhere else']) {
    expect(await misses(page.getByRole('button', { name, exact: true }).first())).toBe(0)
  }
  await other.close()
})

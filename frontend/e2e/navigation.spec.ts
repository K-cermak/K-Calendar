import { expect, test } from './helpers'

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

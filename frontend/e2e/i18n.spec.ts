import { expect, test } from './helpers'

test('the sign-in page follows the device language', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'de-AT' })
  const page = await context.newPage()
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await context.close()
})

test('a chosen language follows the user to another device', async ({ browser, user }) => {
  const signIn = async (locale: string) => {
    const context = await browser.newContext({ locale })
    await context.request.post('/api/v1/auth/login', { data: user })
    const page = await context.newPage()
    await page.goto('/settings/profile')
    return page
  }

  const phone = await signIn('de-DE')
  const language = phone.locator('#profile-language')
  await expect(language).toHaveValue('system')
  await expect(phone.getByText('Sprache', { exact: true })).toBeVisible()
  // The server learns the device's language for e-mails and notifications.
  await expect
    .poll(async () => ((await (await phone.request.get('/api/v1/me')).json()) as Me).device_locale)
    .toBe('de')
  await language.selectOption('ar')
  await expect(phone.locator('html')).toHaveAttribute('dir', 'rtl')
  await expect(phone.locator('html')).toHaveAttribute('lang', 'ar')
  // The phone shows the language before the server has it.
  await expect
    .poll(async () => ((await (await phone.request.get('/api/v1/me')).json()) as Me).locale)
    .toBe('ar')

  const laptop = await signIn('cs-CZ')
  await expect(laptop.locator('html')).toHaveAttribute('lang', 'ar')
  await laptop.locator('#profile-language').selectOption('system')
  await expect(laptop.locator('html')).toHaveAttribute('lang', 'cs')
  await expect(laptop.locator('html')).toHaveAttribute('dir', 'ltr')
  await expect(laptop.getByText('Jazyk', { exact: true })).toBeVisible()
})

interface Me {
  locale: string
  device_locale: string | null
}

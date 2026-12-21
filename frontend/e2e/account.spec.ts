import { createHmac } from 'node:crypto'
import { MONDAY, admin, expect, openGrid, test } from './helpers'
import { createEvent } from './api'

/** RFC 6238 TOTP for a base32 secret, as an authenticator app computes it. */
function totp(secret: string, at = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const char of secret.replace(/=+$/, '')) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0')
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)))
  const hash = createHmac('sha1', key).update(counter).digest()
  const offset = hash[hash.length - 1] & 0xf
  const value = (hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return value.toString().padStart(6, '0')
}

test('two-step verification is set up in settings and asked for at sign-in', async ({
  page,
  user,
  browser,
}) => {
  await page.goto('/settings/security')
  await page.getByTestId('totp-start').click()
  const secret = (await page.getByTestId('totp-secret').textContent())!.trim()
  await page.getByLabel('Enter the 6-digit code it shows').fill(totp(secret))
  await page.getByRole('button', { name: 'Turn on' }).click()
  const codes = page.getByTestId('recovery-codes').getByRole('listitem')
  await expect(codes).toHaveCount(10)
  const recovery = (await codes.first().textContent())!.trim()
  // The codes copy as one per line, to be pasted into a password manager or a note.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByTestId('copy-codes').click()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied.split('\n')).toEqual((await codes.allTextContents()).map((code) => code.trim()))
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('totp-settings')).toContainText('10 recovery codes left')

  // A fresh browser needs the password and then a code; a recovery code does too.
  const context = await browser.newContext()
  const login = await context.newPage()
  await login.goto('/login')
  await login.locator('#login-email').fill(user.email)
  await login.locator('#login-password').fill(user.password)
  await login.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(login.getByTestId('totp-step')).toBeVisible()
  await login.getByLabel('Code').fill('000000')
  await login.getByRole('button', { name: 'Verify' }).click()
  await expect(login.getByRole('alert')).toContainText('The code is not correct')
  await login.getByLabel('Code').fill(recovery)
  await login.getByRole('button', { name: 'Verify' }).click()
  await expect(login.getByTestId('calendar-area')).toBeVisible()
  await context.close()
})

test('a read token lists calendars and is refused when it writes or touches tokens', async ({
  page,
  browser,
}) => {
  await page.goto('/settings/tokens')
  const docs = page.getByTestId('api-docs')
  expect((await page.request.get((await docs.getAttribute('href'))!)).status()).toBe(200)
  await page.getByLabel('Name').fill('Reader')
  await page.getByRole('button', { name: 'Create token' }).click()
  const token = await page.getByTestId('new-token').getByRole('textbox').inputValue()
  expect(token).toMatch(/^cal_/)
  await expect(page.getByTestId('tokens')).toContainText('Reader')

  // A bare client, as curl would be: no cookies, only the token.
  const bare = await browser.newContext()
  const headers = { Authorization: `Bearer ${token}` }
  const list = await bare.request.get('/api/v1/calendars', { headers })
  expect(list.status()).toBe(200)
  const write = await bare.request.post('/api/v1/calendars', {
    headers,
    data: { name: 'x', color: 'blue' },
  })
  expect(write.status()).toBe(403)
  const tokens = await bare.request.get('/api/v1/me/tokens', { headers })
  expect(tokens.status()).toBe(403)
  await bare.close()

  await page.getByRole('button', { name: 'Revoke' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Revoke' }).click()
  await expect(page.getByTestId('tokens')).toHaveCount(0)
})

test('an admin deactivates a user, who is then signed out', async ({ page, user, browser }) => {
  const context = await browser.newContext()
  const adminPage = await context.newPage()
  await adminPage.goto('/login')
  await adminPage.locator('#login-email').fill(admin.email)
  await adminPage.locator('#login-password').fill(admin.password)
  await adminPage.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(adminPage.getByTestId('calendar-area')).toBeVisible()
  await adminPage.goto('/admin')
  const row = adminPage.getByRole('listitem').filter({ hasText: user.email })
  await row.getByTestId('user-actions').click()
  await adminPage.getByRole('menuitem', { name: 'Create password reset link' }).click()
  await expect(adminPage.getByTestId('reset-link').getByRole('textbox')).toHaveValue(/\/reset\//)
  await row.getByTestId('user-actions').click()
  await adminPage.getByRole('menuitem', { name: 'Deactivate' }).click()
  await expect(row).toContainText('Deactivated')

  const me = await page.request.get('/api/v1/me')
  expect(me.status()).toBe(401)
  await context.close()
})

test('a user deletes their own account', async ({ page, user }) => {
  await page.goto('/settings/security')
  const section = page.getByTestId('delete-account')
  await section.getByRole('button', { name: 'Delete account' }).click()
  await section.getByLabel('Password').fill(user.password)
  await section.getByRole('button', { name: 'Delete account' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete account' }).click()
  await expect(page).toHaveURL(/\/login$/)

  const login = await page.request.post('/api/v1/auth/login', {
    data: { email: user.email, password: user.password },
  })
  expect(login.status()).toBe(401)
})

test('the theme chosen in the account menu is saved and follows the user', async ({
  page,
  user,
  browser,
}) => {
  await page.goto('/')
  await expect(page.getByTestId('calendar-area')).toBeVisible()
  await page.getByTestId('account-menu').click()
  // The theme shows before the server has it.
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/v1/me') && response.request().method() === 'PATCH',
  )
  await page.getByTestId('theme-dark').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await saved

  const context = await browser.newContext()
  const other = await context.newPage()
  const login = await other.request.post('/api/v1/auth/login', {
    data: { email: user.email, password: user.password },
  })
  expect(login.ok()).toBe(true)
  await other.goto('/')
  await expect(other.getByTestId('calendar-area')).toBeVisible()
  await expect(other.locator('html')).toHaveAttribute('data-theme', 'dark')
  await context.close()
})

test('a time zone is found by typing any part of its name', async ({ page }) => {
  await page.goto('/settings/profile')
  const field = page.getByTestId('timezone-input')
  await field.click()
  const list = page.getByRole('listbox')
  await expect(list.getByRole('option', { name: 'Europe/Prague' })).toBeInViewport()
  await field.fill('new york')
  await expect(list.getByRole('option')).toHaveCount(1)
  await list.getByRole('option', { name: 'America/New_York' }).click()
  await expect(field).toHaveValue('America/New_York')

  await expect
    .poll(async () => (await (await page.request.get('/api/v1/me')).json()).timezone)
    .toBe('America/New_York')
})

test('tags on events show as squares, as names or not at all', async ({ page }) => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
  const event = await createEvent(page, {
    title: 'Flight',
    start: `${tomorrow}T09:00:00`,
    end: `${tomorrow}T10:00:00`,
    tags: ['travel'],
  })
  const tags = page.getByTestId(`agenda-${event.id}`).getByTestId('event-tags')
  await page.goto('/agenda')
  await expect(tags.locator('.cal-tag-marker')).toHaveCount(1)
  await expect(tags).not.toContainText('travel')

  for (const [label, value] of [
    ['Names', 'names'],
    ['Off', 'hidden'],
  ] as const) {
    await page.goto('/settings/profile')
    await page
      .getByRole('radiogroup', { name: 'Tags on events' })
      .getByRole('radio', { name: label })
      .click()
    // The choice shows before the server has it, and the agenda below loads the profile afresh.
    await expect
      .poll(async () => (await (await page.request.get('/api/v1/me')).json()).event_tags)
      .toBe(value)
    await page.goto('/agenda')
    await expect(page.getByTestId(`agenda-${event.id}`)).toBeVisible()
    if (value === 'names') await expect(tags).toContainText('travel')
    else await expect(tags).toHaveCount(0)
  }
})

test('working hours with a break shade the rest of the day in the grid', async ({
  page,
  isMobile,
}) => {
  await openGrid(page, isMobile, MONDAY)
  await expect(page.locator('.cal-fc-off-hours')).toHaveCount(0)

  await page.goto('/settings/profile')
  const section = page.getByTestId('working-hours')
  await section.getByTestId('working-hours-enabled').click()
  const monday = section.getByTestId('working-monday')
  await monday.getByLabel('Monday, until').fill('12:00')
  await monday.getByRole('button', { name: 'Add time' }).click()
  await monday.getByLabel('Monday, from').nth(1).fill('11:00')
  await monday.getByLabel('Monday, until').nth(1).fill('17:00')
  await expect(section.getByText('must not overlap')).toBeVisible()
  await expect(section.getByTestId('working-hours-save')).toBeDisabled()
  await monday.getByLabel('Monday, from').nth(1).fill('13:00')
  await section.getByTestId('working-hours-save').click()
  await expect(section.getByTestId('working-hours-save')).toBeDisabled()

  // The button turns off as soon as the change is sent; the server may not have it yet.
  await expect
    .poll(
      async () =>
        (
          (await (await page.request.get('/api/v1/me')).json()) as {
            working_hours: { monday: { start: string; end: string }[] }
          }
        ).working_hours.monday,
    )
    .toEqual([
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '17:00' },
    ])
  await openGrid(page, isMobile, MONDAY)
  await expect(page.locator('.cal-fc-off-hours').first()).toBeAttached()
})

test('the display name saves on leaving the field, and cannot be left empty', async ({ page }) => {
  await page.goto('/settings/profile')
  const field = page.getByLabel('Display name')
  await field.fill('Grace')
  await field.press('Tab')
  await expect(page.getByTestId('toast')).toContainText('Changes saved')
  await page.reload()
  await expect(field).toHaveValue('Grace')

  await field.fill('  ')
  await field.press('Enter')
  await expect(field).toHaveValue('Grace')
})

test('a new account is checked field by field, with the server’s answer under its field', async ({
  browser,
  playwright,
  baseURL,
  user,
}) => {
  const api = await playwright.request.newContext({ baseURL })
  await api.post('/api/v1/auth/login', { data: { email: admin.email, password: admin.password } })
  const invite = (await (await api.post('/api/v1/admin/invites', { data: {} })).json()) as {
    url: string
  }
  await api.dispose()
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(new URL(invite.url).pathname)
  const submit = page.getByRole('button', { name: 'Create account' })
  await submit.click()
  await expect(page.getByText('Enter a display name.')).toBeVisible()
  await expect(page.getByText('Enter a valid e-mail address.')).toBeVisible()
  await expect(page.getByText('Use at least 10 characters.')).toBeVisible()
  await expect(page.getByLabel('Display name')).toBeFocused()

  await page.getByLabel('Display name').fill('Second me')
  await page.getByLabel('E-mail').fill(user.email)
  await page.getByLabel('Password').fill('a long enough password')
  await submit.click()
  const taken = page.locator('#account-email-error')
  await expect(taken).toHaveText('An account with this e-mail address already exists.')
  await context.close()
})

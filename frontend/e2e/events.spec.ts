import {
  MONDAY,
  TUESDAY,
  WEDNESDAY,
  chooseScope,
  dragEvent,
  eventBlock,
  expect,
  fillTimes,
  layers,
  newEvent,
  openGrid,
  selectTime,
  test,
} from './helpers'
import { createEvent } from './api'

test('quick create puts a new event in the grid', async ({ page, isMobile }) => {
  await openGrid(page, isMobile, MONDAY)
  if (isMobile) {
    // A phone has no room to drag out a time; the round button is its quick way in.
    const editor = await newEvent(page, isMobile)
    await editor.getByLabel('Title').fill('Coffee')
    await fillTimes(editor, MONDAY, '10:00', '11:00')
    await editor.getByTestId('editor-save').click()
    await expect(editor).toHaveCount(0)
    // Closing the editor steps back through the history, which would cut the reload short.
    await layers(page, 0)
  } else {
    await selectTime(page, MONDAY, '10:00', '11:00')
    const quick = page.getByTestId('quick-create')
    await expect(quick).toContainText('10:00')
    await quick.getByLabel('Title').fill('Coffee')
    await quick.getByRole('button', { name: 'Save' }).click()
    await expect(quick).toHaveCount(0)
  }
  await expect(eventBlock(page, 'Coffee')).toContainText('10:00')
  await page.reload()
  await expect(eventBlock(page, 'Coffee')).toBeVisible()
})

test('a repeating event: change one occurrence, then the whole series', async ({
  page,
  isMobile,
}) => {
  await openGrid(page, isMobile, MONDAY)
  const editor = await newEvent(page, isMobile)
  await editor.getByLabel('Title').fill('Standup')
  await fillTimes(editor, MONDAY, '09:00', '09:30')
  await editor.getByTestId('repeat-select').selectOption({ label: 'Every day' })
  await editor.getByTestId('editor-save').click()
  await expect(editor).toHaveCount(0)

  const day = (date: string) => page.locator(`.cal-fc-lane[data-date="${date}"]`)
  if (isMobile) {
    await expect(eventBlock(page, 'Standup')).toHaveCount(1)
    await openGrid(page, isMobile, TUESDAY)
  } else {
    await expect(eventBlock(page, 'Standup')).toHaveCount(7)
  }

  await day(TUESDAY).locator('.cal-event').click()
  await page.getByTestId('detail-edit').click()
  await page.getByTestId('event-editor').getByLabel('Title').fill('Standup with Petr')
  await page.getByTestId('editor-save').click()
  await chooseScope(page, 'This event')
  await expect(day(TUESDAY).locator('.cal-event')).toContainText('Standup with Petr')

  await openGrid(page, isMobile, MONDAY)
  await day(MONDAY).locator('.cal-event').click()
  await page.getByTestId('detail-edit').click()
  await page.getByTestId('event-editor').getByLabel('Title').fill('Daily sync')
  await page.getByTestId('editor-save').click()
  await chooseScope(page, 'All events')
  await expect(day(MONDAY).locator('.cal-event')).toContainText('Daily sync')

  // Only the title changed, so the occurrence edited on its own keeps its own title (SPEC 5).
  await openGrid(page, isMobile, TUESDAY)
  await expect(day(TUESDAY).locator('.cal-event')).toContainText('Standup with Petr')
  if (!isMobile) await expect(eventBlock(page, 'Daily sync')).toHaveCount(6)
})

test('dragging an event moves it to another day and time', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Dragging is a pointer gesture; phones edit times in the form.')
  const event = await createEvent(page, {
    title: 'Dentist',
    start: `${MONDAY}T10:00:00`,
    end: `${MONDAY}T11:00:00`,
  })
  await openGrid(page, isMobile, MONDAY)
  await dragEvent(page, 'Dentist', WEDNESDAY, '14:00')
  await expect(page.getByTestId('toast')).toContainText('Event moved')
  await expect(
    page.locator(`.cal-fc-lane[data-date="${WEDNESDAY}"]`).locator('.cal-event'),
  ).toContainText('14:00')
  const moved = (await (await page.request.get(`/api/v1/events/${event.id}`)).json()) as {
    start: string
  }
  expect(moved.start).toBe(`${WEDNESDAY}T14:00:00`)
})

test('closing the editor with changes asks to save, keep editing or discard', async ({
  page,
  isMobile,
}) => {
  await createEvent(page, {
    title: 'Dentist',
    start: `${MONDAY}T08:00:00`,
    end: `${MONDAY}T09:00:00`,
    tags: ['health'],
    rrule: 'FREQ=WEEKLY',
  })
  await openGrid(page, isMobile, MONDAY)
  const editor = page.getByTestId('event-editor')
  const prompt = page.getByTestId('unsaved-dialog')
  const openEditor = async () => {
    await eventBlock(page, 'Dentist').click()
    await page.getByTestId('detail-edit').click()
    await expect(editor).toBeVisible()
  }

  // Unchanged, it closes without a question, though the fields were filled from a repeating event.
  await openEditor()
  await page.keyboard.press('Escape')
  await expect(editor).toHaveCount(0)

  await openEditor()
  await editor.getByLabel('Title').fill('Dentist at 8')
  await page.keyboard.press('Escape')
  // The question dims the editor behind it, so the editor does not get the pointer there.
  const field = (await editor.getByLabel('Title').boundingBox())!
  const reachesEditor = await page.evaluate(
    ([x, y]) => !!document.elementFromPoint(x, y)?.closest('[data-testid="event-editor"]'),
    [field.x + 4, field.y + 4],
  )
  expect(reachesEditor).toBe(false)
  await prompt.getByRole('button', { name: 'Keep editing' }).click()
  await expect(editor.getByLabel('Title')).toHaveValue('Dentist at 8')

  await page.getByRole('button', { name: 'Close' }).click()
  await prompt.getByRole('button', { name: 'Discard' }).click()
  await expect(editor).toHaveCount(0)
  await expect(eventBlock(page, 'Dentist')).toBeVisible()

  await openEditor()
  await editor.getByLabel('Title').fill('Dentist at 8')
  // The corner of the dimmed page, which neither the dialog nor the phone's sheet covers.
  await page
    .locator('.ui-overlay, .ui-sheet-backdrop')
    .last()
    .click({ position: { x: 8, y: 8 } })
  await expect(prompt.getByRole('button', { name: 'Save' })).toBeFocused()
  await page.keyboard.press('Enter')
  await chooseScope(page, 'This event')
  await expect(editor).toHaveCount(0)
  await expect(eventBlock(page, 'Dentist at 8')).toBeVisible()
})

test('the chosen time stays marked while quick create is filled in', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone opens the full editor instead of quick create.')
  const quick = page.getByTestId('quick-create')
  const highlight = page.locator('.cal-fc-highlight')

  await page.goto(`/month/${MONDAY}`)
  await page.locator(`.cal-fc-cell[data-date="${WEDNESDAY}"]`).click()
  await expect(quick).toBeVisible()
  await expect(highlight).toHaveCount(1)
  await quick.getByLabel('Title').click()
  await quick.getByLabel('Title').fill('Picnic')
  await expect(highlight).toHaveCount(1)

  // Closing quick create clears the mark.
  await quick.getByRole('button', { name: 'Cancel' }).click()
  await expect(highlight).toHaveCount(0)

  await openGrid(page, isMobile, MONDAY)
  await selectTime(page, MONDAY, '10:00', '11:00')
  await quick.getByLabel('Title').click()
  await expect(page.getByTestId('selection-mirror')).toBeVisible()
})

test('a day chosen before the calendars have loaded still opens quick create', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'A phone opens the full editor instead of quick create.')
  let release = (): void => undefined
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/v1/calendars', async (route) => {
    await held
    await route.fallback()
  })
  await page.goto(`/month/${MONDAY}`)
  await page.locator(`.cal-fc-cell[data-date="${WEDNESDAY}"]`).click()
  release()
  await expect(page.getByTestId('quick-create')).toBeVisible()
})

test('a save that fails says so where the Save button is', async ({ page, isMobile }) => {
  await openGrid(page, isMobile, MONDAY)
  const editor = await newEvent(page, isMobile)
  await editor.getByLabel('Title').fill('Dentist')
  await page.route('**/api/v1/events', (route) =>
    route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.fallback(),
  )
  await editor.getByTestId('editor-save').click()
  await expect(page.getByTestId('editor-error')).toBeInViewport()
  await expect(page.getByTestId('editor-error')).toContainText('Could not reach the server')
})

test('a tag filter stays in sight above the calendar, and comes off there', async ({
  page,
  isMobile,
}) => {
  await createEvent(page, {
    title: 'Physio',
    start: `${MONDAY}T08:00:00`,
    end: `${MONDAY}T09:00:00`,
    tags: ['health'],
  })
  await createEvent(page, {
    title: 'Standup',
    start: `${MONDAY}T10:00:00`,
    end: `${MONDAY}T10:30:00`,
  })
  await openGrid(page, isMobile, MONDAY)
  if (isMobile) await page.getByTestId('menu-button').click()
  await page.getByTestId('tag-list').getByRole('button', { name: 'health', exact: true }).click()
  if (isMobile) await page.keyboard.press('Escape')
  else await page.getByTestId('menu-button').click()

  const bar = page.getByTestId('tag-filter-bar')
  await expect(bar).toBeVisible()
  await expect(eventBlock(page, 'Standup')).toHaveCount(0)
  await bar.getByRole('button', { name: 'Stop filtering by health' }).click()
  await expect(bar).toHaveCount(0)
  await expect(eventBlock(page, 'Standup')).toBeVisible()
  await expect(eventBlock(page, 'Physio')).toBeVisible()
})

test('the agenda dims what is over by the server’s clock', async ({ page }) => {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague' }).format(new Date())
  const day = (offset: number) => {
    const date = new Date(`${today}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() + offset)
    return date.toISOString().slice(0, 10)
  }
  await createEvent(page, {
    title: 'Yesterday’s run',
    start: `${day(-1)}T07:00:00`,
    end: `${day(-1)}T08:00:00`,
  })
  await createEvent(page, {
    title: 'Tomorrow’s run',
    start: `${day(1)}T07:00:00`,
    end: `${day(1)}T08:00:00`,
  })
  await page.goto(`/agenda/${day(-1)}`)
  const row = (title: string) => page.locator('[data-testid^="agenda-"]').filter({ hasText: title })
  await expect(row('Yesterday’s run')).toHaveClass(/cal-past/)
  await expect(row('Tomorrow’s run')).toBeVisible()
  await expect(row('Tomorrow’s run')).not.toHaveClass(/cal-past/)
})

test('the detail says how an event repeats and when it reminds', async ({ page, isMobile }) => {
  await createEvent(page, {
    title: 'Choir',
    start: `${MONDAY}T18:00:00`,
    end: `${MONDAY}T19:30:00`,
    rrule: 'FREQ=WEEKLY;BYDAY=MO,TH',
    reminders: [10, 1440],
  })
  await openGrid(page, isMobile, MONDAY)
  await eventBlock(page, 'Choir').first().click()
  const detail = page.getByTestId('event-detail')
  await expect(detail.getByTestId('detail-repeat')).toContainText('Every week, on Monday, Thursday')
  await expect(detail.getByTestId('detail-reminders')).toContainText('10 minutes before')
  await expect(detail.getByTestId('detail-reminders')).toContainText('1 day before')
})

test('an event saved into a hidden calendar says so, and can show it', async ({
  page,
  isMobile,
}) => {
  const created = await page.request.post('/api/v1/calendars', {
    data: { name: 'Archive', color: 'graphite' },
  })
  const archive = (await created.json()) as { id: number }
  await page.request.patch(`/api/v1/calendars/${archive.id}`, { data: { is_visible: false } })
  await openGrid(page, isMobile, MONDAY)
  const editor = await newEvent(page, isMobile)
  await editor.getByLabel('Title').fill('Old invoice')
  await editor.getByLabel('Calendar').selectOption({ label: 'Archive' })
  await fillTimes(editor, MONDAY, '10:00', '11:00')
  await editor.getByTestId('editor-save').click()
  const toast = page.getByTestId('toast')
  await expect(toast).toContainText('Saved to Archive, which is hidden')
  await expect(eventBlock(page, 'Old invoice')).toHaveCount(0)
  await toast.getByRole('button', { name: 'Show' }).click()
  await expect(eventBlock(page, 'Old invoice')).toBeVisible()
})

test('a click on a time starts an hour, as a tap does on a phone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'A phone opens the full editor, with an hour already.')
  await openGrid(page, isMobile, MONDAY)
  const slot = page.locator('.cal-fc-slot[data-time="13:30:00"]')
  await slot.scrollIntoViewIfNeeded()
  const lane = await page.locator(`.cal-fc-lane[data-date="${MONDAY}"]`).boundingBox()
  const row = await slot.boundingBox()
  await page.mouse.click(lane!.x + lane!.width / 2, row!.y + row!.height / 2)
  const quick = page.getByTestId('quick-create')
  await expect(quick).toContainText('13:30')
  await expect(quick).toContainText('14:30')
  await expect(page.getByTestId('selection-mirror')).toBeVisible()
})

test('a calendar’s name waits for a tap on a touch screen, but a new calendar starts with it', async ({
  page,
  isMobile,
}) => {
  await openGrid(page, isMobile, MONDAY)
  if (isMobile) await page.getByTestId('menu-button').click()
  await page.getByRole('button', { name: 'Actions for Personal' }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  const name = page.locator('#settings-name')
  await expect(name).toBeVisible()
  if (isMobile) await expect(name).not.toBeFocused()
  else await expect(name).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(name).toHaveCount(0)

  if (isMobile && !(await page.getByTestId('drawer').isVisible()))
    await page.getByTestId('menu-button').click()
  await page.getByTestId('add-calendar').click()
  await page.getByTestId('new-calendar').click()
  await expect(page.locator('#calendar-name')).toBeFocused()
})

test('a new event typed into January at the end of the year lands in the next one', async ({
  page,
  isMobile,
}) => {
  await page.route('**/api/v1/me/clock*', (route) =>
    route.fulfill({ json: { timezone: 'Europe/Prague', now: '2026-12-29T10:00:00' } }),
  )
  await openGrid(page, isMobile, '2026-12-29')
  const editor = await newEvent(page, isMobile)
  const start = editor.locator('#event-start-date')
  await start.fill('2026-01-25')
  await editor.getByLabel('Title').click()
  await expect(start).toHaveValue('2027-01-25')
  await expect(editor.locator('#event-end-date')).toHaveValue('2027-01-25')
  // A past year chosen on purpose stays.
  await start.fill('2026-01-25')
  await editor.getByLabel('Title').click()
  await expect(start).toHaveValue('2026-01-25')
})

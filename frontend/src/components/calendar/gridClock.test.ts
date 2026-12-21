import { describe, expect, it } from 'vitest'
import { parseDateTime } from '@/dates'
import { clockOptions, scrollTime, serverNow } from './gridClock'

describe('clockOptions', () => {
  it('shows no now line before the server has answered', () => {
    expect(clockOptions(null).nowIndicator).toBe(false)
  })

  it('shows the now line once the server has answered, and opens the grid near it', () => {
    const options = clockOptions(parseDateTime('2027-02-01T21:23:00'))
    expect(options.nowIndicator).toBe(true)
    expect(options.scrollTime).toBe(scrollTime(21))
  })
})

describe('serverNow', () => {
  it('takes the latest server wall-clock time as it is, without a zone conversion', () => {
    let now = parseDateTime('2027-02-01T21:23:00')
    const read = serverNow(() => now)
    expect(read()).toBe('2027-02-01T21:23:00')
    now = parseDateTime('2027-02-01T21:24:00')
    expect(read()).toBe('2027-02-01T21:24:00')
  })
})

describe('scrollTime', () => {
  it('opens an hour before, with the label above it in view', () => {
    expect(scrollTime(21)).toBe('19:45:00')
    expect(scrollTime(1)).toBe('00:00:00')
    expect(scrollTime(0)).toBe('00:00:00')
  })
})

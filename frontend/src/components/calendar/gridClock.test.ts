import { describe, expect, it } from 'vitest'
import { parseDateTime } from '@/dates'
import { clockOptions, scrollTime } from './gridClock'

describe('clockOptions', () => {
  it('shows no now line and no clock of its own before the server has answered', () => {
    const options = clockOptions(null)
    expect(options.nowIndicator).toBe(false)
    expect(options).not.toHaveProperty('now')
  })

  it('takes the server wall-clock time as it is, without a zone conversion', () => {
    const options = clockOptions(parseDateTime('2027-02-01T21:23:00'))
    expect(options.nowIndicator).toBe(true)
    expect(options.now).toBe('2027-02-01T21:23:00')
    expect(options.scrollTime).toBe(scrollTime(21))
  })
})

describe('scrollTime', () => {
  it('opens an hour before, with the label above it in view', () => {
    expect(scrollTime(21)).toBe('19:45:00')
    expect(scrollTime(1)).toBe('00:00:00')
    expect(scrollTime(0)).toBe('00:00:00')
  })
})

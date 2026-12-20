import { describe, expect, it } from 'vitest'
import { drawerEdge, isRangeSwipe } from './useRangeSwipe'

describe('isRangeSwipe', () => {
  it('counts a swipe however slowly it was made', () => {
    expect(isRangeSwipe(200, 5, 200)).toBe(true)
    expect(isRangeSwipe(-200, 5, 1200)).toBe(true)
  })

  it('counts a short quick flick', () => {
    expect(isRangeSwipe(40, 3, 50)).toBe(true)
    expect(isRangeSwipe(40, 3, 400)).toBe(false)
  })

  it('leaves scrolling alone', () => {
    expect(isRangeSwipe(70, 60, 300)).toBe(false)
    expect(isRangeSwipe(30, 35, 30)).toBe(false)
  })
})

describe('drawerEdge', () => {
  it('is the left quarter of a phone, and never narrower than 48 px', () => {
    const width = (value: number) =>
      Object.defineProperty(window, 'innerWidth', { value, configurable: true })
    width(400)
    expect(drawerEdge()).toBe(100)
    width(160)
    expect(drawerEdge()).toBe(48)
  })
})

import { describe, expect, it } from 'vitest'
import { dropIndex, moveItem, shiftFor } from './useReorder'

// Four rows of 36 px from the top of the list.
const middles = [18, 54, 90, 126]

describe('moveItem', () => {
  it('moves down and up', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c'])
  })

  it('leaves the list alone when the row stays', () => {
    const items = ['a', 'b']
    expect(moveItem(items, 1, 1)).toEqual(['a', 'b'])
    expect(items).toEqual(['a', 'b'])
  })
})

describe('dropIndex', () => {
  it('stays put until the middle of the next row is passed', () => {
    expect(dropIndex(middles, 1, 54 + 30)).toBe(1)
    expect(dropIndex(middles, 1, 91)).toBe(2)
    expect(dropIndex(middles, 1, 17)).toBe(0)
  })

  it('reaches both ends, also when held at the edge of the list', () => {
    expect(dropIndex(middles, 0, 200)).toBe(3)
    expect(dropIndex(middles, 3, -10)).toBe(0)
    expect(dropIndex(middles, 0, 126)).toBe(3)
    expect(dropIndex(middles, 3, 18)).toBe(0)
  })
})

describe('shiftFor', () => {
  it('moves the rows passed on the way down up, and those passed on the way up down', () => {
    expect([0, 1, 2, 3].map((i) => shiftFor(i, 0, 2, 36))).toEqual([0, -36, -36, 0])
    expect([0, 1, 2, 3].map((i) => shiftFor(i, 3, 1, 36))).toEqual([0, 36, 36, 0])
  })

  it('moves nothing while the row is over its own place', () => {
    expect([0, 1, 2].map((i) => shiftFor(i, 1, 1, 36))).toEqual([0, 0, 0])
  })
})

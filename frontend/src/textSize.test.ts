import { afterEach, describe, expect, it } from 'vitest'
import { applyTextSize, parseTextSize, rememberedTextSize, setTextSize } from './textSize'

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.textSize
})

describe('applyTextSize', () => {
  it('sets data-text-size for a size other than the default and removes it for the default', () => {
    const root = document.createElement('html')
    applyTextSize('xl', root)
    expect(root.dataset.textSize).toBe('xl')
    applyTextSize('m', root)
    expect(root.dataset.textSize).toBeUndefined()
  })
})

describe('parseTextSize', () => {
  it('accepts known sizes only', () => {
    expect(parseTextSize('l')).toBe('l')
    expect(parseTextSize('xxl')).toBeNull()
    expect(parseTextSize(null)).toBeNull()
  })
})

describe('setTextSize', () => {
  it('applies the size and remembers it on the device', () => {
    setTextSize('s')
    expect(document.documentElement.dataset.textSize).toBe('s')
    expect(rememberedTextSize()).toBe('s')
    setTextSize('m')
    expect(rememberedTextSize()).toBe('m')
    expect(document.documentElement.dataset.textSize).toBeUndefined()
  })
})

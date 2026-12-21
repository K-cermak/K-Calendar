import { describe, expect, it } from 'vitest'
import { trackInputModality } from './inputModality'

describe('trackInputModality', () => {
  it('follows the last key or pointer', () => {
    const root = document.createElement('html')
    trackInputModality(root)
    window.dispatchEvent(new Event('pointerdown'))
    expect(root.dataset.input).toBe('pointer')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }))
    expect(root.dataset.input).toBe('keyboard')
  })
})

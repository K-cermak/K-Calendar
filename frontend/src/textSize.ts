import { ref } from 'vue'

/** The device setting "Text size" (SPEC 11, Zoom); m is the default. */
export const textSizes = ['s', 'm', 'l', 'xl'] as const

export type TextSize = (typeof textSizes)[number]

const STORAGE_KEY = 'textSize'

/**
 * How much larger than the default the type unit is (--type in tokens.css), from this setting and
 * on iOS from the system's text size. The time grid re-measures its rows when it changes.
 */
export const typeScale = ref(1)

export function parseTextSize(value: unknown): TextSize | null {
  return textSizes.find((size) => size === value) ?? null
}

/** Reads the type unit back from the page, as iOS decides part of it. */
export function measureType(): void {
  const probe = document.createElement('div')
  probe.style.cssText = 'position: absolute; visibility: hidden; width: var(--type)'
  document.body.append(probe)
  typeScale.value = probe.getBoundingClientRect().width / 16 || 1
  probe.remove()
}

export function applyTextSize(size: TextSize, root: HTMLElement = document.documentElement): void {
  if (size === 'm') delete root.dataset.textSize
  else root.dataset.textSize = size
  if (document.body) measureType()
}

/** The setting belongs to the device, like the theme's copy for the first paint. */
export function rememberedTextSize(): TextSize {
  try {
    return parseTextSize(localStorage.getItem(STORAGE_KEY)) ?? 'm'
  } catch {
    return 'm'
  }
}

export function setTextSize(size: TextSize): void {
  applyTextSize(size)
  try {
    if (size === 'm') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, size)
  } catch {
    // Without storage the size holds until the app is closed.
  }
}

/** Keeps the type unit measured while the app runs. */
export function startTextSize(): void {
  measureType()
  // iOS changes its text size in the Settings app, so while this one is in the background.
  document.addEventListener('visibilitychange', measureType)
  window.addEventListener('resize', measureType)
}

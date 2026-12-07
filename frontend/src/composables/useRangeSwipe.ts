import { onScopeDispose, watch, type Ref } from 'vue'

const MIN_DISTANCE = 60
const MAX_DRIFT = 40
const MAX_DURATION_MS = 600
/** How far from the left edge a swipe that opens the phone drawer may start (SPEC 11). */
export const DRAWER_EDGE_PX = 48
// A swipe ends with a finger lifting over the grid, which would also read as a tap on it.
const TAP_AFTER_SWIPE_MS = 400

let lastSwipe = -Infinity

/** Whether a swipe has just ended, so the tap the grid sees in the same lift is not one. */
export function justSwiped(): boolean {
  return performance.now() - lastSwipe < TAP_AFTER_SWIPE_MS
}

/**
 * Calls back with -1 or 1 after a quick horizontal swipe (right means back). Slow or vertical
 * movements are scrolling, and a long press starts a drag in the grid, so neither counts.
 */
export function useRangeSwipe(
  target: Ref<HTMLElement | null>,
  onSwipe: (direction: -1 | 1) => void,
) {
  let start: { x: number; y: number; time: number } | null = null

  const down = (e: TouchEvent) => {
    const touch = e.touches[0]
    // A touch at the left edge is the phone drawer's swipe.
    start =
      e.touches.length === 1 && touch && touch.clientX > DRAWER_EDGE_PX
        ? { x: touch.clientX, y: touch.clientY, time: Date.now() }
        : null
  }
  const up = (e: TouchEvent) => {
    const touch = e.changedTouches[0]
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const quick = Date.now() - start.time < MAX_DURATION_MS
    start = null
    if (quick && Math.abs(dx) >= MIN_DISTANCE && Math.abs(dy) <= MAX_DRIFT) {
      lastSwipe = performance.now()
      onSwipe(dx < 0 ? 1 : -1)
    }
  }

  const stop = watch(
    target,
    (element, _old, onCleanup) => {
      if (!element) return
      element.addEventListener('touchstart', down, { passive: true })
      element.addEventListener('touchend', up, { passive: true })
      onCleanup(() => {
        element.removeEventListener('touchstart', down)
        element.removeEventListener('touchend', up)
      })
    },
    { immediate: true },
  )
  onScopeDispose(stop)
}

import { onScopeDispose, watch, type Ref } from 'vue'
import { FLICK_MIN_PX, FLICK_PX_PER_MS } from './useSwipe'

const MIN_DISTANCE = 60
const MAX_DRIFT = 40
// A swipe ends with a finger lifting over the grid, which would also read as a tap on it.
const TAP_AFTER_SWIPE_MS = 400

/**
 * How far from the left edge a swipe that opens the phone drawer may start: the left quarter of
 * the screen (SPEC 11). A swipe that starts further right moves the range.
 */
export function drawerEdge(): number {
  return Math.max(48, window.innerWidth / 4)
}

let lastSwipe = -Infinity
let gridDrag = false
let draggedThisTouch = false

/** Whether a swipe has just ended, so the tap the grid sees in the same lift is not one. */
export function justSwiped(): boolean {
  return performance.now() - lastSwipe < TAP_AFTER_SWIPE_MS
}

/** Called by the grid while a long press has picked an event (or a time) up under the finger. */
export function setGridDrag(dragging: boolean): void {
  gridDrag = dragging
  if (dragging) draggedThisTouch = true
}

/** Whether the grid is moving something under the finger, which no swipe may take over. */
export function gridDragging(): boolean {
  return gridDrag
}

/**
 * Whether a finger that went `dx` sideways and `dy` up or down in `ms` swiped: far enough, or a
 * quick flick, and mostly sideways. How slowly it went does not matter, so a deliberate swipe
 * counts; a long press that picked something up never does.
 */
export function isRangeSwipe(dx: number, dy: number, ms: number): boolean {
  const distance = Math.abs(dx)
  const flick = distance > FLICK_MIN_PX && distance / Math.max(1, ms) > FLICK_PX_PER_MS
  return (distance >= MIN_DISTANCE || flick) && Math.abs(dy) <= MAX_DRIFT && distance > Math.abs(dy)
}

/** Calls back with -1 or 1 after a horizontal swipe (right means back). */
export function useRangeSwipe(
  target: Ref<HTMLElement | null>,
  onSwipe: (direction: -1 | 1) => void,
) {
  let start: { x: number; y: number; time: number } | null = null

  const down = (e: TouchEvent) => {
    const touch = e.touches[0]
    draggedThisTouch = false
    start =
      e.touches.length === 1 && touch && touch.clientX > drawerEdge()
        ? { x: touch.clientX, y: touch.clientY, time: e.timeStamp }
        : null
  }
  const up = (e: TouchEvent) => {
    const touch = e.changedTouches[0]
    if (!start || !touch) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    const ms = e.timeStamp - start.time
    start = null
    // The grid ends its drag on the same lift, before this listener hears of it.
    if (draggedThisTouch || gridDrag) return
    if (isRangeSwipe(dx, dy, ms)) {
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

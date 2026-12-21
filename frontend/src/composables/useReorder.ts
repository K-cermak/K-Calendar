import { onBeforeUnmount, ref, type CSSProperties, type Ref } from 'vue'
import { LONG_PRESS_MS, SLOP_PX } from './useSwipe'

// A mouse has to move this far with the button down before the row comes away, so a click stays a click.
const MOUSE_SLOP_PX = 4

let active = false

/** Whether a row of a list is being moved, which no swipe may take over. */
export function reordering(): boolean {
  return active
}

/** `items` with the one at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items]
  const [item] = result.splice(from, 1)
  if (item !== undefined) result.splice(to, 0, item)
  return result
}

/**
 * Where a row lifted from `origin` lands when its middle is at `center`: past every other row whose
 * middle it has reached. `middles` are the rows' middles before the row came away.
 */
export function dropIndex(middles: readonly number[], origin: number, center: number): number {
  let target = origin
  middles.forEach((middle, index) => {
    if (index < origin && center <= middle) target--
    if (index > origin && center >= middle) target++
  })
  return target
}

/** How far a row of `height` px that is not lifted moves aside, so the lifted one has room. */
export function shiftFor(index: number, origin: number, target: number, height: number): number {
  if (origin < index && index <= target) return -height
  if (target <= index && index < origin) return height
  return 0
}

interface Press {
  id: number
  pointerId: number
  touch: boolean
  x: number
  y: number
  timer?: ReturnType<typeof setTimeout>
}

interface Lift {
  origin: number
  target: number
  tops: number[]
  heights: number[]
  offset: number
}

export interface ReorderOptions {
  /** The list; its children are the rows, in the order of `ids`. */
  list: Ref<HTMLElement | null>
  ids: () => number[]
  enabled: () => boolean
  /** The rows were dropped in a new order. */
  commit: (ids: number[]) => void
}

/**
 * Moving the rows of a short list by hand (SPEC 7): a mouse drags a row at once, a finger after a
 * long press, as events in the grid, so that a swipe still scrolls. While a row is lifted the
 * others move aside under it; it is dropped where the finger or the pointer lifts.
 */
export function useReorder(options: ReorderOptions) {
  const lifted = ref<number | null>(null)
  const lift = ref<Lift | null>(null)
  // Just dropped: the rows are in their new order already and must not slide there again.
  const dropped = ref(false)
  let press: Press | null = null

  function start(event: PointerEvent, id: number): void {
    if (press || !options.enabled() || !event.isPrimary || event.button !== 0) return
    // A row's menu opens on its own press.
    if (event.target instanceof Element && event.target.closest('[aria-haspopup]')) return
    const touch = event.pointerType !== 'mouse'
    press = { id, pointerId: event.pointerId, touch, x: event.clientX, y: event.clientY }
    if (touch) press.timer = setTimeout(pickUp, LONG_PRESS_MS)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    // Only a listener that is not passive keeps the list from scrolling under a lifted row.
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('contextmenu', onContextMenu)
    window.addEventListener('keydown', onKey)
  }

  function pickUp(): void {
    const rows = [...(options.list.value?.children ?? [])] as HTMLElement[]
    const origin = press ? options.ids().indexOf(press.id) : -1
    if (!press || origin < 0 || rows.length !== options.ids().length) return finish()
    const boxes = rows.map((row) => row.getBoundingClientRect())
    lift.value = {
      origin,
      target: origin,
      tops: boxes.map((box) => box.top),
      heights: boxes.map((box) => box.height),
      offset: 0,
    }
    lifted.value = press.id
    active = true
    window.getSelection()?.removeAllRanges()
    // A short buzz when a finger picks the row up, where the device can (Android).
    if (press.touch) navigator.vibrate?.(10)
  }

  function onMove(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return
    const dx = event.clientX - press.x
    const dy = event.clientY - press.y
    const current = lift.value
    if (!current) {
      const distance = Math.hypot(dx, dy)
      // A finger that moves before the long press is scrolling.
      if (press.touch && distance > SLOP_PX) finish()
      else if (!press.touch && distance > MOUSE_SLOP_PX) pickUp()
      return
    }
    const { origin, tops, heights } = current
    const last = tops.length - 1
    const height = heights[origin] ?? 0
    const top = tops[origin] ?? 0
    // The row stays within the list.
    const offset = Math.min(
      Math.max(dy, (tops[0] ?? 0) - top),
      (tops[last] ?? 0) + (heights[last] ?? 0) - top - height,
    )
    const middles = tops.map((rowTop, index) => rowTop + (heights[index] ?? 0) / 2)
    lift.value = {
      ...current,
      offset,
      target: dropIndex(middles, origin, top + offset + height / 2),
    }
  }

  function onUp(event: PointerEvent): void {
    if (!press || event.pointerId !== press.pointerId) return
    const current = lift.value
    if (current) {
      // The press ends in a click on the row, which would toggle it.
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 0)
      if (current.target !== current.origin) {
        dropped.value = true
        options.commit(moveItem(options.ids(), current.origin, current.target))
        requestAnimationFrame(() => (dropped.value = false))
      }
    }
    finish()
  }

  function onCancel(event: PointerEvent): void {
    if (press && event.pointerId === press.pointerId) finish()
  }

  function onTouchMove(event: TouchEvent): void {
    if (lift.value && event.cancelable) event.preventDefault()
  }

  function onContextMenu(event: Event): void {
    // A long press on a phone would also open the system's menu for the row.
    event.preventDefault()
  }

  function onKey(event: KeyboardEvent): void {
    if (event.key === 'Escape' && lift.value) {
      event.stopPropagation()
      finish()
    }
  }

  function swallow(event: Event): void {
    event.preventDefault()
    event.stopPropagation()
  }

  function finish(): void {
    if (press?.timer) clearTimeout(press.timer)
    press = null
    lift.value = null
    lifted.value = null
    active = false
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    window.removeEventListener('touchmove', onTouchMove)
    window.removeEventListener('contextmenu', onContextMenu)
    window.removeEventListener('keydown', onKey)
  }

  /** The style of the row with this id while a row is lifted. */
  function style(id: number): CSSProperties | undefined {
    if (dropped.value) return { transition: 'none' }
    const current = lift.value
    if (!current) return undefined
    const index = options.ids().indexOf(id)
    if (index === current.origin) {
      // It floats, as menus and sheets do: a hairline and the soft shadow (SPEC 11). Inline, so
      // that it outranks the tint a pressed row gets on a touch screen.
      return {
        position: 'relative',
        zIndex: 1,
        background: 'var(--bg)',
        boxShadow: '0 0 0 1px var(--line), var(--float)',
        transform: `translateY(${current.offset}px)`,
        transition: 'none',
      }
    }
    const height = current.heights[current.origin] ?? 0
    const shift = shiftFor(index, current.origin, current.target, height)
    return {
      transform: shift ? `translateY(${shift}px)` : undefined,
      transition: 'transform var(--motion) var(--motion-ease)',
    }
  }

  /** Moves a row one place up or down, as its menu does for the keyboard and screen readers. */
  function moveBy(id: number, step: -1 | 1): void {
    const ids = options.ids()
    const from = ids.indexOf(id)
    const to = from + step
    if (from < 0 || to < 0 || to >= ids.length) return
    options.commit(moveItem(ids, from, to))
  }

  onBeforeUnmount(finish)

  return { start, style, lifted, moveBy }
}

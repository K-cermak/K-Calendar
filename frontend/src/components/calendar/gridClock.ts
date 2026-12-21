import type { CalendarOptions } from '@fullcalendar/vue3'
import type { PlainDateTime } from '@/dates'

/**
 * Opens the grid an hour before `hour`. A quarter of an hour more stays above it, because each
 * hour's label sits on its line and would otherwise be cut in half at the top edge.
 */
export function scrollTime(hour: number): string {
  const first = Math.max(0, hour - 1)
  return first === 0 ? '00:00:00' : `${String(first - 1).padStart(2, '0')}:45:00`
}

/**
 * The grid's clock options. Until the server has said what time it is in the profile's zone the
 * grid shows no now line: the browser's own clock, read by a grid that runs in UTC, would put it
 * at UTC wall-clock time (SPEC 5).
 */
export function clockOptions(
  now: PlainDateTime | null,
): Pick<CalendarOptions, 'nowIndicator' | 'scrollTime'> {
  if (!now) return { nowIndicator: false, scrollTime: scrollTime(9) }
  return { nowIndicator: true, scrollTime: scrollTime(now.hour) }
}

/**
 * The grid's `now`: the server's wall-clock time once it is in, taken as it is. FullCalendar keeps
 * the first `now` it is given, but asks a function every time, so the server's clock takes over
 * without the grid being drawn anew, which would drop a selection or a drag under way.
 */
export function serverNow(read: () => PlainDateTime | null): () => string | Date {
  return () => read()?.toString() ?? new Date()
}

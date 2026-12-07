import { computed, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { parseDate, shift, type PlainDate, type PlainDateTime } from '@/dates'
import { VIEWS, type CalendarView } from '@/router'

/** The view and date in the URL (/:view/:date?), and moving between ranges (SPEC 11). */
export function useCalendarNav(
  defaultView: Ref<CalendarView>,
  now: Ref<PlainDateTime | null>,
  compact: Ref<boolean>,
) {
  const route = useRoute()
  const router = useRouter()

  // The last view shown, so a link to one event keeps the view the user was in.
  let lastView: CalendarView | null = null
  const view = computed<CalendarView>(() => {
    const fromRoute = VIEWS.find((v) => v === route.params.view)
    if (fromRoute) lastView = fromRoute
    return fromRoute ?? lastView ?? defaultView.value
  })
  const today = computed<PlainDate | null>(() => now.value?.toPlainDate() ?? null)
  const anchor = computed<PlainDate | null>(() => {
    const fromRoute = route.params.date
    if (typeof fromRoute === 'string' && fromRoute) {
      try {
        return parseDate(fromRoute)
      } catch {
        return today.value
      }
    }
    return today.value
  })

  function go(nextView: CalendarView, date: PlainDate | null, replace = false): void {
    const isToday = !date || (today.value && date.equals(today.value))
    const target = {
      name: 'calendar',
      params: { view: nextView, date: isToday ? undefined : date.toString() },
    }
    void (replace ? router.replace(target) : router.push(target))
  }

  return {
    view,
    anchor,
    today,
    setView: (next: CalendarView) => go(next, anchor.value),
    // On a phone, swiping through days and back to today replaces the address rather than adding
    // to the history, so Back leaves the calendar instead of walking back through every day.
    goToday: () => go(view.value, null, compact.value),
    goTo: (date: PlainDate, nextView: CalendarView = view.value, replace = false) =>
      go(nextView, date, replace),
    step: (direction: -1 | 1) => {
      if (!anchor.value) return
      go(view.value, shift(view.value, anchor.value, direction, compact.value), compact.value)
    },
  }
}

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/vue3/daygrid'
import timeGridPlugin from '@fullcalendar/vue3/timegrid'
import interactionPlugin from '@fullcalendar/vue3/interaction'
import type {
  CalendarOptions,
  DateClickInfo,
  DateSelectInfo,
  EventChangeInfo,
  EventClickInfo,
  EventInput,
} from '@fullcalendar/vue3'
import '@fullcalendar/vue3/skeleton.css'
import type { Occurrence, WorkingHours, EventTagStyle } from '@/api/client'
import { PHONE_WEEK_DAYS, type PlainDateTime, type WeekStart } from '@/dates'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { justSwiped, setGridDrag } from '@/composables/useRangeSwipe'
import { SLOP_PX } from '@/composables/useSwipe'
import { isRtl } from '@/i18n'
import { typeScale } from '@/textSize'
import { toBusinessHours } from '@/workingHours'
import EventBlock from './EventBlock.vue'
import type { GridChange, GridSpan } from './types'
import { calendarTheme } from './theme'
import { clockOptions, scrollTime, serverNow } from './gridClock'

const props = defineProps<{
  view: 'month' | 'week' | 'day'
  anchor: string
  compact: boolean
  occurrences: Occurrence[]
  now: PlainDateTime | null
  locale: string
  weekStart: WeekStart
  timeFormat: '12' | '24'
  tagStyle: EventTagStyle
  workingHours: WorkingHours | null
  readOnly: boolean
}>()
const { t } = useI18n()

const emit = defineEmits<{
  select: [span: GridSpan, anchor: HTMLElement | null]
  dateClick: [span: GridSpan]
  eventClick: [occurrence: Occurrence, anchor: HTMLElement]
  change: [change: GridChange]
}>()

const calendar = ref<InstanceType<typeof FullCalendar> | null>(null)
const coarse = useMediaQuery('(pointer: coarse)')

// How long a finger rests on an event or an empty time before it picks it up.
const LONG_PRESS_MS = 400
// FullCalendar's default slot, which the grid keeps.
const SLOT_MS = 30 * 60_000
const HOUR_MS = 60 * 60_000
// The element a click selected on, while the selection is widened to an hour.
let clickTarget: HTMLElement | null = null

/*
 * A finger that moves before the long press has picked an event up is swiping or scrolling, as
 * the usual touch slop rule has it. FullCalendar drops the pending drag only when the page scrolls
 * under the touch, which a sideways swipe never does, so the swipe would move the event once the
 * delay has passed. A moving finger therefore tells it about a scroll.
 */
let pressStart: { x: number; y: number; at: number } | null = null
function onTouchStart(event: TouchEvent): void {
  const touch = event.touches[0]
  pressStart =
    event.touches.length === 1 && touch
      ? { x: touch.clientX, y: touch.clientY, at: event.timeStamp }
      : null
}
function onTouchMove(event: TouchEvent): void {
  const touch = event.touches[0]
  if (!pressStart || !touch) return
  const moved = Math.hypot(touch.clientX - pressStart.x, touch.clientY - pressStart.y)
  if (event.timeStamp - pressStart.at >= LONG_PRESS_MS) pressStart = null
  else if (moved >= SLOP_PX) {
    pressStart = null
    event.target?.dispatchEvent(new Event('scroll'))
  }
}

/*
 * The grid runs in UTC and gets wall-clock strings, so it does no time zone arithmetic of its own:
 * what it shows and what it hands back after a drag are plain wall-clock values in the display
 * zone, and the server converts them (SPEC 5).
 */

function wallClock(date: Date | null, allDay: boolean): string {
  const iso = (date ?? new Date(0)).toISOString()
  return allDay ? iso.slice(0, 10) : iso.slice(0, 19)
}

const fcView = computed(() => {
  if (props.view === 'month') return 'dayGridMonth'
  if (props.view === 'day') return 'timeGridDay'
  return props.compact ? 'timeGridThreeDay' : 'timeGridWeek'
})

const events = computed<EventInput[]>(() =>
  props.occurrences.map((o) => ({
    id: o.id,
    title: o.title,
    start: o.start,
    end: o.end,
    allDay: o.all_day,
    editable: !o.read_only && !props.readOnly,
    extendedProps: { occurrence: o },
  })),
)

const hourCycle = computed(() => (props.timeFormat === '12' ? 'h12' : 'h23'))

function occurrenceOf(event: { extendedProps: Record<string, unknown> }): Occurrence {
  return event.extendedProps.occurrence as Occurrence
}

const readNow = serverNow(() => props.now)

const options = computed<CalendarOptions>(() => ({
  plugins: [calendarTheme, dayGridPlugin, timeGridPlugin, interactionPlugin],
  timeZone: 'UTC',
  initialView: fcView.value,
  initialDate: props.anchor,
  headerToolbar: false,
  height: '100%',
  locale: props.locale,
  direction: isRtl(props.locale) ? 'rtl' : 'ltr',
  // FullCalendar's own words, which it would otherwise show in English.
  allDayText: t('event.allDay'),
  moreLinkText: (count: number) => t('agenda.more', { count }, count),
  moreLinkHint: (count: number) => t('agenda.moreHint', { count }, count),
  closeHint: t('common.close'),
  firstDay: props.weekStart === 'monday' ? 1 : 0,
  now: readNow,
  ...clockOptions(props.now),
  // Only the time grid: the month view would shade whole days off, which reads as unavailable.
  businessHours:
    props.workingHours && props.view !== 'month' ? toBusinessHours(props.workingHours) : false,
  views: { timeGridThreeDay: { type: 'timeGrid', duration: { days: PHONE_WEEK_DAYS } } },
  editable: !props.readOnly,
  selectable: !props.readOnly && !props.compact,
  selectMirror: true,
  // The selection marks the time quick create is for; typing its title must not clear it. Quick
  // create clears it itself when it closes.
  unselectCancel: '[data-testid="quick-create"]',
  dayMaxEvents: true,
  dayHeaderFormat: props.view === 'month' ? { weekday: 'short' } : undefined,
  // A phone's day view names its day in the top bar already.
  dayHeaders: !(props.view === 'day' && props.compact),
  eventLongPressDelay: LONG_PRESS_MS,
  // A short buzz when a long-press picks an event up, where the device can (Android).
  eventDragStart: () => {
    setGridDrag(true)
    if (coarse.value) navigator.vibrate?.(10)
  },
  eventDragStop: () => setGridDrag(false),
  selectLongPressDelay: LONG_PRESS_MS,
  eventTimeFormat: { hour: 'numeric', minute: '2-digit', hourCycle: hourCycle.value },
  slotHeaderFormat: { hour: 'numeric', minute: '2-digit', hourCycle: hourCycle.value },
  events: events.value,
  eventsSet: scrollToNow,
  select: (info: DateSelectInfo) => {
    // A click selects a single slot. It means an hour from there, as a tap on a phone and the new
    // event button do, so a new event has one default length (an hour) however it is started.
    const start = info.start.getTime()
    const hourLater = new Date(start + HOUR_MS)
    if (
      !info.allDay &&
      info.end.getTime() - start === SLOT_MS &&
      hourLater.getUTCDate() === info.start.getUTCDate()
    ) {
      clickTarget = (info.jsEvent?.target as HTMLElement | null) ?? null
      info.view.calendar.select(info.start, hourLater)
      return
    }
    const target = (info.jsEvent?.target as HTMLElement | null) ?? clickTarget
    clickTarget = null
    emit(
      'select',
      {
        start: wallClock(info.start, info.allDay),
        end: wallClock(info.end, info.allDay),
        allDay: info.allDay,
      },
      target,
    )
  },
  dateClick: (info: DateClickInfo) => {
    if (!props.compact || props.readOnly || justSwiped()) return
    emit('dateClick', { start: wallClock(info.date, info.allDay), end: '', allDay: info.allDay })
  },
  eventClick: (info: EventClickInfo) => {
    info.jsEvent.preventDefault()
    emit('eventClick', occurrenceOf(info.event), info.el)
  },
  eventChange: (info: EventChangeInfo) => {
    const { event } = info
    emit('change', {
      occurrence: occurrenceOf(event),
      start: wallClock(event.start, event.allDay),
      // An event dropped from the all-day strip into the grid has no end yet: one hour then.
      end: event.end
        ? wallClock(event.end, event.allDay)
        : wallClock(
            new Date((event.start?.getTime() ?? 0) + (event.allDay ? 86_400_000 : 3_600_000)),
            event.allDay,
          ),
      allDay: event.allDay,
      revert: info.revert,
    })
  },
}))

watch(
  () => [fcView.value, props.anchor] as const,
  ([view, anchor]) => {
    const api = calendar.value?.getApi()
    if (!api) return
    if (api.view.type !== view) api.changeView(view, anchor)
    else api.gotoDate(anchor)
    stopObservingScroller()
  },
)

/*
 * The grid scrolls to the current time on load (SPEC 11), and keeps it there until the user
 * touches or scrolls it: once events are in, a taller all-day row shrinks the scroller and can
 * push the late hours out of view.
 */
const userMoved = ref(false)
let scrollerSize: ResizeObserver | null = null
function scrollToNow(): void {
  const hour = props.now?.hour
  if (hour === undefined || userMoved.value || props.view === 'month') return
  void nextTick(() => {
    calendar.value?.getApi().scrollToTime(scrollTime(hour))
    observeScroller()
  })
}
function observeScroller(): void {
  if (scrollerSize) return
  // The component renders a fragment, so its own $el is a text node.
  const root = (calendar.value?.$el as Node | undefined)?.parentElement
  let element = root?.querySelector('.cal-fc-slot') ?? null
  while (element && element !== root && !/auto|scroll/.test(getComputedStyle(element).overflowY))
    element = element.parentElement
  if (!element || element === root) return
  scrollerSize = new ResizeObserver(scrollToNow)
  scrollerSize.observe(element)
}
function stopObservingScroller(): void {
  scrollerSize?.disconnect()
  scrollerSize = null
}
watch(userMoved, stopObservingScroller)
watch(typeScale, stopObservingScroller)
// The clock may come after the events, which scrolled before it could.
watch(
  () => props.now !== null,
  (known) => known && scrollToNow(),
)
onBeforeUnmount(stopObservingScroller)

function weekday(date: Date): string {
  return new Intl.DateTimeFormat(props.locale, { weekday: 'short', timeZone: 'UTC' }).format(date)
}

defineExpose({ unselect: () => calendar.value?.getApi().unselect() })
</script>

<template>
  <!-- The grid measures its rows from the hour labels once, so a new text size draws it anew. -->
  <FullCalendar
    ref="calendar"
    :key="typeScale"
    :options="options"
    class="cal-grid"
    @pointerdown.capture="userMoved = true"
    @wheel.passive="userMoved = true"
    @keydown="userMoved = true"
    @touchstart.passive="onTouchStart"
    @touchmove.passive="onTouchMove"
  >
    <template #dayHeaderContent="arg">
      <template v-if="view === 'month' || arg.inPopover">{{ arg.text }}</template>
      <template v-else>
        <span>{{ weekday(arg.date) }}</span>
        <span class="cal-fc-day-number" :class="arg.isToday && 'is-today'">{{
          arg.date.getUTCDate()
        }}</span>
      </template>
    </template>
    <template #eventContent="arg">
      <div
        v-if="!arg.event.extendedProps.occurrence"
        class="cal-event cal-event--selection h-full"
        data-testid="selection-mirror"
      >
        <span class="cal-event__time">{{ arg.timeText }}</span>
      </div>
      <EventBlock
        v-else
        :occurrence="occurrenceOf(arg.event)"
        :view="view"
        :locale="locale"
        :time-format="timeFormat"
        :tag-style="tagStyle"
        :now="now"
        :mirror="arg.isMirror"
      />
    </template>
  </FullCalendar>
</template>

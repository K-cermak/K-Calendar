<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { Plus, Settings } from '@lucide/vue'
import {
  calendarsQuery,
  occurrenceQuery,
  occurrencesQuery,
  useClock,
  useOccurrences,
} from '@/api/calendar'
import { queryClient } from '@/api/queryClient'
import type { Occurrence } from '@/api/client'
import { useMe } from '@/api/session'
import { useBackDismiss } from '@/composables/useBackDismiss'
import { useCalendarNav } from '@/composables/useCalendarNav'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useOnline } from '@/composables/useOnline'
import { drawerEdge, gridDragging, useRangeSwipe } from '@/composables/useRangeSwipe'
import { useSwipe } from '@/composables/useSwipe'
import { openLayerCount } from '@/history'
import { iosHomeScreenApp } from '@/pwa'
import { parseDate, rangeTitle, visibleRange, type PlainDate } from '@/dates'
import type { CalendarView } from '@/router'
import { useUiStore } from '@/stores/ui'
import CalendarArea from '@/components/calendar/CalendarArea.vue'
import MonthGrid from '@/components/calendar/MonthGrid.vue'
import ZoneBanner from '@/components/calendar/ZoneBanner.vue'
import UiSheet from '@/components/ui/UiSheet.vue'
import InstallHint from '@/components/pwa/InstallHint.vue'
import PhoneDrawer from '@/components/shell/PhoneDrawer.vue'
import SidebarContent from '@/components/shell/SidebarContent.vue'
import TagFilterBar from '@/components/shell/TagFilterBar.vue'
import TopBar from '@/components/shell/TopBar.vue'

const route = useRoute()
const router = useRouter()
const me = useMe()
const { locale } = useI18n()
const ui = useUiStore()
const compact = useMediaQuery('(max-width: 767px)')
const now = useClock(() => me.value?.timezone)
const calendars = useQuery(calendarsQuery)
const area = ref<{ newEvent: () => Promise<void> } | null>(null)
const main = ref<HTMLElement | null>(null)
const drawer = ref<{ follow: (extent: number) => void; settle: (toOpen: boolean) => void } | null>(
  null,
)

/** The user's default: week on a wide screen and agenda on a phone, unless they chose one. */
const defaultView = computed<CalendarView>(() => {
  const chosen = me.value?.default_view
  if (chosen && chosen !== 'auto') return chosen
  return compact.value ? 'agenda' : 'week'
})

const nav = useCalendarNav(defaultView, now, compact)
const online = useOnline()
const readOnly = computed(() => !online.value)

/*
 * While online, a month back and three ahead are loaded quietly, so that offline there is more
 * to read than the last screen (SPEC 12). The service worker cuts any view's range out of it.
 */
const PREFETCH_EVERY_MS = 30 * 60_000
let lastPrefetch = 0
watch(
  () => [online.value, nav.today.value?.toString(), me.value?.timezone] as const,
  ([isOnline, today, tz]) => {
    if (!isOnline || !today || !tz || Date.now() - lastPrefetch < PREFETCH_EVERY_MS) return
    lastPrefetch = Date.now()
    const day = parseDate(today)
    const start = day.subtract({ months: 1 }).toString()
    const end = day.add({ months: 3 }).toString()
    void queryClient.prefetchQuery(occurrencesQuery(start, end, tz)).catch(() => undefined)
  },
  { immediate: true },
)

// /event/:occurrenceId (a search result or a notification): go to its day and open it there.
const pendingOpen = ref<Occurrence | null>(null)
const linked = useQuery(
  computed(() => ({
    ...occurrenceQuery(String(route.params.occurrenceId ?? ''), me.value?.timezone ?? 'UTC'),
    enabled: route.name === 'event' && !!me.value,
    retry: false,
  })),
)
watch(
  () => [linked.data.value, linked.error.value] as const,
  ([occurrence, error]) => {
    if (route.name !== 'event') return
    if (occurrence) {
      pendingOpen.value = occurrence
      nav.goTo(parseDate(occurrence.start), nav.view.value, true)
    } else if (error) {
      void router.replace({ name: 'calendar', params: { view: defaultView.value } })
    }
  },
)

watch(
  () => route.name,
  (name) => {
    if (name === 'home') {
      void router.replace({ name: 'calendar', params: { view: defaultView.value } })
    }
  },
  { immediate: true },
)

const range = computed(() => {
  if (!nav.anchor.value || !me.value || nav.view.value === 'agenda') return null
  const { start, end } = visibleRange(
    nav.view.value,
    nav.anchor.value,
    me.value.week_start,
    compact.value,
  )
  return { start: start.toString(), end: end.toString(), tz: me.value.timezone }
})
const occurrences = useOccurrences(range)
// The agenda loads its own pages and shows its own progress.
const rangeLoading = computed(
  () =>
    range.value !== null &&
    (occurrences.isPending.value || occurrences.isPlaceholderData.value) &&
    occurrences.isFetching.value,
)

// Hidden calendars are left out by the server too; filtering here as well makes a toggle instant.
const hidden = computed(
  () => new Set((calendars.data.value ?? []).filter((c) => !c.is_visible).map((c) => c.id)),
)
function shows(o: Occurrence): boolean {
  const filter = ui.tagFilter
  return (
    !hidden.value.has(o.calendar_id) &&
    (!filter.length || o.tags.some((t) => filter.includes(t.id)))
  )
}
const visibleOccurrences = computed(() => (occurrences.data.value?.items ?? []).filter(shows))

// The first day in view of the agenda, which names the week in the title as the list scrolls.
const agendaDay = ref<PlainDate | null>(null)
watch(
  () => [nav.view.value, nav.anchor.value?.toString()],
  () => (agendaDay.value = null),
)

/** Previous or next range; the agenda moves on from the week its title names. */
function step(direction: -1 | 1): void {
  if (nav.view.value === 'agenda' && agendaDay.value) {
    nav.goTo(agendaDay.value.add({ weeks: direction }), 'agenda', compact.value)
  } else {
    nav.step(direction)
  }
}
// Short of a wide screen, the top bar has little room for the title, and the brief form fits.
const cramped = useMediaQuery('(max-width: 1279px)')
function titleOf(today: PlainDate | null): string {
  const day = (nav.view.value === 'agenda' && agendaDay.value) || nav.anchor.value
  return day && me.value
    ? rangeTitle(nav.view.value, day, locale.value, me.value.week_start, compact.value, today)
    : ''
}
const title = computed(() => titleOf(cramped.value ? nav.today.value : null))
const fullTitle = computed(() => titleOf(null))

function toggleMenu(): void {
  if (compact.value) ui.drawerOpen = true
  else ui.sidebarOpen = !ui.sidebarOpen
}

function selectDay(day: PlainDate): void {
  ui.drawerOpen = false
  const view = nav.view.value === 'agenda' || nav.view.value === 'month' ? nav.view.value : 'day'
  nav.goTo(day, compact.value ? view : nav.view.value === 'month' ? 'month' : nav.view.value)
}

function newEvent(): void {
  void area.value?.newEvent()
}

// The agenda moves by a week, as its arrows do on a wide screen.
useRangeSwipe(main, (direction) => {
  if (compact.value) step(direction)
})

/*
 * A swipe that starts in the phone's left quarter pulls the drawer out under the finger. With a
 * sheet or dialog open it does not; in the iOS Home Screen app, which has no back gesture of its
 * own, a swipe from the very edge closes that layer instead.
 */
const LAYER_EDGE_PX = 48
let overLayer = false
useSwipe({
  start: (x) => {
    if (!compact.value || ui.drawerOpen) return false
    overLayer = openLayerCount() > 0
    return x <= (overLayer ? LAYER_EDGE_PX : drawerEdge())
  },
  // A long press that has picked an event up keeps the touch.
  allowed: () => !gridDragging(),
  direction: () => 1,
  threshold: () => 80,
  move: (distance) => {
    if (!overLayer) drawer.value?.follow(distance)
  },
  end: (commit) => {
    if (!overLayer) drawer.value?.settle(commit)
    else if (commit && iosHomeScreenApp()) window.history.back()
  },
})

// A phone has no mini month; its top bar title opens one in a sheet.
const datePicker = ref(false)
useBackDismiss(
  () => datePicker.value,
  () => {
    datePicker.value = false
  },
)
function pickDate(day: PlainDate): void {
  datePicker.value = false
  nav.goTo(day)
}
</script>

<template>
  <div class="flex h-full flex-col">
    <TopBar
      :view="nav.view.value"
      :compact="compact"
      :title="title"
      :full-title="fullTitle"
      :cramped="cramped"
      :loading="rangeLoading"
      :today="nav.today.value"
      @update:view="nav.setView"
      @pick-date="datePicker = true"
      @menu="toggleMenu"
      @today="nav.goToday"
      @previous="step(-1)"
      @next="step(1)"
    />
    <ZoneBanner />
    <InstallHint class="m-2" />
    <div class="flex min-h-0 flex-1">
      <aside
        v-if="!compact && ui.sidebarOpen && me"
        class="w-64 shrink-0 overflow-y-auto border-e border-line"
        data-testid="sidebar"
      >
        <SidebarContent
          :selected="nav.anchor.value"
          :today="nav.today.value"
          :week-start="me.week_start"
          :locale="locale"
          :read-only="readOnly"
          show-mini-month
          show-new-event
          @select="selectDay"
          @new-event="newEvent"
        />
      </aside>
      <main
        ref="main"
        class="relative flex min-w-0 flex-1 flex-col overflow-hidden"
        data-testid="calendar-area"
        :aria-busy="rangeLoading"
      >
        <TagFilterBar />
        <CalendarArea
          v-if="me && nav.anchor.value"
          ref="area"
          :view="nav.view.value"
          :anchor="nav.anchor.value"
          :today="nav.today.value"
          :now="now"
          :compact="compact"
          :me="me"
          :occurrences="visibleOccurrences"
          :filter="shows"
          :read-only="readOnly"
          :pending-open="pendingOpen"
          @select="(day) => nav.goTo(day)"
          @opened="pendingOpen = null"
          @first-day="agendaDay = $event"
        />
      </main>
    </div>
    <UiSheet
      v-if="compact && me && nav.anchor.value"
      v-model:open="datePicker"
      :title="$t('shell.goToDate')"
    >
      <div data-testid="date-picker">
        <MonthGrid
          :selected="nav.anchor.value"
          :today="nav.today.value"
          :week-start="me.week_start"
          :locale="locale"
          large
          @select="pickDate"
        />
      </div>
    </UiSheet>
    <PhoneDrawer v-if="compact && me" ref="drawer" v-model:open="ui.drawerOpen">
      <div class="flex flex-1 flex-col">
        <div
          class="ui-segmented mx-4 mt-4 flex! self-stretch!"
          role="radiogroup"
          :aria-label="$t('views.label')"
        >
          <button
            v-for="view in ['agenda', 'day', 'week', 'month'] as const"
            :key="view"
            type="button"
            role="radio"
            class="ui-segmented__option flex-1"
            :aria-checked="nav.view.value === view"
            @click="((ui.drawerOpen = false), nav.setView(view))"
          >
            {{ $t(`views.${view}`) }}
          </button>
        </div>
        <SidebarContent
          :selected="nav.anchor.value"
          :today="nav.today.value"
          :week-start="me.week_start"
          :locale="locale"
          :read-only="readOnly"
          :show-mini-month="false"
          :show-new-event="false"
          @select="selectDay"
        />
        <div class="mt-auto border-t border-line pb-[env(safe-area-inset-bottom)]">
          <RouterLink
            to="/settings"
            class="ui-press flex min-h-12 items-center gap-3 px-4 hover:bg-hover-tint"
            data-testid="drawer-settings"
            @click="ui.drawerOpen = false"
          >
            <Settings :size="16" class="text-muted" /> {{ $t('settings.title') }}
          </RouterLink>
        </div>
      </div>
    </PhoneDrawer>
    <!-- A wrapper moves the button up above a toast, so the button keeps its own transitions. -->
    <div
      v-if="compact && !readOnly"
      class="fixed end-4 bottom-[max(16px,env(safe-area-inset-bottom))] z-20 translate-y-[calc(var(--snackbar-offset,0px)*-1)] transition-[translate] duration-240 ease-out motion-reduce:transition-none"
    >
      <button
        type="button"
        class="ui-button ui-button--primary ui-button--icon size-14!"
        :aria-label="$t('shell.newEvent')"
        data-testid="fab"
        @click="newEvent"
      >
        <Plus :size="24" />
      </button>
    </div>
  </div>
</template>

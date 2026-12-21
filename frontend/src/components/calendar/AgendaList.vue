<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useInfiniteQuery } from '@tanstack/vue-query'
import { useI18n } from 'vue-i18n'
import { queryClient } from '@/api/queryClient'
import { usePullToRefresh } from '@/composables/usePullToRefresh'
import { useToastStore } from '@/stores/toast'
import { api, call, type EventTagStyle, type Occurrence } from '@/api/client'
import { formatDate, parseDate, type PlainDate, type PlainDateTime } from '@/dates'
import UiSpinner from '@/components/ui/UiSpinner.vue'
import AgendaDay from './AgendaDay.vue'
import PullToRefresh from './PullToRefresh.vue'
import { groupByDay } from './groupByDay'

/** Agenda: days with events from the anchor on, loading further as the list scrolls (SPEC 11). */
const props = defineProps<{
  anchor: PlainDate
  today: PlainDate | null
  now: PlainDateTime | null
  tz: string
  locale: string
  timeFormat: '12' | '24'
  tagStyle: EventTagStyle
  filter: (o: Occurrence) => boolean
}>()
const emit = defineEmits<{
  open: [occurrence: Occurrence, el: HTMLElement]
  firstDay: [day: PlainDate]
}>()

const PAGE_DAYS = 30

const pages = useInfiniteQuery({
  queryKey: computed(() => ['occurrences', props.tz, 'agenda', props.anchor.toString()]),
  initialPageParam: 0,
  queryFn: async ({ pageParam }) => {
    const from = props.anchor.add({ days: pageParam * PAGE_DAYS })
    const to = from.add({ days: PAGE_DAYS })
    const result = await call(() =>
      api.GET('/api/v1/occurrences', {
        params: { query: { start: from.toString(), end: to.toString(), tz: props.tz } },
      }),
    )
    return { from, to, items: result.items }
  },
  getNextPageParam: (_last, all) => (all.length < 12 ? all.length : undefined),
})

const groups = computed(() =>
  (pages.data.value?.pages ?? []).flatMap((page) =>
    groupByDay(page.items.filter(props.filter), page.from, page.to),
  ),
)

const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null
onMounted(() => {
  observer = new IntersectionObserver((entries) => {
    if (
      entries.some((e) => e.isIntersecting) &&
      pages.hasNextPage.value &&
      !pages.isFetching.value
    ) {
      void pages.fetchNextPage()
    }
  })
  if (sentinel.value) observer.observe(sentinel.value)
})
onUnmounted(() => observer?.disconnect())

// An observer reports only changes. After a page with few or no events the end of the list is
// still in view, so observing it afresh asks for the next page, until the list fills the screen
// or the year has been searched.
watch(
  () => pages.data.value?.pages.length,
  () => {
    if (!observer || !sentinel.value) return
    observer.unobserve(sentinel.value)
    observer.observe(sentinel.value)
  },
  { flush: 'post' },
)

// The title names the week of the first day in view, so it follows the list as it scrolls.
const list = ref<HTMLElement | null>(null)
let shownDay = ''
let frame = 0
function onScroll(): void {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    const top = list.value?.getBoundingClientRect().top ?? 0
    const sections = list.value?.querySelectorAll<HTMLElement>('section[data-day]') ?? []
    const first = [...sections].find((section) => section.getBoundingClientRect().bottom > top + 1)
    const day = first?.dataset.day
    if (day && day !== shownDay) {
      shownDay = day
      emit('firstDay', parseDate(day))
    }
  })
}
onUnmounted(() => cancelAnimationFrame(frame))

// Pulled down from its top on a touch screen, the list and the rest on screen load again; a
// failure says so, a success says nothing (SPEC 11, Interactions).
const { t } = useI18n()
const toast = useToastStore()
async function refresh(): Promise<void> {
  const ok =
    navigator.onLine &&
    (await queryClient
      .refetchQueries({ type: 'active' }, { throwOnError: true })
      .then(() => true)
      .catch(() => false))
  if (!ok) toast.show(t('errors.network'))
}
// Not while a sheet, dialog or menu lies over the list: Reka keeps those in the page only while open.
const pull = usePullToRefresh(
  list,
  () => !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]'),
  refresh,
)

/*
 * The spinner at the end of the list stands for loading more days: not for a refresh, which pulling
 * the list down shows with its own spinner. It shows only once loading takes a moment, and stays
 * through the short gaps between pages loaded one after another, so it does not flicker.
 */
const SHOW_AFTER_MS = 300
const HIDE_AFTER_MS = 400
const loadingMore = computed(() => pages.isPending.value || pages.isFetchingNextPage.value)
const spinner = ref(false)
let spinnerTimer: ReturnType<typeof setTimeout> | undefined
watch(loadingMore, (loading) => {
  clearTimeout(spinnerTimer)
  spinnerTimer = setTimeout(
    () => (spinner.value = loading),
    loading ? SHOW_AFTER_MS : HIDE_AFTER_MS,
  )
})
onUnmounted(() => clearTimeout(spinnerTimer))

function dayLabel(day: string): string {
  return formatDate(parseDate(day), props.locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}
</script>

<template>
  <div class="relative h-full">
    <PullToRefresh :distance="pull.distance.value" :phase="pull.phase.value" />
    <div
      ref="list"
      class="h-full overflow-y-auto overscroll-y-contain"
      data-testid="agenda"
      @scroll.passive="onScroll"
    >
      <p
        v-if="pages.isSuccess.value && !groups.length && !pages.hasNextPage.value"
        class="p-8 text-center text-muted"
      >
        {{ $t('agenda.empty') }}
      </p>
      <!-- A wide screen puts the day beside its events, on the baseline of the first one, in rows
         no wider than about 960 px together, so the tag markers stay near the titles. A phone
         puts the day above them, held at the top while they scroll, so the titles get the width. -->
      <section
        v-for="group in groups"
        :key="group.day"
        :data-day="group.day"
        class="flex flex-col border-b border-line sm:flex-row sm:items-baseline sm:px-6 sm:py-3"
      >
        <h2
          class="ui-numeric sticky top-0 z-10 shrink-0 bg-bg px-4 pt-3 pb-1 font-mono text-label text-muted sm:static sm:w-32 sm:p-0"
          :class="today && group.day === today.toString() && 'text-accent!'"
        >
          {{ dayLabel(group.day) }}
        </h2>
        <AgendaDay
          :items="group.items"
          :now="now"
          :locale="locale"
          :time-format="timeFormat"
          :tag-style="tagStyle"
          class="flex-1 px-2 pb-2 sm:max-w-[832px] sm:p-0"
          @open="(o, el) => emit('open', o, el)"
        />
      </section>
      <!-- Tall enough that the last day scrolls clear of the round button on a phone. -->
      <div ref="sentinel" class="flex h-24 justify-center pt-6 text-muted">
        <UiSpinner v-if="spinner" class="animate-fade" />
        <span v-if="loadingMore" class="sr-only">{{ $t('common.loading') }}</span>
      </div>
    </div>
  </div>
</template>

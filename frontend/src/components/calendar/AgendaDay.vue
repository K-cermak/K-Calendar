<script setup lang="ts">
import type { EventTagStyle, Occurrence } from '@/api/client'
import { formatTime, hasEnded, parseDateTime, type PlainDateTime } from '@/dates'
import { colorVar } from '@/palette'
import EventTags from './EventTags.vue'

/** One day's events as rows: colour, time in mono, title, tag markers; past ones dimmed (SPEC 11). */
const props = defineProps<{
  items: Occurrence[]
  now: PlainDateTime | null
  locale: string
  timeFormat: '12' | '24'
  tagStyle: EventTagStyle
}>()
const emit = defineEmits<{ open: [occurrence: Occurrence, el: HTMLElement] }>()

function time(value: string): string {
  return formatTime(parseDateTime(value), props.locale, props.timeFormat)
}
</script>

<template>
  <ul class="flex min-w-0 flex-col gap-0.5">
    <li v-if="!items.length" class="px-2 py-1.5 text-muted">{{ $t('agenda.nothing') }}</li>
    <li v-for="item in items" :key="item.id">
      <button
        type="button"
        class="ui-press flex w-full cursor-pointer items-baseline gap-3 px-2 py-1.5 text-start hover:bg-hover-tint pointer-coarse:py-3"
        :class="hasEnded(item.end, now) && 'cal-past'"
        :data-testid="`agenda-${item.id}`"
        @click="emit('open', item, $event.currentTarget as HTMLElement)"
      >
        <!-- Text of two sizes lines up on its baseline; the bar stands on it and dips a little. -->
        <span
          class="relative top-0.5 h-3.5 w-0.5 shrink-0"
          :style="{ background: colorVar(item.color) }"
          aria-hidden="true"
        />
        <!-- On a phone the end goes under the start, so the title keeps most of the width. -->
        <span class="ui-numeric w-[4.9em] shrink-0 font-mono text-label text-muted sm:w-[8.6em]">
          <template v-if="item.all_day">{{ $t('event.allDay') }}</template>
          <template v-else>
            {{ time(item.start) }}<span class="max-sm:hidden"> – </span
            ><span class="max-sm:block max-sm:text-meta">{{ time(item.end) }}</span>
          </template>
        </span>
        <span class="flex min-w-0 flex-1 flex-col">
          <span class="truncate" dir="auto">{{ item.title || $t('event.noTitle') }}</span>
          <!-- Names go under the title: beside it they would squeeze it out on a phone. -->
          <EventTags v-if="tagStyle === 'names'" :tags="item.tags" mode="names" class="mt-0.5" />
        </span>
        <EventTags
          v-if="tagStyle === 'markers'"
          :tags="item.tags"
          mode="markers"
          class="shrink-0"
        />
      </button>
    </li>
  </ul>
</template>

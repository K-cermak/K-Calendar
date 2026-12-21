<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { Bell, Lock, MapPin, Pencil, Repeat, Trash2, X } from '@lucide/vue'
import { calendarsQuery } from '@/api/calendar'
import type { EventDetail, Occurrence } from '@/api/client'
import { useMe } from '@/api/session'
import { useReminderWords, useRepeatWords } from '@/composables/useWords'
import { colorVar } from '@/palette'
import { summarize } from '@/recurrence'
import { describeReminder } from '@/reminders'
import { describeSpan, linkify, mapsUrl } from '@/text'

/** What the detail popover and the phone sheet show for one occurrence (SPEC 7, 11). */
const props = defineProps<{
  occurrence: Occurrence
  /** The event itself, once loaded: its description, repeat rule and reminders. */
  event: EventDetail | null
  readOnly: boolean
}>()
const emit = defineEmits<{ edit: []; delete: []; close: [] }>()

const me = useMe()
const { locale } = useI18n()
const calendars = useQuery(calendarsQuery)
const calendar = computed(() =>
  calendars.data.value?.find((c) => c.id === props.occurrence.calendar_id),
)
const when = computed(() =>
  me.value ? describeSpan(props.occurrence, locale.value, me.value.time_format) : '',
)
const parts = computed(() => (props.event?.description ? linkify(props.event.description) : []))
const repeatWords = useRepeatWords()
const reminderWords = useReminderWords()
// Told from the server's rule as it stands, never worked out into dates here (SPEC 5).
const repeats = computed(() =>
  props.event?.rrule ? summarize(props.event.rrule, repeatWords.value) : '',
)
const reminders = computed(() =>
  (props.event?.reminders ?? [])
    .map((minutes) => describeReminder(minutes, props.occurrence.all_day, reminderWords.value))
    .join(', '),
)
const editable = computed(() => !props.occurrence.read_only && !props.readOnly)
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="event-detail">
    <!-- The time has a line of its own under the title row, which the buttons share, so that a
         usual "Mon, Dec 7 · 10:30 – 12:00" does not wrap. -->
    <div class="flex items-start gap-3">
      <span
        class="mt-1.5 size-3 shrink-0"
        :style="{ background: colorVar(occurrence.color) }"
        aria-hidden="true"
      />
      <h2 class="min-w-0 flex-1 text-base font-semibold tracking-[-0.01em] break-words" dir="auto">
        {{ occurrence.title || $t('event.noTitle') }}
      </h2>
      <div class="-me-1 -mt-1 flex">
        <button
          v-if="editable"
          type="button"
          class="ui-icon-button"
          :aria-label="$t('event.edit')"
          data-testid="detail-edit"
          @click="emit('edit')"
        >
          <Pencil :size="16" />
        </button>
        <button
          v-if="editable"
          type="button"
          class="ui-icon-button hover:text-danger!"
          :aria-label="$t('event.delete')"
          data-testid="detail-delete"
          @click="emit('delete')"
        >
          <Trash2 :size="16" />
        </button>
        <button
          type="button"
          class="ui-icon-button"
          :aria-label="$t('common.close')"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
      </div>
    </div>
    <p class="ui-numeric -mt-2 ps-6 font-mono text-label text-muted">{{ when }}</p>
    <p
      v-if="repeats"
      class="flex items-start gap-2 text-label text-muted"
      data-testid="detail-repeat"
    >
      <Repeat :size="14" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span
        ><span class="sr-only">{{ $t('repeat.label') }}: </span>{{ repeats }}</span
      >
    </p>
    <p
      v-if="reminders"
      class="flex items-start gap-2 text-label text-muted"
      data-testid="detail-reminders"
    >
      <Bell :size="14" class="mt-0.5 shrink-0" aria-hidden="true" />
      <span
        ><span class="sr-only">{{ $t('reminders.label') }}: </span>{{ reminders }}</span
      >
    </p>
    <p v-if="calendar" class="flex items-center gap-2 text-label text-muted">
      <span class="size-2" :style="{ background: colorVar(calendar.color) }" aria-hidden="true" />
      {{ calendar.name }}
      <span v-if="occurrence.read_only" class="ui-badge ms-1 inline-flex gap-1">
        <Lock :size="10" /> {{ $t('event.readOnly') }}
      </span>
    </p>
    <a
      v-if="occurrence.location"
      :href="mapsUrl(occurrence.location)"
      target="_blank"
      rel="noopener noreferrer"
      class="flex items-start gap-2 text-ink hover:text-accent pointer-coarse:py-2.5"
    >
      <MapPin :size="16" class="mt-0.5 text-muted" />
      <span class="break-words" dir="auto">{{ occurrence.location }}</span>
    </a>
    <p v-if="parts.length" class="text-label break-words whitespace-pre-wrap" dir="auto">
      <template v-for="(part, i) in parts" :key="i">
        <a
          v-if="part.href"
          :href="part.href"
          target="_blank"
          rel="noopener noreferrer"
          class="text-accent underline underline-offset-2"
          >{{ part.text }}</a
        >
        <template v-else>{{ part.text }}</template>
      </template>
    </p>
    <div v-if="occurrence.tags.length" class="flex flex-wrap gap-1.5">
      <span
        v-for="tag in occurrence.tags"
        :key="tag.id"
        class="cal-tag"
        :style="{ '--tag-color': colorVar(tag.color) }"
      >
        <span class="cal-tag-marker" />{{ tag.name }}
      </span>
    </div>
  </div>
</template>

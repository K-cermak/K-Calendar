<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import {
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import { calendarsQuery, eventApi } from '@/api/calendar'
import type { EventDetail } from '@/api/client'
import { useMe } from '@/api/session'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useSubmit } from '@/composables/useSubmit'
import { useBackDismiss } from '@/composables/useBackDismiss'
import type { PlainDate } from '@/dates'
import {
  draftFromEvent,
  moveStart,
  problem,
  toBody,
  toggleAllDay,
  upcomingStart,
  type Draft,
} from '@/eventDraft'
import { useScopeStore } from '@/stores/scope'
import ColorPicker from './ColorPicker.vue'
import ReminderField from './ReminderField.vue'
import RepeatField from './RepeatField.vue'
import TagInput from './TagInput.vue'
import type { EditorTarget } from './types'
import TimezoneSelect from '@/components/TimezoneSelect.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiCheckbox from '@/components/ui/UiCheckbox.vue'
import UiField from '@/components/ui/UiField.vue'
import UiInput from '@/components/ui/UiInput.vue'
import UiNotice from '@/components/ui/UiNotice.vue'
import UiSheet from '@/components/ui/UiSheet.vue'

/** The full event editor: a dialog on a wide screen, a bottom sheet on a phone (SPEC 7, 11). */
const props = defineProps<{ target: EditorTarget | null; today: PlainDate | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [event: EventDetail]; delete: [event: EventDetail] }>()

const { t } = useI18n()
const me = useMe()
const calendars = useQuery(calendarsQuery)
const writable = computed(() => (calendars.data.value ?? []).filter((c) => !c.read_only))
const { pending, error, run } = useSubmit()

const scopes = useScopeStore()
// On a touch screen the keyboard would rise over an event opened only to change its time, so the
// title takes the focus there only for a new event.
const finePointer = useMediaQuery('(pointer: fine)')
const draft = ref<Draft | null>(null)
const moreOptions = ref(false)
const attempted = ref(false)
// The draft as opened, to tell whether closing would lose anything.
const initial = ref('')
const askingToSave = ref(false)
// A new key per opening resets the repeat field to the event being edited.
const session = ref(0)

watch(
  () => [open.value, props.target] as const,
  ([isOpen, target]) => {
    if (!isOpen || !target) return
    draft.value =
      target.kind === 'create'
        ? { ...target.draft }
        : draftFromEvent(target.event, me.value?.timezone ?? 'UTC')
    // The zone and colour live behind "more options"; open it when they hold something unusual.
    moreOptions.value =
      !!draft.value.color || (!draft.value.all_day && draft.value.timezone !== me.value?.timezone)
    attempted.value = false
    askingToSave.value = false
    error.value = null
    session.value += 1
    // After the fields have mounted, in case one of them tidies the value it was given.
    void nextTick(() => (initial.value = JSON.stringify(draft.value)))
  },
  { immediate: true },
)

const changed = computed(() => !!draft.value && JSON.stringify(draft.value) !== initial.value)

/**
 * Esc, a click beside the editor and its close button ask before changes are lost; they are as
 * easily made by accident as on purpose. The Cancel button means discard and closes at once.
 */
function requestClose(value: boolean): void {
  if (value || pending.value) return
  if (changed.value) askingToSave.value = true
  else open.value = false
}

// Back on a touch screen closes the editor as Esc does: with changes it asks first, and the editor
// stays open under the question.
useBackDismiss(
  () => open.value,
  () => {
    if (pending.value) return false
    requestClose(false)
    return !askingToSave.value
  },
)
// Back from the question goes back to the editor, as its Cancel does.
useBackDismiss(
  () => askingToSave.value,
  () => {
    askingToSave.value = false
  },
)

function discard(): void {
  askingToSave.value = false
  open.value = false
}

// Enter then saves; the first button, which the dialog would focus, throws the changes away.
function focusSave(event: Event): void {
  const button = (event.target as HTMLElement | null)?.querySelector<HTMLElement>('[data-save]')
  if (!button) return
  event.preventDefault()
  button.focus()
}

// Save keeps the editor open when the event is invalid or the scope question is cancelled.
async function saveFromPrompt(): Promise<void> {
  askingToSave.value = false
  await save()
}

// Until the user picks reminders, a new event shows the default of the calendar it goes into.
const reminders = computed<number[]>({
  get: () => {
    const current = draft.value
    if (!current) return []
    if (current.reminders !== null) return current.reminders
    const fallback = writable.value.find(
      (c) => c.id === current.calendar_id,
    )?.default_reminder_minutes
    return fallback === null || fallback === undefined ? [] : [fallback]
  },
  set: (value) => {
    if (draft.value) draft.value.reminders = value
  },
})

const invalid = computed(() => (draft.value ? problem(draft.value) : null))
const editing = computed(() => (props.target?.kind === 'edit' ? props.target.event : null))

function setStartDate(value: string): void {
  if (draft.value && value) draft.value = moveStart(draft.value, value, draft.value.startTime)
}

// The year the start field showed when it took the focus, to tell a year left as it was from one
// the user chose.
let startYearOnFocus: number | null = null
function rememberStartYear(): void {
  startYearOnFocus = draft.value ? Number(draft.value.startDate.slice(0, 4)) : null
}
// Checked on leaving the field rather than on each change: while the day and month are being typed
// the field reports half-finished dates that may lie in the past.
function settleStartDate(): void {
  const current = draft.value
  if (!current || props.target?.kind !== 'create' || startYearOnFocus === null) return
  const settled = upcomingStart(current.startDate, startYearOnFocus, props.today)
  if (settled !== current.startDate) setStartDate(settled)
}
function setStartTime(value: string): void {
  if (draft.value && value) draft.value = moveStart(draft.value, draft.value.startDate, value)
}
function setAllDay(value: boolean | 'indeterminate'): void {
  if (draft.value) draft.value = toggleAllDay(draft.value, value === true)
}

async function save(): Promise<void> {
  attempted.value = true
  const current = draft.value
  if (!current || invalid.value) return
  const event = editing.value
  const body = toBody(current)
  let save: () => Promise<EventDetail> = () => eventApi.create(body)
  if (event?.recurring && event.occurrence) {
    // One occurrence keeps the series' rule and calendar, so "this event" is only offered without
    // changes to those.
    const remindersChanged =
      current.reminders !== null && current.reminders.join() !== event.reminders.join()
    const seriesOnly =
      current.rrule !== event.rrule || current.calendar_id !== event.calendar_id || remindersChanged
    const scope = await scopes.ask('edit', !seriesOnly)
    if (!scope) return
    const { rrule: _rule, calendar_id: _calendar, reminders: _reminders, ...forOne } = body
    const sent = scope === 'this' ? forOne : body
    save = () => eventApi.update(event.id, sent, { scope, occurrence: event.occurrence })
  } else if (event) {
    save = () => eventApi.update(event.id, body)
  }
  let saved: EventDetail | null = null
  const ok = await run(async () => {
    saved = await save()
  })
  if (ok && saved) {
    emit('saved', saved)
    open.value = false
  }
}
</script>

<template>
  <UiSheet
    :open="open"
    :title="t(editing ? 'event.editTitle' : 'event.newTitle')"
    @update:open="requestClose"
  >
    <form
      v-if="draft"
      class="flex flex-col gap-4 pt-1"
      novalidate
      data-testid="event-editor"
      @submit.prevent="save"
    >
      <UiInput
        id="event-title"
        v-model="draft.title"
        class="h-11! text-base! font-medium"
        maxlength="500"
        :placeholder="$t('event.titlePlaceholder')"
        :aria-label="$t('event.title')"
        enterkeyhint="done"
        :autofocus="!editing || finePointer"
      />
      <UiField :label="$t('event.calendar')" for="event-calendar">
        <select
          id="event-calendar"
          v-model="draft.calendar_id"
          class="ui-select max-md:w-full max-md:self-stretch"
        >
          <option v-for="calendar in writable" :key="calendar.id" :value="calendar.id">
            {{ calendar.name }}
          </option>
        </select>
      </UiField>

      <label class="flex cursor-pointer items-center gap-3 self-start pointer-coarse:min-h-11">
        <UiCheckbox :model-value="draft.all_day" @update:model-value="setAllDay" />
        {{ $t('event.allDay') }}
      </label>

      <div class="ui-field">
        <label for="event-start-date" class="ui-label">{{ $t('event.starts') }}</label>
        <div class="ui-input-row">
          <input
            id="event-start-date"
            type="date"
            class="ui-input font-mono"
            :value="draft.startDate"
            required
            @change="setStartDate(($event.target as HTMLInputElement).value)"
            @focus="rememberStartYear"
            @blur="settleStartDate"
          />
          <input
            v-if="!draft.all_day"
            type="time"
            class="ui-input w-32! flex-none font-mono"
            :aria-label="$t('event.startTime')"
            :value="draft.startTime"
            required
            @change="setStartTime(($event.target as HTMLInputElement).value)"
          />
        </div>
      </div>
      <div class="ui-field">
        <label for="event-end-date" class="ui-label">
          {{ $t(draft.all_day ? 'event.lastDay' : 'event.ends') }}
        </label>
        <div class="ui-input-row">
          <input
            id="event-end-date"
            v-model="draft.endDate"
            type="date"
            class="ui-input font-mono"
            :aria-invalid="(attempted && !!invalid) || undefined"
            required
          />
          <input
            v-if="!draft.all_day"
            v-model="draft.endTime"
            type="time"
            class="ui-input w-32! flex-none font-mono"
            :aria-label="$t('event.endTime')"
            :aria-invalid="(attempted && !!invalid) || undefined"
            required
          />
        </div>
      </div>
      <p v-if="attempted && invalid" class="ui-error">{{ $t('event.endBeforeStart') }}</p>

      <RepeatField
        :key="session"
        v-model="draft.rrule"
        :start-date="draft.startDate"
        :all-day="draft.all_day"
      />

      <ReminderField v-model="reminders" :all-day="draft.all_day" />

      <UiField :label="$t('event.location')" for="event-location">
        <UiInput id="event-location" v-model="draft.location" maxlength="500" />
      </UiField>
      <UiField :label="$t('event.description')" for="event-description">
        <UiInput
          id="event-description"
          v-model="draft.description"
          multiline
          class="min-h-24!"
          maxlength="20000"
        />
      </UiField>
      <UiField :label="$t('event.tags')" for="event-tags">
        <TagInput id="event-tags" v-model="draft.tags" />
      </UiField>

      <button
        type="button"
        class="ui-disclosure self-start pointer-coarse:min-h-11"
        :aria-expanded="moreOptions"
        @click="moreOptions = !moreOptions"
      >
        <svg class="ui-disclosure__icon" viewBox="0 0 14 14" aria-hidden="true">
          <path d="M3 5l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6" />
        </svg>
        {{ $t('event.moreOptions') }}
      </button>
      <div v-if="moreOptions" class="flex flex-col gap-4">
        <UiField
          v-if="!draft.all_day"
          :label="$t('event.timezone')"
          for="event-timezone"
          :hint="$t('event.timezoneHint')"
        >
          <TimezoneSelect id="event-timezone" v-model="draft.timezone" />
        </UiField>
        <div class="flex flex-col gap-2">
          <span class="ui-label">{{ $t('event.color') }}</span>
          <ColorPicker v-model="draft.color" :label="$t('event.color')" allow-none />
        </div>
      </div>

      <!-- In reach while the form scrolls, on a phone as much as in a short window. It sticks past
           the scrolling area's bottom padding, so nothing shows through under it. A failed save
           says so here, next to the button that was pressed, rather than below the fold. -->
      <div
        class="sticky -bottom-4 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-3 border-t border-line bg-bg p-4"
      >
        <UiNotice v-if="error" tone="error" class="basis-full" data-testid="editor-error">
          {{ error }}
        </UiNotice>
        <UiButton
          v-if="editing"
          variant="danger"
          data-testid="editor-delete"
          @click="(emit('delete', editing), (open = false))"
        >
          {{ $t('event.delete') }}
        </UiButton>
        <span class="flex-1" />
        <UiButton @click="open = false">{{ $t('common.cancel') }}</UiButton>
        <UiButton type="submit" variant="primary" :loading="pending" data-testid="editor-save">
          {{ $t('common.save') }}
        </UiButton>
      </div>
    </form>
  </UiSheet>

  <AlertDialogRoot :open="askingToSave" @update:open="(value) => (askingToSave = value)">
    <AlertDialogPortal>
      <!-- Above the editor's sheet (z 50), which a dialog asked from it has to cover. -->
      <AlertDialogOverlay class="ui-overlay z-60" />
      <AlertDialogContent
        class="ui-dialog z-60"
        data-testid="unsaved-dialog"
        @open-auto-focus="focusSave"
      >
        <AlertDialogTitle class="ui-dialog__title">{{ $t('event.unsavedTitle') }}</AlertDialogTitle>
        <AlertDialogDescription class="text-muted">
          {{ $t('event.unsavedMessage') }}
        </AlertDialogDescription>
        <!-- Plain buttons: Reka's Action and Cancel close the dialog before the click handler runs. -->
        <div class="ui-dialog__actions">
          <UiButton variant="danger" @click="discard">{{ $t('event.discard') }}</UiButton>
          <span class="flex-1" />
          <UiButton @click="askingToSave = false">{{ $t('event.keepEditing') }}</UiButton>
          <UiButton variant="primary" data-save @click="saveFromPrompt">{{
            $t('common.save')
          }}</UiButton>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>

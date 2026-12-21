<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useQuery } from '@tanstack/vue-query'
import { DropdownMenuItem } from 'reka-ui'
import { Check, CircleAlert, EllipsisVertical, Plus, Rss } from '@lucide/vue'
import {
  calendarApi,
  calendarsQuery,
  tagApi,
  tagsQuery,
  useCalendarVisibility,
  useListOrder,
} from '@/api/calendar'
import { isFailure, type Calendar, type Tag } from '@/api/client'
import { useReorder } from '@/composables/useReorder'
import { useSubmit } from '@/composables/useSubmit'
import type { PlainDate, WeekStart } from '@/dates'
import { colorVar } from '@/palette'
import { useConfirmStore } from '@/stores/confirm'
import { useToastStore } from '@/stores/toast'
import { useUiStore } from '@/stores/ui'
import CalendarDialog from '@/components/calendar/CalendarDialog.vue'
import CalendarSettings from '@/components/calendar/CalendarSettings.vue'
import SubscribeDialog from '@/components/calendar/SubscribeDialog.vue'
import MonthGrid from '@/components/calendar/MonthGrid.vue'
import TagDialog from '@/components/calendar/TagDialog.vue'
import { iconButton, menuItem } from '@/components/ui/menu'
import UiMenu from '@/components/ui/UiMenu.vue'
import UiButton from '@/components/ui/UiButton.vue'

/** What the desktop sidebar and the phone drawer share (SPEC 7, 11). */
const props = defineProps<{
  selected: PlainDate | null
  today: PlainDate | null
  weekStart: WeekStart
  locale: string
  readOnly: boolean
  showMiniMonth: boolean
  /** The phone has its floating button instead. */
  showNewEvent: boolean
}>()
const emit = defineEmits<{ select: [day: PlainDate]; newEvent: [] }>()

const { t } = useI18n()
const ui = useUiStore()
const confirm = useConfirmStore()
const toast = useToastStore()
const calendars = useQuery(calendarsQuery)
const tags = useQuery(tagsQuery)
const visibility = useCalendarVisibility()
const action = useSubmit()

function orderFailed(error: unknown): void {
  toast.show(isFailure(error) ? action.describe(error) : t('errors.unknown'))
}
const calendarIds = computed(() => (calendars.data.value ?? []).map((c) => c.id))
const tagIds = computed(() => (tags.data.value ?? []).map((tag) => tag.id))
const calendarList = ref<HTMLElement | null>(null)
const tagList = ref<HTMLElement | null>(null)
const calendarOrder = useReorder({
  list: calendarList,
  ids: () => calendarIds.value,
  enabled: () => !props.readOnly,
  commit: useListOrder('calendars', orderFailed),
})
const tagOrder = useReorder({
  list: tagList,
  ids: () => tagIds.value,
  enabled: () => !props.readOnly,
  commit: useListOrder('tags', orderFailed),
})

const calendarDialog = ref(false)
const editingCalendar = ref<Calendar | null>(null)
const settingsOpen = ref(false)
const settingsFor = ref<number | null>(null)
const subscribeOpen = ref(false)
const tagDialog = ref(false)
const editingTag = ref<Tag | null>(null)

function newCalendar(): void {
  editingCalendar.value = null
  calendarDialog.value = true
}

function openSettings(calendar: Calendar): void {
  settingsFor.value = calendar.id
  settingsOpen.value = true
}

async function deleteCalendar(calendar: Calendar): Promise<void> {
  const sure = await confirm.ask({
    title: t('calendars.deleteTitle', { name: calendar.name }),
    message: t('calendars.deleteMessage'),
    confirmLabel: t('calendars.delete'),
    danger: true,
  })
  if (!sure) return
  if (!(await action.run(() => calendarApi.remove(calendar.id))) && action.error.value) {
    toast.show(action.error.value)
  }
}

function editTag(tag: Tag): void {
  editingTag.value = tag
  tagDialog.value = true
}

async function deleteTag(tag: Tag): Promise<void> {
  const sure = await confirm.ask({
    title: t('tags.deleteTitle', { name: tag.name }),
    message: t('tags.deleteMessage'),
    confirmLabel: t('tags.delete'),
    danger: true,
  })
  if (!sure) return
  if (await action.run(() => tagApi.remove(tag.id))) {
    ui.tagFilter = ui.tagFilter.filter((id) => id !== tag.id)
  } else if (action.error.value) {
    toast.show(action.error.value)
  }
}

// Rows can be dragged, so a long press must neither select their text nor open the system's menu.
const row =
  'ui-press group flex min-h-9 select-none items-center gap-2 ps-1 [-webkit-touch-callout:none] pointer-coarse:min-h-11 hover:bg-hover-tint'
</script>

<template>
  <div class="flex flex-col gap-6 p-4">
    <UiButton
      v-if="showNewEvent && !readOnly"
      variant="primary"
      class="self-start"
      data-testid="new-event"
      @click="emit('newEvent')"
    >
      <Plus :size="16" /> {{ $t('shell.newEvent') }}
    </UiButton>

    <MonthGrid
      v-if="showMiniMonth && selected"
      :selected="selected"
      :today="today"
      :week-start="weekStart"
      :locale="locale"
      @select="emit('select', $event)"
    />

    <section class="flex flex-col gap-1" data-testid="calendar-list">
      <div class="flex items-center justify-between">
        <h2 class="text-label font-medium text-muted">{{ $t('shell.calendars') }}</h2>
        <UiMenu
          v-if="!readOnly"
          :label="$t('calendars.add')"
          :trigger-class="[iconButton, 'pointer-fine:size-8!']"
          testid="add-calendar"
        >
          <template #trigger><Plus :size="16" /></template>
          <DropdownMenuItem :class="menuItem" data-testid="new-calendar" @select="newCalendar">
            {{ $t('calendars.new') }}
          </DropdownMenuItem>
          <DropdownMenuItem
            :class="menuItem"
            data-testid="new-subscription"
            @select="subscribeOpen = true"
          >
            {{ $t('subscription.newTitle') }}
          </DropdownMenuItem>
        </UiMenu>
      </div>
      <ul ref="calendarList">
        <li
          v-for="(calendar, index) in calendars.data.value"
          :key="calendar.id"
          :class="row"
          :style="calendarOrder.style(calendar.id)"
          :data-lifted="calendarOrder.lifted.value === calendar.id || undefined"
          @pointerdown="calendarOrder.start($event, calendar.id)"
        >
          <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 self-stretch py-1">
            <input
              type="checkbox"
              class="peer sr-only"
              :checked="calendar.is_visible"
              :disabled="readOnly"
              @change="
                visibility.mutate({
                  id: calendar.id,
                  visible: ($event.target as HTMLInputElement).checked,
                })
              "
            />
            <span
              class="grid size-4 shrink-0 place-items-center border-2 text-on-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
              :style="{
                borderColor: colorVar(calendar.color),
                background: calendar.is_visible ? colorVar(calendar.color) : 'transparent',
              }"
              aria-hidden="true"
            >
              <Check v-if="calendar.is_visible" :size="12" class="stroke-[2.6]!" />
            </span>
            <span class="truncate" :class="!calendar.is_visible && 'text-muted'" dir="auto">
              {{ calendar.name }}
            </span>
            <Rss
              v-if="calendar.subscription"
              :size="12"
              class="shrink-0 text-faint"
              :aria-label="$t('subscription.title')"
            />
            <CircleAlert
              v-if="calendar.subscription?.last_status === 'error'"
              :size="14"
              class="shrink-0 text-warning"
              :aria-label="$t('subscription.hasError')"
            />
          </label>
          <UiMenu
            v-if="!readOnly"
            :label="$t('calendars.actions', { name: calendar.name })"
            :trigger-class="[
              iconButton,
              'pointer-fine:size-8! opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100',
            ]"
          >
            <template #trigger><EllipsisVertical :size="16" /></template>
            <DropdownMenuItem :class="menuItem" @select="openSettings(calendar)">
              {{ $t('calendars.settings') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="index > 0"
              :class="menuItem"
              data-testid="move-up"
              @select="calendarOrder.moveBy(calendar.id, -1)"
            >
              {{ $t('common.moveUp') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="index < calendarIds.length - 1"
              :class="menuItem"
              data-testid="move-down"
              @select="calendarOrder.moveBy(calendar.id, 1)"
            >
              {{ $t('common.moveDown') }}
            </DropdownMenuItem>
            <DropdownMenuItem :class="[menuItem, 'text-danger']" @select="deleteCalendar(calendar)">
              {{ $t('calendars.delete') }}
            </DropdownMenuItem>
          </UiMenu>
        </li>
      </ul>
    </section>

    <section class="flex flex-col gap-1" data-testid="tag-list">
      <h2 class="text-label font-medium text-muted">{{ $t('shell.tags') }}</h2>
      <p v-if="!tags.data.value?.length" class="ui-meta">{{ $t('tags.empty') }}</p>
      <ul ref="tagList">
        <li
          v-for="(tag, index) in tags.data.value"
          :key="tag.id"
          :class="row"
          :style="tagOrder.style(tag.id)"
          :data-lifted="tagOrder.lifted.value === tag.id || undefined"
          @pointerdown="tagOrder.start($event, tag.id)"
        >
          <button
            type="button"
            class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 self-stretch py-1 text-start"
            :aria-pressed="ui.tagFilter.includes(tag.id)"
            @click="ui.toggleTag(tag.id)"
          >
            <span
              class="cal-tag-marker"
              :class="ui.tagFilter.includes(tag.id) && 'outline-1 outline-offset-2 outline-ink'"
              :style="{ '--tag-color': colorVar(tag.color) }"
            />
            <span
              class="truncate"
              :class="ui.tagFilter.length > 0 && !ui.tagFilter.includes(tag.id) && 'text-muted'"
              dir="auto"
              >{{ tag.name }}</span
            >
          </button>
          <UiMenu
            v-if="!readOnly"
            :label="$t('tags.actions', { name: tag.name })"
            :trigger-class="[
              iconButton,
              'pointer-fine:size-8! opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100',
            ]"
          >
            <template #trigger><EllipsisVertical :size="16" /></template>
            <DropdownMenuItem :class="menuItem" @select="editTag(tag)">
              {{ $t('tags.edit') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="index > 0"
              :class="menuItem"
              data-testid="move-up"
              @select="tagOrder.moveBy(tag.id, -1)"
            >
              {{ $t('common.moveUp') }}
            </DropdownMenuItem>
            <DropdownMenuItem
              v-if="index < tagIds.length - 1"
              :class="menuItem"
              data-testid="move-down"
              @select="tagOrder.moveBy(tag.id, 1)"
            >
              {{ $t('common.moveDown') }}
            </DropdownMenuItem>
            <DropdownMenuItem :class="[menuItem, 'text-danger']" @select="deleteTag(tag)">
              {{ $t('tags.delete') }}
            </DropdownMenuItem>
          </UiMenu>
        </li>
      </ul>
      <button
        v-if="ui.tagFilter.length"
        type="button"
        class="self-start text-label text-accent"
        @click="ui.tagFilter = []"
      >
        {{ $t('tags.clearFilter') }}
      </button>
    </section>
    <CalendarDialog v-model:open="calendarDialog" :calendar="editingCalendar" />
    <CalendarSettings v-model:open="settingsOpen" :calendar-id="settingsFor" />
    <SubscribeDialog v-model:open="subscribeOpen" />
    <TagDialog v-model:open="tagDialog" :tag="editingTag" />
  </div>
</template>

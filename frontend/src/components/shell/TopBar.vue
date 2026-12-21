<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, ChevronLeft, ChevronRight, Menu } from '@lucide/vue'
import type { PlainDate } from '@/dates'
import { VIEWS, type CalendarView } from '@/router'
import branding from '@branding'
import AppLogo from '@/components/AppLogo.vue'
import AccountMenu from './AccountMenu.vue'
import SearchField from './SearchField.vue'
import UiButton from '@/components/ui/UiButton.vue'
import UiSpinner from '@/components/ui/UiSpinner.vue'
import UiSegmented from '@/components/ui/UiSegmented.vue'

/** Desktop: today, previous, next, the range, views and search. Phone: a compact version (SPEC 11). */
defineProps<{
  compact: boolean
  /** Below a wide screen, where search folds into an icon to leave the title room. */
  cramped: boolean
  title: string
  /** The title with nothing left out, for screen readers when `title` is the brief form. */
  fullTitle: string
  loading?: boolean
  today?: PlainDate | null
}>()
const view = defineModel<CalendarView>('view', { required: true })
const emit = defineEmits<{ menu: []; today: []; previous: []; next: []; pickDate: [] }>()

const { t } = useI18n()
const viewOptions = computed(() => VIEWS.map((value) => ({ value, label: t(`views.${value}`) })))
</script>

<template>
  <!-- Sticky, with a background of its own, although the bar never moves: iOS colours the status
       bar from such an element at the top edge, and only that follows a change of theme without a
       restart. -->
  <header
    class="sticky top-0 z-20 flex h-[calc(56px+env(safe-area-inset-top))] shrink-0 items-center gap-1 border-b border-line bg-bg px-2 pt-[env(safe-area-inset-top)] min-[360px]:gap-2 sm:px-3"
  >
    <button
      type="button"
      class="ui-icon-button"
      :aria-label="$t(compact ? 'shell.openMenu' : 'shell.toggleSidebar')"
      data-testid="menu-button"
      @click="emit('menu')"
    >
      <Menu :size="20" />
    </button>
    <!-- As wide as the sidebar below it, so Today starts where the calendar does. Left out on
         narrower screens, where the range title needs the room. -->
    <RouterLink
      v-if="!compact"
      to="/"
      class="hidden w-[188px] shrink-0 items-center gap-2.5 pe-4 lg:flex"
      data-testid="app-logo"
    >
      <AppLogo />
      <span class="truncate text-[calc(var(--type)*1.0625)] font-semibold tracking-[-0.02em]">{{
        branding.name
      }}</span>
    </RouterLink>
    <template v-if="!compact">
      <UiButton size="sm" class="ms-1" @click="emit('today')">{{ $t('shell.today') }}</UiButton>
      <div class="flex">
        <button
          type="button"
          class="ui-icon-button"
          :aria-label="$t('shell.previous')"
          @click="emit('previous')"
        >
          <ChevronLeft />
        </button>
        <button
          type="button"
          class="ui-icon-button"
          :aria-label="$t('shell.next')"
          @click="emit('next')"
        >
          <ChevronRight />
        </button>
      </div>
    </template>
    <h1
      class="min-w-0 flex-1 truncate text-base font-semibold tracking-[-0.02em] sm:ms-2"
      data-testid="range-title"
    >
      <!-- On a phone, which has no mini month, the title opens one to pick a date from. -->
      <button
        v-if="compact"
        type="button"
        class="ui-press flex min-h-11 max-w-full cursor-pointer items-center gap-1 text-start"
        aria-haspopup="dialog"
        data-testid="pick-date"
        @click="emit('pickDate')"
      >
        <span class="truncate" :aria-hidden="title !== fullTitle || undefined">{{ title }}</span>
        <span v-if="title !== fullTitle" class="sr-only">{{ fullTitle }}</span>
        <!-- The narrowest phones need its room for the title. -->
        <ChevronDown
          :size="16"
          class="hidden shrink-0 text-muted min-[360px]:block"
          aria-hidden="true"
        />
        <span class="sr-only">{{ $t('shell.goToDate') }}</span>
      </button>
      <template v-else>
        <span class="block truncate" :aria-hidden="title !== fullTitle || undefined">{{
          title
        }}</span>
        <span v-if="title !== fullTitle" class="sr-only">{{ fullTitle }}</span>
      </template>
    </h1>
    <!-- Shown only when loading takes a moment, so a quick load does not flicker. -->
    <span v-if="loading" class="cal-delayed flex text-muted"><UiSpinner /></span>
    <!-- A calendar with today's day number in it, as a phone has no room for the word. -->
    <button
      v-if="compact"
      type="button"
      class="ui-icon-button"
      :aria-label="`${$t('shell.today')} ${today?.day ?? ''}`"
      :title="$t('shell.today')"
      data-testid="today"
      @click="emit('today')"
    >
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linecap="square"
        aria-hidden="true"
      >
        <path d="M3.875 4.875h16.25v16.25H3.875zM8 2.5v3.5M16 2.5v3.5M3.875 8.75h16.25" />
        <text
          x="12"
          y="18.6"
          text-anchor="middle"
          fill="currentColor"
          stroke="none"
          class="font-mono text-[8.5px] font-semibold tabular-nums"
        >
          {{ today?.day }}
        </text>
      </svg>
    </button>
    <SearchField :compact="cramped" />
    <UiSegmented
      v-if="!compact"
      v-model="view"
      :options="viewOptions"
      :label="$t('views.label')"
      class="mx-2 self-center"
    />
    <AccountMenu class="ms-1" />
  </header>
</template>

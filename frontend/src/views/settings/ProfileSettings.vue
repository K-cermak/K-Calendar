<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProfileUpdate } from '@/api/client'
import { useUpdateProfile } from '@/api/profile'
import { useConfig, useMe } from '@/api/session'
import { useSubmit } from '@/composables/useSubmit'
import { applyLocale } from '@/i18n'
import { localeLabel, locales } from '@/locales'
import { VIEWS } from '@/router'
import { useToastStore } from '@/stores/toast'
import ThemeSwitch from '@/components/ThemeSwitch.vue'
import TimezoneSelect from '@/components/TimezoneSelect.vue'
import WorkingHoursSettings from './WorkingHoursSettings.vue'
import UiCheckbox from '@/components/ui/UiCheckbox.vue'
import UiField from '@/components/ui/UiField.vue'
import UiInput from '@/components/ui/UiInput.vue'
import UiNotice from '@/components/ui/UiNotice.vue'
import UiSegmented from '@/components/ui/UiSegmented.vue'

const { t } = useI18n()
const me = useMe()
const config = useConfig()
const toast = useToastStore()
const mutation = useUpdateProfile()
const { pending, error, run } = useSubmit()

const name = ref(me.value?.display_name ?? '')
watch(
  () => me.value?.display_name,
  (value) => (name.value = value ?? ''),
)

const weekStarts = computed(() =>
  (['monday', 'sunday'] as const).map((value) => ({
    value,
    label: t(`settings.profile.${value}`),
  })),
)
const timeFormats = computed(() =>
  (['24', '12'] as const).map((value) => ({
    value,
    label: t(`settings.profile.hours${value}`),
  })),
)
const eventTagStyles = computed(() =>
  (['hidden', 'markers', 'names'] as const).map((value) => ({
    value,
    label: t(`settings.profile.eventTags_${value}`),
  })),
)
const languages = [...locales]
  .sort((a, b) => a.english.localeCompare(b.english, 'en'))
  .map((locale) => ({ value: locale.code, label: localeLabel(locale) }))

const defaultViews = computed(() => [
  { value: 'auto' as const, label: t('settings.profile.auto') },
  ...VIEWS.map((value) => ({ value, label: t(`views.${value}`) })),
])

async function update(patch: ProfileUpdate): Promise<void> {
  if (!(await run(() => mutation.mutateAsync(patch)))) return
  // Otherwise the confirmation comes in the old language while the new one is still loading.
  if (patch.locale) await applyLocale(patch.locale)
  toast.show(t('common.saved'))
}

// Saved on Enter or on leaving the field, as every other field here saves when it changes.
async function saveName(): Promise<void> {
  const current = me.value?.display_name
  const trimmed = name.value.trim()
  if (pending.value || current === undefined || trimmed === current) return
  // Nobody is nameless: an emptied field goes back to the name it had.
  if (!trimmed) {
    name.value = current
    return
  }
  await update({ display_name: trimmed })
}

function selected(event: Event): string {
  return (event.target as HTMLSelectElement).value
}
</script>

<template>
  <section v-if="me" class="flex flex-col gap-5">
    <!-- The tab above already says it; the heading stays for screen readers. -->
    <h2 class="sr-only">{{ $t('settings.profile.title') }}</h2>
    <UiNotice v-if="error" tone="error">{{ error }}</UiNotice>
    <form @submit.prevent="saveName">
      <UiField :label="$t('account.displayName')" for="profile-name">
        <UiInput
          id="profile-name"
          v-model="name"
          maxlength="100"
          autocomplete="name"
          enterkeyhint="done"
          @blur="saveName"
        />
      </UiField>
    </form>
    <UiField :label="$t('account.email')" for="profile-email">
      <UiInput id="profile-email" :model-value="me.email" disabled />
    </UiField>
    <UiField
      :label="$t('settings.profile.timezone')"
      for="profile-timezone"
      :hint="$t('settings.profile.timezoneHint')"
    >
      <TimezoneSelect
        id="profile-timezone"
        :model-value="me.timezone"
        @update:model-value="(zone) => zone !== me?.timezone && update({ timezone: zone })"
      />
    </UiField>
    <UiField :label="$t('settings.profile.language')" for="profile-language">
      <select
        id="profile-language"
        class="ui-select w-full!"
        :value="me.locale"
        @change="update({ locale: selected($event) })"
      >
        <option value="system">{{ $t('settings.profile.languageSystem') }}</option>
        <option v-for="{ value, label } in languages" :key="value" :value="value">
          {{ label }}
        </option>
      </select>
    </UiField>
    <div class="flex flex-col gap-2">
      <span class="ui-label">{{ $t('settings.profile.weekStart') }}</span>
      <UiSegmented
        :model-value="me.week_start"
        :options="weekStarts"
        :label="$t('settings.profile.weekStart')"
        @update:model-value="(week_start) => update({ week_start })"
      />
    </div>
    <div class="flex flex-col gap-2">
      <span class="ui-label">{{ $t('settings.profile.timeFormat') }}</span>
      <UiSegmented
        :model-value="me.time_format"
        :options="timeFormats"
        :label="$t('settings.profile.timeFormat')"
        @update:model-value="(time_format) => update({ time_format })"
      />
    </div>
    <UiField
      :label="$t('settings.profile.defaultView')"
      for="profile-view"
      :hint="$t('settings.profile.defaultViewHint')"
    >
      <select
        id="profile-view"
        class="ui-select w-full!"
        :value="me.default_view"
        @change="update({ default_view: selected($event) as ProfileUpdate['default_view'] })"
      >
        <option v-for="option in defaultViews" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
    </UiField>
    <div class="flex flex-col gap-2">
      <span class="ui-label">{{ $t('settings.profile.eventTags') }}</span>
      <UiSegmented
        :model-value="me.event_tags"
        :options="eventTagStyles"
        :label="$t('settings.profile.eventTags')"
        data-testid="event-tags-style"
        @update:model-value="(event_tags) => update({ event_tags })"
      />
      <span class="text-label text-muted">{{ $t('settings.profile.eventTagsHint') }}</span>
    </div>
    <label v-if="config?.email_enabled" class="flex cursor-pointer items-start gap-3">
      <UiCheckbox
        :model-value="me.email_reminders_enabled"
        class="mt-0.5"
        data-testid="email-reminders"
        @update:model-value="update({ email_reminders_enabled: $event === true })"
      />
      <span class="flex flex-col">
        <span>{{ $t('settings.profile.emailReminders') }}</span>
        <span class="text-label text-muted">{{
          $t('settings.profile.emailRemindersHint', { email: me.email })
        }}</span>
      </span>
    </label>
    <div class="flex flex-col gap-2">
      <span class="ui-label">{{ $t('theme.label') }}</span>
      <ThemeSwitch :model-value="me.theme" @update:model-value="(theme) => update({ theme })" />
    </div>
  </section>
  <WorkingHoursSettings />
</template>
